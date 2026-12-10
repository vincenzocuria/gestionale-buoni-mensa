"use client"

import { useState, type FormEvent, type ReactNode } from "react"
import { DialogModale } from "@/components/dialog-modale"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { isoGiornoItalia, isoOraItalia } from "@/lib/format/ora-italia"
import { METODI_MANUALI } from "@/lib/pagamenti/manuale"
import type { RigaElenco } from "@/lib/pagamenti/tipi"

const CLASSE_CAMPO =
  "w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"

// Registrazione a mano di un pagamento fatto fuori da PagoPA (caso raro).
// Il pagamento entra nel registro per consegnare i blocchetti ma resta un'anomalia.
export function ModalePagamentoManuale({
  onChiudi,
  onRegistrato,
}: {
  onChiudi: () => void
  onRegistrato: (riga: RigaElenco | null) => void
}) {
  const [oggi] = useState(() => isoGiornoItalia())
  const [adesso] = useState(() => isoOraItalia().slice(0, 16))
  const [consegnati, setConsegnati] = useState("0")
  const [invio, setInvio] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)

  async function invia(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setInvio(true)
    setErrore(null)
    try {
      const risposta = await fetch("/api/pagamenti/manuale", { method: "POST", body: new FormData(evento.currentTarget) })
      const corpo = await risposta.json().catch(() => null)
      if (!risposta.ok) {
        setErrore(corpo?.errore ?? "Non sono riuscito a registrare il pagamento.")
        return
      }
      onRegistrato(corpo?.riga ?? null)
    } catch {
      setErrore("Non sono riuscito a registrare il pagamento.")
    } finally {
      setInvio(false)
    }
  }

  return (
    <DialogModale className="w-[min(34rem,calc(100%-2rem))]" onChiudi={onChiudi}>
      <form onSubmit={invia}>
        <div className="px-4 py-3">
          <h2 className="font-medium">Registra pagamento manuale</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Solo per i casi in cui il genitore ha pagato fuori da PagoPA (ad esempio un bollettino postale intestato al Comune).
            Il pagamento resta segnalato come <strong className="text-destructive">anomalia</strong> nel registro, nelle stampe e negli export.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Campo etichetta="Cognome" id="manuale-cognome">
              <Input id="manuale-cognome" name="cognome" required autoComplete="off" className="uppercase" />
            </Campo>
            <Campo etichetta="Nome" id="manuale-nome">
              <Input id="manuale-nome" name="nome" autoComplete="off" className="uppercase" />
            </Campo>
            <Campo etichetta="Codice fiscale (se noto)" id="manuale-cf">
              <Input id="manuale-cf" name="codiceFiscale" autoComplete="off" maxLength={16} className="uppercase" />
            </Campo>
            <Campo etichetta="Importo pagato (€)" id="manuale-importo">
              <Input id="manuale-importo" name="importo" required inputMode="decimal" placeholder="40,00" autoComplete="off" />
            </Campo>
            <Campo etichetta="Data del pagamento" id="manuale-data">
              <Input id="manuale-data" name="dataPagamento" type="date" required max={oggi} defaultValue={oggi} />
            </Campo>
            <Campo etichetta="Come ha pagato" id="manuale-metodo">
              <select id="manuale-metodo" name="metodo" required defaultValue={METODI_MANUALI[0]} className={CLASSE_CAMPO}>
                {METODI_MANUALI.map((metodo) => (
                  <option key={metodo} value={metodo}>
                    {metodo}
                  </option>
                ))}
              </select>
            </Campo>
          </div>
          <div className="mt-3">
            <Campo etichetta="Nota (perché fuori da PagoPA, riferimenti della ricevuta)" id="manuale-nota">
              <textarea
                id="manuale-nota"
                name="nota"
                required
                minLength={3}
                maxLength={1000}
                rows={3}
                className={CLASSE_CAMPO}
                placeholder="Es. bollettino postale LIS Pay del 10/12/2026, ricevuta allegata"
              />
            </Campo>
          </div>
          <div className="mt-3">
            <Campo etichetta="Ricevuta (PDF o foto, facoltativa, max 8 MB)" id="manuale-ricevuta">
              <input
                id="manuale-ricevuta"
                name="ricevuta"
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-transparent file:px-2 file:py-1"
              />
            </Campo>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Campo etichetta="Blocchetti già consegnati" id="manuale-consegnati">
              <Input
                id="manuale-consegnati"
                name="consegnati"
                type="number"
                min={0}
                max={50}
                step={1}
                value={consegnati}
                onChange={(evento) => setConsegnati(evento.target.value)}
              />
            </Campo>
            {Number(consegnati) > 0 ? (
              <Campo etichetta="Consegnati il" id="manuale-consegnati-il">
                <Input id="manuale-consegnati-il" name="consegnatiIl" type="datetime-local" required defaultValue={adesso} />
              </Campo>
            ) : null}
          </div>
          {errore ? (
            <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
              {errore}
            </p>
          ) : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <Button type="button" variant="outline" disabled={invio} onClick={onChiudi}>
            Annulla
          </Button>
          <Button type="submit" disabled={invio}>
            {invio ? "Registrazione…" : "Registra come anomalia"}
          </Button>
        </div>
      </form>
    </DialogModale>
  )
}

function Campo({ etichetta, id, children }: { etichetta: string; id: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {etichetta}
      </label>
      {children}
    </div>
  )
}
