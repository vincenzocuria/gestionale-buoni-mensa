"use client"

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { AzioniConsegna } from "@/components/azioni-consegna"
import { AzioniConsegnaGruppo } from "@/components/azioni-consegna-gruppo"
import { BarraStrumenti } from "@/components/barra-strumenti"
import { ElencoPagamenti } from "@/components/elenco-pagamenti"
import { FiltroPeriodo } from "@/components/filtro-periodo"
import { ModalePagamentoManuale } from "@/components/modale-pagamento-manuale"
import { ModalePersona, type AzioniManuali } from "@/components/modale-persona"
import { RiepilogoImport } from "@/components/riepilogo-import"
import { SelettoreAnno } from "@/components/selettore-anno"
import { StrisciaKpi } from "@/components/striscia-kpi"
import { analizzaBlocchetti } from "@/lib/audit/gruppi"
import { annoPredefinito, anniSelezionabili, righeDellAnno } from "@/lib/anno-scolastico/calcola"
import { calcolaKpi } from "@/lib/pagamenti/kpi"
import { filtraPeriodo, oggiLocale, PERIODO_VUOTO, type Periodo } from "@/lib/pagamenti/periodo"
import { alternaOrdine, ORDINE_PREDEFINITO, ordinaVoci, type OrdineElenco } from "@/lib/pagamenti/ordina"
import { PER_PAGINA, SCELTE_PER_PAGINA, slicePagina } from "@/lib/pagamenti/pagina"
import { storicoPersona } from "@/lib/pagamenti/storico"
import { compattaElenco, contaFiltri, filtraVoci, righeDelleVoci } from "@/lib/pagamenti/voci"
import type { AzioneConsegna, DettaglioConsegna, FiltroElenco, Kpi, RigaElenco, RiepilogoImport as Riepilogo } from "@/lib/pagamenti/tipi"

type Carico = {
  righe: RigaElenco[]
  kpi: Kpi
}

const CHIAVE_PER_PAGINA = "mensa.righePerPagina"

function perPaginaSalvato(): number | null {
  try {
    const valore = Number(localStorage.getItem(CHIAVE_PER_PAGINA))
    return (SCELTE_PER_PAGINA as readonly number[]).includes(valore) ? valore : null
  } catch {
    return null
  }
}

function nessunaIscrizione(): () => void {
  return () => {}
}

export function RegistroMensa() {
  const [carico, setCarico] = useState<Carico | null>(null)
  const [caricamento, setCaricamento] = useState(true)
  const [errore, setErrore] = useState<string | null>(null)
  const [tentativo, setTentativo] = useState(0)
  const [anno, setAnno] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<FiltroElenco>("tutti")
  const [periodo, setPeriodo] = useState<Periodo>(PERIODO_VUOTO)
  const [oggi] = useState(oggiLocale)
  const [ricerca, setRicerca] = useState("")
  const [pagina, setPagina] = useState(1)
  // Righe per pagina: la scelta di questa visita, altrimenti quella salvata su questo browser.
  const [sceltaPerPagina, setPerPagina] = useState<number | null>(null)
  const salvatoPerPagina = useSyncExternalStore(nessunaIscrizione, perPaginaSalvato, () => null)
  const perPagina = sceltaPerPagina ?? salvatoPerPagina ?? PER_PAGINA
  const [ordine, setOrdine] = useState<OrdineElenco>(ORDINE_PREDEFINITO)
  const [pendingGruppo, setPendingGruppo] = useState<string | null>(null)
  const [personaAperta, setPersonaAperta] = useState<string | null>(null)
  const [riepilogo, setRiepilogo] = useState<Riepilogo | null>(null)
  const [erroreImport, setErroreImport] = useState<string | null>(null)
  const [importando, setImportando] = useState(false)
  const [pendingIuv, setPendingIuv] = useState<string | null>(null)
  const [erroreAzione, setErroreAzione] = useState<string | null>(null)
  const [manualeAperto, setManualeAperto] = useState(false)
  const [avviso, setAvviso] = useState<string | null>(null)
  const router = useRouter()

  const leggi = useCallback(async () => {
    const risposta = await fetch("/api/pagamenti", { cache: "no-store" })
    if (risposta.status === 401) {
      router.push("/accesso")
      return null
    }
    const corpo = await risposta.json().catch(() => null)
    if (!risposta.ok) throw new Error(corpo?.errore ?? "Non riesco a leggere il registro.")
    return corpo as Carico
  }, [router])

  useEffect(() => {
    let attivo = true
    leggi()
      .then((corpo) => {
        if (attivo && corpo) setCarico(corpo)
      })
      .catch((err: unknown) => {
        if (!attivo) return
        setErrore(err instanceof Error ? err.message : "Non riesco a leggere il registro.")
      })
      .finally(() => {
        if (attivo) setCaricamento(false)
      })
    return () => {
      attivo = false
    }
  }, [leggi, tentativo])

  const anni = useMemo(() => anniSelezionabili(carico?.righe.map((riga) => riga.annoScolastico) ?? []), [carico])
  const annoAttivo = anno && anni.includes(anno) ? anno : annoPredefinito(anni)
  const delAnno = useMemo(() => (carico ? righeDellAnno(carico.righe, annoAttivo) : []), [carico, annoAttivo])
  const analisi = useMemo(() => analizzaBlocchetti(delAnno), [delAnno])
  const voci = useMemo(() => compattaElenco(delAnno, analisi), [delAnno, analisi])
  const nelPeriodo = useMemo(() => filtraPeriodo(voci, periodo), [voci, periodo])
  // Le card contano quello che si sta guardando: anno, periodo e ricerca (non il filtro della card stessa).
  const kpi = useMemo(() => calcolaKpi(righeDelleVoci(filtraVoci(nelPeriodo, "tutti", ricerca))), [nelPeriodo, ricerca])
  const visibili = useMemo(() => filtraVoci(nelPeriodo, filtro, ricerca), [nelPeriodo, filtro, ricerca])
  const ordinate = useMemo(() => ordinaVoci(visibili, ordine), [visibili, ordine])
  const conteggi = useMemo(() => contaFiltri(nelPeriodo, ricerca), [nelPeriodo, ricerca])
  const paginati = useMemo(() => slicePagina(ordinate, pagina, perPagina), [ordinate, pagina, perPagina])
  const storico = useMemo(
    () => (personaAperta && carico ? storicoPersona(carico.righe, personaAperta) : null),
    [personaAperta, carico],
  )

  async function importa(file: File) {
    setImportando(true)
    setErroreImport(null)
    const body = new FormData()
    body.set("file", file)
    try {
      const risposta = await fetch("/api/import", { method: "POST", body })
      const corpo = await risposta.json().catch(() => null)
      if (!risposta.ok) {
        setErroreImport(corpo?.errore ?? "Import non riuscito.")
        return
      }
      setRiepilogo(corpo)
      const fresco = await leggi()
      if (fresco) setCarico(fresco)
    } catch {
      setErroreImport("Import non riuscito.")
    } finally {
      setImportando(false)
    }
  }

  async function consegna(iuv: string, azione: AzioneConsegna, dettaglio?: DettaglioConsegna) {
    setPendingIuv(iuv)
    setErroreAzione(null)
    try {
      const risposta = await fetch(`/api/pagamenti/${encodeURIComponent(iuv)}/consegna`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ azione, ...dettaglio }),
      })
      const corpo = await risposta.json().catch(() => null)
      if (!risposta.ok) {
        setErroreAzione(corpo?.errore ?? "Consegna non riuscita.")
        return
      }
      setCarico((attuale) =>
        attuale
          ? { ...attuale, righe: attuale.righe.map((riga) => (riga.iuv === iuv ? corpo.riga : riga)) }
          : attuale,
      )
      const fresco = await leggi()
      if (fresco) setCarico(fresco)
    } catch {
      setErroreAzione("Consegna non riuscita.")
    } finally {
      setPendingIuv(null)
    }
  }

  async function consegnaGruppo(id: string, azione: AzioneConsegna, dettaglio?: DettaglioConsegna) {
    setPendingGruppo(id)
    setErroreAzione(null)
    try {
      const risposta = await fetch("/api/audit/consegna", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, azione, ...dettaglio }),
      })
      const corpo = await risposta.json().catch(() => null)
      if (!risposta.ok) {
        setErroreAzione(corpo?.errore ?? "Consegna non riuscita.")
        return
      }
      const fresco = await leggi()
      if (fresco) setCarico(fresco)
    } catch {
      setErroreAzione("Consegna non riuscita.")
    } finally {
      setPendingGruppo(null)
    }
  }

  async function aggiorna() {
    const fresco = await leggi()
    if (fresco) setCarico(fresco)
  }

  const azioniManuali: AzioniManuali = {
    async onAllega(iuv, file) {
      setErroreAzione(null)
      const body = new FormData()
      body.set("ricevuta", file)
      const risposta = await fetch(`/api/pagamenti/${encodeURIComponent(iuv)}/allegati`, { method: "POST", body }).catch(() => null)
      const corpo = await risposta?.json().catch(() => null)
      if (!risposta?.ok) {
        setErroreAzione(corpo?.errore ?? "Ricevuta non salvata.")
        return
      }
      await aggiorna()
    },
    async onElimina(iuv) {
      setErroreAzione(null)
      const risposta = await fetch(`/api/pagamenti/${encodeURIComponent(iuv)}`, { method: "DELETE" }).catch(() => null)
      const corpo = await risposta?.json().catch(() => null)
      if (!risposta?.ok) {
        setErroreAzione(corpo?.errore ?? "Cancellazione non riuscita.")
        return
      }
      setPersonaAperta(null)
      setAvviso("Pagamento manuale cancellato.")
      await aggiorna()
    },
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
      <div className="border-b border-border pb-5">
        <h1 className="font-serif text-3xl tracking-tight">Registro consegne</h1>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">
          Consegne dei blocchetti dell&apos;anno selezionato. Clicca un genitore per lo storico. Un nuovo export Siscom aggiorna solo i bollettini ancora aperti.
        </p>
      </div>

      <div className="mt-6 flex flex-col gap-4">
        {carico ? (
          <SelettoreAnno
            anni={anni}
            attivo={annoAttivo}
            onCambio={(scelto) => {
              setAnno(scelto)
              setPersonaAperta(null)
              setPeriodo(PERIODO_VUOTO)
              setPagina(1)
            }}
          />
        ) : null}
        {carico ? (
          <StrisciaKpi
            kpi={kpi}
            conteggi={conteggi}
            filtro={filtro}
            onFiltro={(scelto) => {
              setFiltro(scelto)
              setPagina(1)
            }}
          />
        ) : null}
        <BarraStrumenti
          filtro={filtro}
          ricerca={ricerca}
          importando={importando}
          anno={annoAttivo}
          periodo={periodo}
          onRicerca={(valore) => {
            setRicerca(valore)
            setPagina(1)
          }}
          onFile={importa}
          onManuale={() => {
            setAvviso(null)
            setManualeAperto(true)
          }}
        />
        <FiltroPeriodo
          periodo={periodo}
          oggi={oggi}
          onCambio={(scelto) => {
            setPeriodo(scelto)
            setPagina(1)
          }}
        />
        {riepilogo ? <RiepilogoImport riepilogo={riepilogo} onChiudi={() => setRiepilogo(null)} /> : null}
        {erroreImport ? (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
            {erroreImport}
          </p>
        ) : null}
        {avviso ? (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm ring-1 ring-rose-200" role="status">
            {avviso}
          </p>
        ) : null}
        {erroreAzione ? (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
            {erroreAzione}
          </p>
        ) : null}
        <ElencoPagamenti
          voci={paginati.voci}
          totale={delAnno.length}
          filtrati={visibili.length}
          pagina={paginati.pagina}
          pagine={paginati.pagine}
          dal={paginati.dal}
          al={paginati.al}
          onPagina={setPagina}
          perPagina={perPagina}
          onPerPagina={(quante) => {
            setPerPagina(quante)
            setPagina(1)
            try {
              localStorage.setItem(CHIAVE_PER_PAGINA, String(quante))
            } catch {
              // Senza memoria del browser vale solo per questa visita.
            }
          }}
          filtro={filtro}
          ricerca={ricerca}
          caricamento={caricamento}
          errore={errore}
          pendingIuv={pendingIuv}
          onRiprova={() => {
            setErrore(null)
            setCaricamento(true)
            setTentativo((n) => n + 1)
          }}
          onApriPersona={setPersonaAperta}
          azioniGruppo={(gruppo) => (
            <AzioniConsegnaGruppo
              gruppo={gruppo}
              pending={pendingGruppo === gruppo.id}
              onConsegna={(azione, dettaglio) => consegnaGruppo(gruppo.id, azione, dettaglio)}
            />
          )}
          azioni={(riga) => (
            <AzioniConsegna
              riga={riga}
              pending={pendingIuv === riga.iuv}
              onAzione={(azione, dettaglio) => consegna(riga.iuv, azione, dettaglio)}
            />
          )}
          ordine={ordine}
          onOrdina={(colonna) => {
            setOrdine((attuale) => alternaOrdine(attuale, colonna))
            setPagina(1)
          }}
        />
        {storico ? (
          <ModalePersona
            storico={storico}
            onChiudi={() => setPersonaAperta(null)}
            azioniGruppo={(gruppo) => (
              <AzioniConsegnaGruppo
                gruppo={gruppo}
                pending={pendingGruppo === gruppo.id}
                onConsegna={(azione, dettaglio) => consegnaGruppo(gruppo.id, azione, dettaglio)}
              />
            )}
            azioni={(riga) => (
              <AzioniConsegna
                riga={riga}
                pending={pendingIuv === riga.iuv}
                onAzione={(azione, dettaglio) => consegna(riga.iuv, azione, dettaglio)}
              />
            )}
            manuali={azioniManuali}
          />
        ) : null}
        {manualeAperto ? (
          <ModalePagamentoManuale
            onChiudi={() => setManualeAperto(false)}
            onRegistrato={async (riga) => {
              setManualeAperto(false)
              setAvviso(
                riga
                  ? `Pagamento manuale registrato come anomalia: ${riga.debitore}, codice ${riga.iuv}.`
                  : "Pagamento manuale registrato come anomalia.",
              )
              if (riga?.annoScolastico) setAnno(riga.annoScolastico)
              await aggiorna()
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
