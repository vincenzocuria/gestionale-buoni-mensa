import { analizzaBlocchetti } from "@/lib/audit/gruppi"
import type { AnalisiAudit } from "@/lib/audit/tipi"
import { testoConsegne } from "@/lib/consegna/tempi"
import { formatDataIt } from "@/lib/format/data-it"
import { formatEuro } from "@/lib/format/euro"
import type { RigaElenco } from "@/lib/pagamenti/tipi"
import { ETICHETTA_STATO } from "@/lib/pagamenti/stato"
import { testoManuale } from "@/lib/pagamenti/manuale"

export type Foglio = {
  nome: string
  intestazioni: string[]
  righe: string[][]
}

export function fogliExport(elenco: RigaElenco[], anno: RigaElenco[]): Foglio[] {
  const analisi = analizzaBlocchetti(anno)
  return [foglioElenco(elenco, analisi), foglioAudit(analisi)]
}

function foglioElenco(elenco: RigaElenco[], analisi: AnalisiAudit): Foglio {
  return {
    nome: "Elenco",
    intestazioni: [
      "Debitore",
      "Cognome",
      "Nome",
      "Codice fiscale",
      "Importo",
      "Anno scolastico",
      "Pagamento",
      "Scadenza",
      "IUV",
      "Stato",
      "Consegna",
      "Audit",
      "Origine",
      "Nota",
    ],
    righe: elenco.map((riga) => {
      const esito = analisi.perIuv.get(riga.iuv)
      return [
        riga.debitore,
        riga.cognome,
        riga.nome,
        riga.codiceFiscale,
        formatEuro(riga.importoCentesimi),
        riga.annoScolastico,
        formatDataIt(riga.dataPagamento),
        formatDataIt(riga.dataScadenza),
        riga.iuv,
        ETICHETTA_STATO[riga.stato],
        testoConsegne(riga.consegneIl),
        riga.manuale ? [`Anomalia: ${testoManuale(riga)}`, esito?.testo].filter(Boolean).join(" · ") : esito?.testo || esito?.esito || "",
        riga.manuale ? `Manuale: ${riga.manuale.metodo}` : "PagoPA (Siscom)",
        riga.manuale ? riga.manuale.nota : "",
      ]
    }),
  }
}

function foglioAudit(analisi: AnalisiAudit): Foglio {
  return {
    nome: "Audit",
    intestazioni: ["Debitore", "Anno scolastico", "Esito", "Importo", "Blocchetti", "Consegnati", "Dettaglio"],
    righe: analisi.gruppi.map((gruppo) => [
      gruppo.debitore,
      gruppo.annoScolastico,
      gruppo.esito === "accorpato" ? "Accorpato" : "Anomalia",
      formatEuro(gruppo.sommaCentesimi),
      String(gruppo.blocchetti),
      String(gruppo.consegnati),
      gruppo.testo,
    ]),
  }
}
