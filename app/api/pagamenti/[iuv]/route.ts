import { NextResponse } from "next/server"
import { richiediScrittura } from "@/lib/auth/guardia"
import { dbPronto, messaggioDatabase } from "@/lib/db/client"
import { eliminaManuale, leggiPerIuv } from "@/lib/db/pagamenti"
import { registraAttivita } from "@/lib/db/registro"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Solo i pagamenti registrati a mano si possono cancellare (es. inseriti per errore).
export async function DELETE(request: Request, contesto: { params: Promise<{ iuv: string }> }) {
  const utente = await richiediScrittura(request, "elimina_pagamento_manuale")
  if (utente instanceof NextResponse) return utente
  const iuv = decodeURIComponent((await contesto.params).iuv)

  try {
    const client = await dbPronto()
    const pagamento = await leggiPerIuv(client, iuv)
    if (!pagamento) return NextResponse.json({ errore: "Pagamento non trovato." }, { status: 404 })
    if (!pagamento.manuale) {
      return NextResponse.json({ errore: "Si possono cancellare solo i pagamenti registrati a mano." }, { status: 409 })
    }
    if (!(await eliminaManuale(client, iuv))) {
      return NextResponse.json({ errore: "Pagamento non trovato." }, { status: 404 })
    }
    // Nel registro attività resta tutto quello che c'era, ricevute escluse.
    await registraAttivita(utente, "elimina_pagamento_manuale", "ok", { pagamento })
    return NextResponse.json({ ok: true })
  } catch (errore) {
    const messaggio = messaggioDatabase(errore)
    if (messaggio) return NextResponse.json({ errore: messaggio }, { status: 503 })
    console.error("Cancellazione non riuscita", errore instanceof Error ? errore.name : "")
    return NextResponse.json({ errore: "Cancellazione non riuscita." }, { status: 500 })
  }
}
