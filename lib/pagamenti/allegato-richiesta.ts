import { MAX_ALLEGATO_BYTE, TIPI_ALLEGATO, nomeFileSicuro } from "@/lib/pagamenti/manuale"

export type AllegatoLetto = { nomeFile: string; tipoMime: string; contenuto: Uint8Array }

/** Legge e controlla la ricevuta caricata (PDF o foto). `null` = nessun file. */
export async function leggiAllegatoForm(
  valore: FormDataEntryValue | null,
): Promise<{ ok: true; allegato: AllegatoLetto | null } | { ok: false; messaggio: string }> {
  if (!(valore instanceof File) || valore.size === 0) return { ok: true, allegato: null }
  if (valore.size > MAX_ALLEGATO_BYTE) return { ok: false, messaggio: "La ricevuta supera 8 MB." }
  const contenuto = new Uint8Array(await valore.arrayBuffer())
  const tipoMime = tipoDaContenuto(contenuto)
  if (!tipoMime || !(TIPI_ALLEGATO as readonly string[]).includes(tipoMime)) {
    return { ok: false, messaggio: "La ricevuta deve essere un PDF o una foto (JPG, PNG, WebP)." }
  }
  return { ok: true, allegato: { nomeFile: nomeFileSicuro(valore.name), tipoMime, contenuto } }
}

/** Il tipo si riconosce dai primi byte, non dal nome o da quello dichiarato dal browser. */
export function tipoDaContenuto(byte: Uint8Array): string | null {
  const inizia = (...firma: number[]) => firma.every((valore, indice) => byte[indice] === valore)
  if (inizia(0x25, 0x50, 0x44, 0x46)) return "application/pdf"
  if (inizia(0xff, 0xd8, 0xff)) return "image/jpeg"
  if (inizia(0x89, 0x50, 0x4e, 0x47)) return "image/png"
  if (inizia(0x52, 0x49, 0x46, 0x46) && byte[8] === 0x57 && byte[9] === 0x45 && byte[10] === 0x42 && byte[11] === 0x50) {
    return "image/webp"
  }
  return null
}
