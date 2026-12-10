import { scriviConsegne } from "@/lib/consegna/tempi"
import type { Esecutore } from "@/lib/db/client"
import { COLONNE_PAGAMENTO, daRigaDb, rigaPagamento, type RigaDb } from "@/lib/db/mappa-pagamento"
import type { AllegatoInfo, Pagamento } from "@/lib/pagamenti/tipi"

export type { Esecutore }

const COLONNE_AGGIORNABILI = COLONNE_PAGAMENTO.filter((colonna) => colonna !== "iuv")

// Stesso ordine che dava SQLite:
// - le stringhe si confrontano byte per byte (COLLATE "C" = BINARY di SQLite);
// - "debitore COLLATE NOCASE" porta in minuscolo solo le lettere ASCII, come translate().
export async function leggiTutti(db: Esecutore): Promise<Pagamento[]> {
  const righe = await db<RigaDb[]>`
    SELECT ${db(COLONNE_PAGAMENTO)} FROM pagamenti
    ORDER BY
      CASE
        WHEN data_pagamento IS NOT NULL AND blocchetti_consegnati < blocchetti_dovuti THEN 0
        WHEN data_pagamento IS NULL THEN 1
        ELSE 2
      END,
      COALESCE(data_pagamento, '') COLLATE "C" DESC,
      translate(debitore, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') COLLATE "C",
      iuv COLLATE "C"
  `
  return conAllegati(db, righe.map((riga) => daRigaDb(riga)))
}

/**
 * Con `perAggiornare` la riga resta bloccata fino alla fine della transazione:
 * l'import non sovrascrive una consegna registrata nel frattempo.
 */
export async function leggiPerIuv(
  db: Esecutore,
  iuv: string,
  opzioni: { perAggiornare?: boolean } = {},
): Promise<Pagamento | null> {
  const righe = opzioni.perAggiornare
    ? await db<RigaDb[]>`SELECT ${db(COLONNE_PAGAMENTO)} FROM pagamenti WHERE iuv = ${iuv} FOR UPDATE`
    : await db<RigaDb[]>`SELECT ${db(COLONNE_PAGAMENTO)} FROM pagamenti WHERE iuv = ${iuv}`
  const riga = righe[0]
  if (!riga) return null
  const [pagamento] = await conAllegati(db, [daRigaDb(riga)])
  return pagamento
}

export async function inserisci(db: Esecutore, pagamento: Pagamento): Promise<void> {
  await db`INSERT INTO pagamenti ${db(rigaPagamento(pagamento), COLONNE_PAGAMENTO)}`
}

export async function aggiorna(db: Esecutore, pagamento: Pagamento): Promise<void> {
  await db`
    UPDATE pagamenti SET ${db(rigaPagamento(pagamento), COLONNE_AGGIORNABILI)}
    WHERE iuv = ${pagamento.iuv}
  `
}

export async function salvaConsegna(
  db: Esecutore,
  iuv: string,
  consegnati: number,
  consegneIl: string[],
): Promise<void> {
  await db`
    UPDATE pagamenti SET blocchetti_consegnati = ${consegnati}, consegne_il = ${scriviConsegne(consegneIl)}
    WHERE iuv = ${iuv}
  `
}

/** Aggiunge ai pagamenti manuali l'elenco delle ricevute allegate (senza il contenuto). */
async function conAllegati(db: Esecutore, pagamenti: Pagamento[]): Promise<Pagamento[]> {
  const manuali = pagamenti.filter((pagamento) => pagamento.manuale)
  if (manuali.length === 0) return pagamenti
  const righe = await db<{ id: string | number; iuv: string; nome_file: string; tipo_mime: string; dimensione: number }[]>`
    SELECT id, iuv, nome_file, tipo_mime, dimensione FROM allegati_pagamento
    WHERE iuv IN ${db(manuali.map((pagamento) => pagamento.iuv))}
    ORDER BY id
  `
  const perIuv = new Map<string, AllegatoInfo[]>()
  for (const riga of righe) {
    const lista = perIuv.get(riga.iuv) ?? []
    lista.push({ id: Number(riga.id), nomeFile: riga.nome_file, tipoMime: riga.tipo_mime, dimensione: Number(riga.dimensione) })
    perIuv.set(riga.iuv, lista)
  }
  for (const pagamento of manuali) {
    if (pagamento.manuale) pagamento.manuale.allegati = perIuv.get(pagamento.iuv) ?? []
  }
  return pagamenti
}

/** Prossimo numero progressivo per il codice di un pagamento manuale. */
export async function prossimoNumeroManuale(db: Esecutore): Promise<number> {
  const [riga] = await db<{ n: string }[]>`SELECT nextval('pagamenti_manuali_seq')::text AS n`
  return Number(riga.n)
}

export async function inserisciAllegato(
  db: Esecutore,
  allegato: { iuv: string; nomeFile: string; tipoMime: string; contenuto: Uint8Array; caricatoDa: string },
): Promise<number> {
  const [riga] = await db<{ id: string }[]>`
    INSERT INTO allegati_pagamento (iuv, nome_file, tipo_mime, dimensione, contenuto, caricato_da)
    VALUES (${allegato.iuv}, ${allegato.nomeFile}, ${allegato.tipoMime}, ${allegato.contenuto.byteLength},
      ${Buffer.from(allegato.contenuto)}, ${allegato.caricatoDa})
    RETURNING id
  `
  return Number(riga.id)
}

export async function leggiAllegato(
  db: Esecutore,
  iuv: string,
  id: number,
): Promise<{ nomeFile: string; tipoMime: string; contenuto: Buffer } | null> {
  const [riga] = await db<{ nome_file: string; tipo_mime: string; contenuto: Buffer }[]>`
    SELECT nome_file, tipo_mime, contenuto FROM allegati_pagamento WHERE iuv = ${iuv} AND id = ${id}
  `
  return riga ? { nomeFile: riga.nome_file, tipoMime: riga.tipo_mime, contenuto: riga.contenuto } : null
}

/** Cancella un pagamento registrato a mano (con le sue ricevute). I bollettini Siscom non si cancellano. */
export async function eliminaManuale(db: Esecutore, iuv: string): Promise<boolean> {
  const esito = await db`DELETE FROM pagamenti WHERE iuv = ${iuv} AND origine = 'manuale'`
  return esito.count === 1
}
