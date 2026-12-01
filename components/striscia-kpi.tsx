import type { FiltroElenco, Kpi } from "@/lib/pagamenti/tipi"
import { formatEuro } from "@/lib/format/euro"
import { cn } from "@/lib/utils"

type Voce = {
  filtro: Exclude<FiltroElenco, "tutti">
  etichetta: string
  valore: (kpi: Kpi) => string
  dettaglio?: (kpi: Kpi) => string
}

const VOCI: Voce[] = [
  {
    filtro: "paganti",
    etichetta: "Paganti",
    valore: (kpi) => String(kpi.paganti),
    dettaglio: (kpi) => `${formatEuro(kpi.incassatoCentesimi)} incassati`,
  },
  {
    filtro: "non_paganti",
    etichetta: "Non paganti",
    valore: (kpi) => String(kpi.nonPaganti),
    dettaglio: (kpi) => `${formatEuro(kpi.daIncassareCentesimi)} da incassare`,
  },
  {
    filtro: "da_consegnare",
    etichetta: "Da consegnare",
    valore: (kpi) => String(kpi.blocchettiDaConsegnare),
    dettaglio: () => "blocchetti",
  },
  {
    filtro: "consegnati",
    etichetta: "Consegnati",
    valore: (kpi) => String(kpi.blocchettiConsegnati),
    dettaglio: () => "blocchetti",
  },
  {
    filtro: "anomalie",
    etichetta: "Anomalie",
    valore: (kpi) => String(kpi.anomalie),
    dettaglio: () => "da chiarire",
  },
]

/**
 * Le card del registro: contano e filtrano. Un clic mostra in tabella solo quelle righe,
 * un secondo clic sulla card attiva torna a tutte.
 */
export function StrisciaKpi({
  kpi,
  conteggi,
  filtro,
  onFiltro,
}: {
  kpi: Kpi
  conteggi: Record<FiltroElenco, number>
  filtro: FiltroElenco
  onFiltro: (filtro: FiltroElenco) => void
}) {
  return (
    <section aria-label="Riepilogo e filtri" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {VOCI.map((voce) => {
        const attivo = voce.filtro === filtro
        const righe = conteggi[voce.filtro]
        return (
          <button
            key={voce.filtro}
            type="button"
            aria-pressed={attivo}
            title={attivo ? "Clicca di nuovo per vedere tutte le righe" : `Mostra solo: ${voce.etichetta.toLowerCase()}`}
            onClick={() => onFiltro(attivo ? "tutti" : voce.filtro)}
            className={cn(
              "flex flex-col gap-1 rounded-xl bg-card px-3 py-3 text-left text-card-foreground ring-1 ring-foreground/10 transition-colors outline-none",
              "hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring",
              attivo && "bg-primary/5 ring-2 ring-primary hover:bg-primary/10",
              voce.filtro === "anomalie" && kpi.anomalie > 0 && !attivo && "ring-amber-400",
            )}
          >
            <span className={cn("text-xs text-muted-foreground", attivo && "font-medium text-primary")}>
              {voce.etichetta}
            </span>
            <strong className="text-xl font-semibold tracking-tight">{voce.valore(kpi)}</strong>
            {voce.dettaglio ? <span className="text-xs text-muted-foreground">{voce.dettaglio(kpi)}</span> : null}
            <span className={cn("mt-1 text-[11px] text-muted-foreground", attivo && "text-primary")}>
              {attivo ? `Filtro attivo · ${testoRighe(righe)} · ✕ togli` : `${testoRighe(righe)} in elenco`}
            </span>
          </button>
        )
      })}
    </section>
  )
}

function testoRighe(quante: number): string {
  return quante === 1 ? "1 riga" : `${quante} righe`
}
