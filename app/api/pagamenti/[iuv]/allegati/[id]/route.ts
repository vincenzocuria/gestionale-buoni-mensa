import { NextResponse } from "next/server"
import { richiediLettura } from "@/lib/auth/guardia"
import { dbPronto, messaggioDatabase } from "@/lib/db/client"
import { leggiAllegato } from "@/lib/db/pagamenti"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request, contesto: { params: Promise<{ iuv: string; id: string }> }) {
  const utente = richiediLettura(request)
  if (utente instanceof NextResponse) return utente
  const parametri = await contesto.params
  const iuv = decodeURIComponent(parametri.iuv)
  const id = Number(parametri.id)
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ errore: "Ricevuta non trovata." }, { status: 404 })

  try {
    const allegato = await leggiAllegato(await dbPronto(), iuv, id)
    if (!allegato) return NextResponse.json({ errore: "Ricevuta non trovata." }, { status: 404 })
    return new NextResponse(new Uint8Array(allegato.contenuto), {
      headers: {
        "content-type": allegato.tipoMime,
        "content-disposition": `inline; filename="${allegato.nomeFile.replace(/"/g, "")}"`,
        "cache-control": "private, no-store",
      },
    })
  } catch (errore) {
    const messaggio = messaggioDatabase(errore)
    if (messaggio) return NextResponse.json({ errore: messaggio }, { status: 503 })
    console.error("Ricevuta non letta", errore instanceof Error ? errore.name : "")
    return NextResponse.json({ errore: "Ricevuta non letta." }, { status: 500 })
  }
}
