import { NextResponse } from "next/server"
import { richiediScrittura } from "@/lib/auth/guardia"
import { dbPronto, messaggioDatabase } from "@/lib/db/client"
import { inserisci, inserisciAllegato, leggiPerIuv, prossimoNumeroManuale } from "@/lib/db/pagamenti"
import { registraAttivita } from "@/lib/db/registro"
import { isoGiornoItalia } from "@/lib/format/ora-italia"
import { leggiAllegatoForm } from "@/lib/pagamenti/allegato-richiesta"
import { codiceManuale, leggiPagamentoManuale, pagamentoManuale } from "@/lib/pagamenti/manuale"
import { aVista } from "@/lib/pagamenti/vista"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Registra a mano un pagamento della mensa fatto fuori da PagoPA (es. bollettino postale).
export async function POST(request: Request) {
  const utente = await richiediScrittura(request, "pagamento_manuale")
  if (utente instanceof NextResponse) return utente

  const form = await request.formData().catch(() => null)
  if (!form) return NextResponse.json({ errore: "Modulo non valido." }, { status: 400 })
  const campi = Object.fromEntries([...form.entries()].filter(([, valore]) => typeof valore === "string"))
  const letto = leggiPagamentoManuale(campi, isoGiornoItalia())
  if (!letto.ok) return NextResponse.json({ errore: letto.messaggio }, { status: 400 })
  const file = await leggiAllegatoForm(form.get("ricevuta"))
  if (!file.ok) return NextResponse.json({ errore: file.messaggio }, { status: 400 })

  const chi = utente.nome || utente.nome_utente || utente.email || utente.sub
  try {
    const client = await dbPronto()
    const iuv = await client.begin(async (tx) => {
      const codice = codiceManuale(letto.dati.dataPagamento, await prossimoNumeroManuale(tx))
      await inserisci(tx, pagamentoManuale(letto.dati, codice, chi, new Date().toISOString()))
      if (file.allegato) await inserisciAllegato(tx, { iuv: codice, ...file.allegato, caricatoDa: chi })
      return codice
    })
    const salvato = await leggiPerIuv(client, iuv)
    await registraAttivita(utente, "pagamento_manuale", "ok", {
      iuv,
      debitore: salvato?.debitore,
      importo_centesimi: letto.dati.importoCentesimi,
      metodo: letto.dati.metodo,
      consegnati: letto.dati.consegnati,
      ricevuta: Boolean(file.allegato),
    })
    return NextResponse.json({ riga: salvato ? aVista(salvato) : null }, { status: 201 })
  } catch (errore) {
    const messaggio = messaggioDatabase(errore)
    if (messaggio) return NextResponse.json({ errore: messaggio }, { status: 503 })
    console.error("Pagamento manuale non registrato", errore instanceof Error ? errore.name : "")
    return NextResponse.json({ errore: "Non sono riuscito a registrare il pagamento." }, { status: 500 })
  }
}
