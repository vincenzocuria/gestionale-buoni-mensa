import { etichettaImportabile } from "@/lib/anno-scolastico/calcola"
import { calcolaBlocchetti } from "@/lib/blocchetti/calcola"
import { allineaConsegne } from "@/lib/consegna/tempi"
import { formatEuro } from "@/lib/format/euro"
import type { Pagamento, RigaElenco } from "@/lib/pagamenti/tipi"

// Pagamenti registrati a mano: caso raro di chi paga la mensa fuori da PagoPA
// (bollettino postale intestato al Comune, contanti, bonifico). Entrano nel
// registro per consegnare i blocchetti, ma restano sempre segnalati come anomalia.

export const METODI_MANUALI = ["Bollettino postale", "Bonifico", "Contanti", "Altro"] as const

export const TIPI_ALLEGATO = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const
export const MAX_ALLEGATO_BYTE = 8 * 1024 * 1024

export type DatiPagamentoManuale = {
  cognome: string
  nome: string
  codiceFiscale: string
  importoCentesimi: number
  dataPagamento: string
  metodo: string
  nota: string
  /** Blocchetti già consegnati al momento della registrazione. */
  consegnati: number
  /** Quando sono stati consegnati (ISO locale, ora di Roma). */
  consegnatiIl: string | null
}

export type EsitoLettura = { ok: true; dati: DatiPagamentoManuale } | { ok: false; messaggio: string }

/** Valida i campi del modulo «Pagamento manuale». `oggi` è il giorno di Roma (AAAA-MM-GG). */
export function leggiPagamentoManuale(campi: Record<string, unknown>, oggi: string): EsitoLettura {
  const cognome = pulisci(campi.cognome).toUpperCase()
  const nome = pulisci(campi.nome).toUpperCase()
  const codiceFiscale = pulisci(campi.codiceFiscale).toUpperCase().replace(/\s+/g, "")
  const importoCentesimi = centesimi(pulisci(campi.importo))
  const dataPagamento = pulisci(campi.dataPagamento)
  const metodo = pulisci(campi.metodo)
  const nota = pulisci(campi.nota)
  const consegnati = Number(pulisci(campi.consegnati) || "0")
  const consegnatiIl = pulisci(campi.consegnatiIl)

  if (!cognome) return errore("Scrivi il cognome di chi ha pagato.")
  if (cognome.length > 80 || nome.length > 80) return errore("Cognome o nome troppo lunghi.")
  if (codiceFiscale && !/^([A-Z0-9]{16}|\d{11})$/.test(codiceFiscale)) {
    return errore("Il codice fiscale deve avere 16 caratteri (o 11 cifre).")
  }
  if (importoCentesimi == null || importoCentesimi <= 0) return errore("Scrivi l'importo pagato, ad esempio 40,00.")
  if (importoCentesimi > 100_000_00) return errore("Importo troppo alto.")
  if (!eGiorno(dataPagamento)) return errore("Scrivi la data del pagamento.")
  if (dataPagamento > oggi) return errore("La data del pagamento non può essere nel futuro.")
  if (!etichettaImportabile({ dataScadenza: null, dataEmissione: null, dataPagamento })) {
    return errore("La data del pagamento è prima dell'anno scolastico 2026/2027.")
  }
  if (!(METODI_MANUALI as readonly string[]).includes(metodo)) return errore("Scegli come è stato pagato.")
  if (nota.length < 3) return errore("Scrivi una nota: perché il pagamento è stato fatto fuori da PagoPA.")
  if (nota.length > 1000) return errore("La nota è troppo lunga (massimo 1000 caratteri).")

  if (!Number.isInteger(consegnati) || consegnati < 0) return errore("Numero di blocchetti consegnati non valido.")
  if (consegnati > Math.floor(importoCentesimi / 4000)) {
    return errore("Non si possono consegnare più blocchetti di quelli pagati.")
  }
  let quando: string | null = null
  if (consegnati > 0) {
    quando = oraLocale(consegnatiIl)
    if (!quando) return errore("Scrivi quando sono stati consegnati i blocchetti.")
    if (quando.slice(0, 10) > oggi) return errore("La consegna non può essere nel futuro.")
  }

  return {
    ok: true,
    dati: { cognome, nome, codiceFiscale, importoCentesimi, dataPagamento, metodo, nota, consegnati, consegnatiIl: quando },
  }
}

/** Codice del pagamento manuale al posto dello IUV: MAN-2026-0001. */
export function codiceManuale(dataPagamento: string, numero: number): string {
  return `MAN-${dataPagamento.slice(0, 4)}-${String(numero).padStart(4, "0")}`
}

export function pagamentoManuale(
  dati: DatiPagamentoManuale,
  codice: string,
  registratoDa: string,
  registratoIl: string,
): Pagamento {
  const blocchetti = calcolaBlocchetti(dati.importoCentesimi)
  // Come per le anomalie Siscom: si consegnano solo blocchetti interi già pagati.
  const consegnati = Math.min(dati.consegnati, Math.floor(dati.importoCentesimi / 4000))
  const debitore = [dati.cognome, dati.nome].filter(Boolean).join(" ")
  const base = {
    dataScadenza: null,
    dataEmissione: null,
    dataPagamento: dati.dataPagamento,
  }
  return {
    iuv: codice,
    ...base,
    servizio: "MENSE SCOLASTICHE",
    tipologia: `Pagamento manuale (${dati.metodo})`,
    importoCentesimi: dati.importoCentesimi,
    debitore,
    accertamentoAnno: "",
    accertamentoNumero: "",
    reversaleData: null,
    reversaleNumero: "",
    pspRiferimento: "",
    causale: `Mensa scolastica - pagamento manuale: ${dati.metodo}`,
    cognome: dati.cognome,
    nome: dati.nome,
    codiceFiscale: dati.codiceFiscale,
    annoScolastico: etichettaImportabile(base) ?? "",
    tariffaRidotta: blocchetti.tariffaRidotta,
    blocchettiDovuti: blocchetti.dovuti,
    blocchettiConsegnati: consegnati,
    consegneIl: dati.consegnatiIl ? allineaConsegne([], consegnati, dati.consegnatiIl) : [],
    manuale: {
      metodo: dati.metodo,
      nota: dati.nota,
      registratoDa,
      registratoIl,
      allegati: [],
    },
  }
}

export function eManuale(riga: { manuale?: unknown }): boolean {
  return Boolean(riga.manuale)
}

/** Testo breve per elenco, registro ed export. */
export function testoManuale(riga: Pick<RigaElenco, "manuale" | "importoCentesimi">): string {
  if (!riga.manuale) return ""
  return `Pagamento manuale (${riga.manuale.metodo.toLowerCase()}) di ${formatEuro(riga.importoCentesimi)}, fuori da PagoPA`
}

export function nomeFileSicuro(nome: string): string {
  const pulito = nome.normalize("NFKD").replace(/[^\w.\- ]+/g, "").trim().slice(-120)
  return pulito || "ricevuta"
}

function pulisci(valore: unknown): string {
  return typeof valore === "string" ? valore.trim() : ""
}

function errore(messaggio: string): EsitoLettura {
  return { ok: false, messaggio }
}

function centesimi(testo: string): number | null {
  const normale = testo.replace(/[€\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")
  if (!/^\d+(\.\d{1,2})?$/.test(normale)) return null
  return Math.round(Number(normale) * 100)
}

function eGiorno(testo: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(testo)
  if (!match) return false
  const data = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return data.toISOString().slice(0, 10) === testo
}

function oraLocale(testo: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(testo)
  if (!match || !eGiorno(match[1])) return null
  const ore = match[2] ?? "12"
  const minuti = match[3] ?? "00"
  if (Number(ore) > 23 || Number(minuti) > 59) return null
  return `${match[1]}T${ore}:${minuti}:${match[4] ?? "00"}`
}
