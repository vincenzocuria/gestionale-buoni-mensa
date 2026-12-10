import { conteggiBlocchetti } from "@/lib/audit/conteggi"
import { analizzaBlocchetti } from "@/lib/audit/gruppi"
import type { Kpi, RigaElenco } from "@/lib/pagamenti/tipi"

export function calcolaKpi(righe: RigaElenco[]): Kpi {
  const paganti = new Set<string>()
  const nonPaganti = new Set<string>()
  let incassatoCentesimi = 0
  let daIncassareCentesimi = 0

  for (const riga of righe) {
    const codice = riga.codiceFiscale.trim()
    if (riga.dataPagamento) {
      if (codice) paganti.add(codice)
      incassatoCentesimi += riga.importoCentesimi
    } else {
      if (codice) nonPaganti.add(codice)
      daIncassareCentesimi += riga.importoCentesimi
    }
  }

  const libri = conteggiBlocchetti(righe)
  const analisi = analizzaBlocchetti(righe)
  // Un pagamento manuale è sempre un'anomalia; se è già dentro un gruppo in anomalia conta una volta sola.
  const manualiFuoriGruppo = righe.filter(
    (riga) => riga.manuale && analisi.perIuv.get(riga.iuv)?.esito !== "anomalia",
  ).length

  return {
    paganti: paganti.size,
    nonPaganti: nonPaganti.size,
    blocchettiDaConsegnare: libri.blocchettiDaConsegnare,
    blocchettiConsegnati: libri.blocchettiConsegnati,
    incassatoCentesimi,
    daIncassareCentesimi,
    anomalie: analisi.gruppi.filter((gruppo) => gruppo.esito === "anomalia").length + manualiFuoriGruppo,
  }
}
