import { NextResponse } from "next/server"
import { richiediScrittura } from "@/lib/auth/guardia"
import { dbPronto, messaggioDatabase } from "@/lib/db/client"
import { inserisciAllegato, leggiPerIuv } from "@/lib/db/pagamenti"
import { registraAttivita } from "@/lib/db/registro"
import { leggiAllegatoForm } from "@/lib/pagamenti/allegato-richiesta"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Aggiunge una ricevuta a un pagamento registrato a mano.
export async function POST(request: Request, contesto: { params: Promise<{ iuv: string }> }) {
  const utente = await richiediScrittura(request, "allegato_pagamento")
  if (utente instanceof NextResponse) return utente
  const iuv = decodeURIComponent((await contesto.params).iuv)

  const form = await request.formData().catch(() => null)
  const file = await leggiAllegatoForm(form?.get("ricevuta") ?? null)
  if (!file.ok) return NextResponse.json({ errore: file.messaggio }, { status: 400 })
  if (!file.allegato) return NextResponse.json({ errore: "Scegli il file della ricevuta." }, { status: 400 })

  const chi = utente.nome || utente.nome_utente || utente.email || utente.sub
  try {
    const client = await dbPronto()
    const pagamento = await leggiPerIuv(client, iuv)
    if (!pagamento?.manuale) {
      return NextResponse.json({ errore: "Le ricevute si allegano solo ai pagamenti manuali." }, { status: 404 })
    }
    const id = await inserisciAllegato(client, { iuv, ...file.allegato, caricatoDa: chi })
    await registraAttivita(utente, "allegato_pagamento", "ok", { iuv, id, nome: file.allegato.nomeFile })
    return NextResponse.json({ id }, { status: 201 })
  } catch (errore) {
    const messaggio = messaggioDatabase(errore)
    if (messaggio) return NextResponse.json({ errore: messaggio }, { status: 503 })
    console.error("Ricevuta non salvata", errore instanceof Error ? errore.name : "")
    return NextResponse.json({ errore: "Ricevuta non salvata." }, { status: 500 })
  }
}
