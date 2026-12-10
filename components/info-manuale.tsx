"use client"

import { useRef, useState } from "react"
import { Paperclip, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatDataIt } from "@/lib/format/data-it"
import type { DatiManuale } from "@/lib/pagamenti/tipi"

/** Etichetta breve per elenco e schede: il pagamento è stato registrato a mano. */
export function BadgeManuale({ manuale }: { manuale: DatiManuale }) {
  return (
    <Badge variant="destructive" title={manuale.nota}>
      Manuale · {manuale.metodo}
    </Badge>
  )
}

/** Dettaglio di un pagamento manuale: nota, chi l'ha registrato, ricevute, azioni. */
export function InfoManuale({
  iuv,
  manuale,
  onAllega,
  onElimina,
}: {
  iuv: string
  manuale: DatiManuale
  onAllega?: (iuv: string, file: File) => Promise<void>
  onElimina?: (iuv: string) => Promise<void>
}) {
  const input = useRef<HTMLInputElement>(null)
  const [inCorso, setInCorso] = useState(false)
  const [conferma, setConferma] = useState(false)

  return (
    <div className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm ring-1 ring-rose-200">
      <p className="font-medium text-destructive">Anomalia: pagamento registrato a mano ({manuale.metodo.toLowerCase()}), fuori da PagoPA</p>
      {manuale.nota ? <p className="mt-1 whitespace-pre-line">{manuale.nota}</p> : null}
      <p className="mt-1 text-xs text-muted-foreground">
        Registrato{manuale.registratoDa ? ` da ${manuale.registratoDa}` : ""}
        {manuale.registratoIl ? ` il ${formatDataIt(manuale.registratoIl)}` : ""}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {manuale.allegati.map((allegato) => (
          <a
            key={allegato.id}
            className="inline-flex items-center gap-1 text-sm underline underline-offset-2"
            href={`/api/pagamenti/${encodeURIComponent(iuv)}/allegati/${allegato.id}`}
            target="_blank"
            rel="noopener"
          >
            <Paperclip className="size-3.5" />
            {allegato.nomeFile}
          </a>
        ))}
        {manuale.allegati.length === 0 ? <span className="text-xs text-muted-foreground">Nessuna ricevuta allegata.</span> : null}
      </div>
      {onAllega || onElimina ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {onAllega ? (
            <>
              <input
                ref={input}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={async (evento) => {
                  const file = evento.target.files?.[0]
                  evento.target.value = ""
                  if (!file) return
                  setInCorso(true)
                  try {
                    await onAllega(iuv, file)
                  } finally {
                    setInCorso(false)
                  }
                }}
              />
              <Button type="button" size="sm" variant="outline" disabled={inCorso} onClick={() => input.current?.click()}>
                <Paperclip />
                Allega ricevuta
              </Button>
            </>
          ) : null}
          {onElimina ? (
            conferma ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={inCorso}
                  onClick={async () => {
                    setInCorso(true)
                    try {
                      await onElimina(iuv)
                    } finally {
                      setInCorso(false)
                      setConferma(false)
                    }
                  }}
                >
                  Sì, cancella il pagamento
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={inCorso} onClick={() => setConferma(false)}>
                  No
                </Button>
              </>
            ) : (
              <Button type="button" size="sm" variant="outline" disabled={inCorso} onClick={() => setConferma(true)}>
                <Trash2 />
                Cancella (inserito per errore)
              </Button>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
