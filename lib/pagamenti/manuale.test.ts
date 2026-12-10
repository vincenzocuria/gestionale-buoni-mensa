import assert from "node:assert/strict"
import test from "node:test"
import { applicaMerge } from "@/lib/import/merge-incrementale"
import { tipoDaContenuto } from "@/lib/pagamenti/allegato-richiesta"
import { calcolaKpi } from "@/lib/pagamenti/kpi"
import { filtraPagamenti } from "@/lib/pagamenti/filtra"
import { codiceManuale, leggiPagamentoManuale, pagamentoManuale } from "@/lib/pagamenti/manuale"
import { aVista } from "@/lib/pagamenti/vista"
import { analizzaBlocchetti } from "@/lib/audit/gruppi"
import { compattaElenco, filtraVoci } from "@/lib/pagamenti/voci"
import { righeRegistro } from "@/lib/export/registro-consegne"
import { fogliExport } from "@/lib/export/tabelle"

const OGGI = "2026-12-10"

const campiBase = {
  cognome: " Marranghelli ",
  nome: "Carol",
  codiceFiscale: "",
  importo: "40,00",
  dataPagamento: "2026-12-10",
  metodo: "Bollettino postale",
  nota: "Bollettino postale LIS Pay intestato al Comune",
  consegnati: "1",
  consegnatiIl: "2026-12-10T09:46",
}

test("legge il modulo del pagamento manuale", () => {
  const esito = leggiPagamentoManuale(campiBase, OGGI)
  assert.ok(esito.ok)
  assert.equal(esito.dati.cognome, "MARRANGHELLI")
  assert.equal(esito.dati.importoCentesimi, 4000)
  assert.equal(esito.dati.consegnatiIl, "2026-12-10T09:46:00")
})

test("rifiuta dati mancanti o sbagliati", () => {
  const casi: [Record<string, string>, RegExp][] = [
    [{ cognome: "" }, /cognome/],
    [{ importo: "0" }, /importo/],
    [{ importo: "abc" }, /importo/],
    [{ dataPagamento: "2026-12-11" }, /futuro/],
    [{ dataPagamento: "2026-02-30" }, /data/],
    [{ dataPagamento: "2026-05-10" }, /2026\/2027/],
    [{ metodo: "PayPal" }, /pagato/],
    [{ nota: "" }, /nota/],
    [{ codiceFiscale: "ABC" }, /codice fiscale/],
    [{ consegnati: "2" }, /più blocchetti/],
    [{ consegnatiIl: "" }, /consegnati/],
  ]
  for (const [modifica, atteso] of casi) {
    const esito = leggiPagamentoManuale({ ...campiBase, ...modifica }, OGGI)
    assert.equal(esito.ok, false, JSON.stringify(modifica))
    if (!esito.ok) assert.match(esito.messaggio, atteso)
  }
})

test("importi con migliaia e senza decimali", () => {
  const a = leggiPagamentoManuale({ ...campiBase, importo: "80", consegnati: "0" }, OGGI)
  const b = leggiPagamentoManuale({ ...campiBase, importo: "€ 1.200,50", consegnati: "0" }, OGGI)
  assert.ok(a.ok && b.ok)
  if (a.ok) assert.equal(a.dati.importoCentesimi, 8000)
  if (b.ok) assert.equal(b.dati.importoCentesimi, 120050)
})

function marranghelli() {
  const esito = leggiPagamentoManuale(campiBase, OGGI)
  assert.ok(esito.ok)
  return pagamentoManuale(esito.dati, codiceManuale("2026-12-10", 1), "Vincenzo", "2026-12-10T09:00:00.000Z")
}

test("costruisce il pagamento con blocchetto consegnato e anno scolastico", () => {
  const p = marranghelli()
  assert.equal(p.iuv, "MAN-2026-0001")
  assert.equal(p.debitore, "MARRANGHELLI CAROL")
  assert.equal(p.annoScolastico, "2026/2027")
  assert.equal(p.blocchettiDovuti, 1)
  assert.equal(p.blocchettiConsegnati, 1)
  assert.deepEqual(p.consegneIl, ["2026-12-10T09:46:00"])
  assert.equal(p.manuale?.metodo, "Bollettino postale")
})

test("un pagamento manuale è sempre un'anomalia (card, filtro, registro, export)", () => {
  const manuale = aVista(marranghelli())
  const normale = aVista({ ...marranghelli(), iuv: "280190001", debitore: "ROSSI MARIO", cognome: "ROSSI", nome: "MARIO", manuale: null })
  const righe = [manuale, normale]
  assert.equal(calcolaKpi(righe).anomalie, 1)
  assert.equal(calcolaKpi(righe).blocchettiConsegnati, 2)
  assert.deepEqual(filtraPagamenti(righe, "anomalie", "").map((r) => r.iuv), ["MAN-2026-0001"])
  const voci = compattaElenco(righe, analizzaBlocchetti(righe))
  assert.deepEqual(filtraVoci(voci, "anomalie", "").map((v) => v.id), ["MAN-2026-0001"])

  const conAnomalie = righeRegistro(righe, { anomalie: true })
  const riga = conAnomalie.find((r) => r.iuv[0] === "MAN-2026-0001")
  assert.ok(riga?.anomalia)
  assert.match(riga?.nota ?? "", /fuori PagoPA \(bollettino postale\)/)

  const [elenco] = fogliExport(righe, righe)
  const excel = elenco.righe.find((r) => r.includes("MAN-2026-0001"))
  assert.ok(excel?.includes("Manuale: Bollettino postale"))
})

test("l'import Siscom non tocca mai un pagamento manuale", () => {
  const p = { ...marranghelli(), blocchettiConsegnati: 0, consegneIl: [] }
  const esito = applicaMerge(p, {
    ...p,
    dataPagamento: "2026-12-11",
  })
  assert.equal(esito.esito, "ignorato")
})

test("riconosce il tipo della ricevuta dai primi byte", () => {
  assert.equal(tipoDaContenuto(new TextEncoder().encode("%PDF-1.7")), "application/pdf")
  assert.equal(tipoDaContenuto(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg")
  assert.equal(tipoDaContenuto(new TextEncoder().encode("<html>")), null)
})
