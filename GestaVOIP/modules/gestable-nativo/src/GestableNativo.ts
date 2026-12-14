/**
 * GestABLE nativo (solo iOS): chiamate chieste da Siri e dai Recenti del Telefono,
 * schermata CarPlay, scanner degli scontrini per le Spese. Opzionale: nelle build senza il modulo (o su Android) tutte
 * le funzioni non fanno nulla, cosi' lo stesso JavaScript va su ogni build.
 */

import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core'

export type DatiScontrinoAI = { negozio: string; descrizione: string; totale: number; data: string; valuta: string; categoria: string }

/** CarPlay: le foto sono base64 (PNG/JPEG/WebP), '' = iniziali. */
export type ChiamataAuto = { titolo: string; sottotitolo: string; numero: string; tipo: 'entrata' | 'uscita' | 'persa'; foto: string }
export type PersonaAuto = {
  id: number
  nome: string
  sottotitolo: string
  dettaglio: string
  numero: string
  indirizzo: string
  foto: string
  /** Solo i colleghi: pallino verde (libero) o grigio. */
  disponibile?: boolean
}
export type AppuntamentoAuto = {
  id: number
  titolo: string
  /** «10:00», o un testo per tutto il giorno. */
  ora: string
  quando: string
  luogo: string
  persone: string
  numero: string
  chiamaNome: string
  /** «#B33A7E». */
  colore: string
  inCorso: boolean
}
export type GiornoAuto = { titolo: string; sottotitolo: string; voci: AppuntamentoAuto[] }
export type ChatAuto = { id: number; nome: string; nonLetti: number; dettaglio: string; gruppo: boolean; numero: string; foto: string }
export type StatoAuto = 'pronto' | 'accesso' | 'bloccato' | 'senzaTelefono'
export type DatiAuto = {
  stato: StatoAuto
  /** Il server ha il centralino (VOIP AI): senza, niente scheda Telefono e chiamate dalla linea del telefono. */
  voip: boolean
  /** Odoo distingue clienti e fornitori (Contabilita'/Fatturazione): filtri Clienti e Fornitori. */
  ruoli: boolean
  recenti: ChiamataAuto[]
  preferiti: PersonaAuto[]
  agenda: GiornoAuto[]
  chat: ChatAuto[]
  colleghi: PersonaAuto[]
  /** I contatti piu' frequenti, in cima alla scheda Contatti. */
  contatti: PersonaAuto[]
  /** Gli elenchi dei filtri, come nell'app: prima i frequenti, poi in ordine alfabetico. */
  tutti: PersonaAuto[]
  clienti: PersonaAuto[]
  fornitori: PersonaAuto[]
  testi: Record<string, string>
}

type Eventi = {
  onChiama: (e: { numero: string }) => void
  onSceltaAuto: (e: { numero: string }) => void
  onConnessioneAuto: (e: { collegata: boolean }) => void
  onLettaAuto: (e: { id: number }) => void
}

type Modulo = {
  prendiNumeroInAttesa(): string | null
  autoCollegata(): boolean
  aggiornaAuto(d: DatiAuto): Promise<void>
  chiediSiri(): Promise<boolean>
  scannerScontrini?(): boolean
  scansionaScontrino?(): Promise<string[]>
  scegliFotoScontrino?(): Promise<string[]>
  leggiTestoScontrino?(pagine: string[]): Promise<string[]>
  aiScontriniDisponibile?(): boolean
  analizzaScontrino?(testo: string, categorie: string[]): Promise<DatiScontrinoAI | null>
  copiaSegreta?(testo: string, secondi: number): Promise<void>
  addListener<K extends keyof Eventi>(nome: K, fn: Eventi[K]): EventSubscription
}

const modulo = requireOptionalNativeModule<Modulo>('GestableNativo')

export const nativoDisponibile = !!modulo

export function prendiNumeroInAttesa(): string | null {
  return modulo?.prendiNumeroInAttesa() ?? null
}

export function autoCollegata(): boolean {
  return modulo?.autoCollegata() ?? false
}

export async function aggiornaAuto(d: DatiAuto): Promise<void> {
  await modulo?.aggiornaAuto(d)
}

export async function chiediSiri(): Promise<boolean> {
  return modulo ? modulo.chiediSiri() : false
}

/**
 * C'e' lo scanner degli scontrini in questa build? Le build precedenti alla 1.2
 * (e Android, per ora) non l'hanno: li' le Spese restano quelle di Odoo.
 */
export const spesePossibili = typeof modulo?.scansionaScontrino === 'function'

/** Scontrino fotografato con lo scanner di iOS: indirizzi file:// delle pagine, [] se annullato. */
export async function scansionaScontrino(): Promise<string[]> {
  return modulo?.scansionaScontrino ? modulo.scansionaScontrino() : []
}

/** Una foto dalla galleria: [indirizzo file://] o [] se annullato. */
export async function scegliFotoScontrino(): Promise<string[]> {
  return modulo?.scegliFotoScontrino ? modulo.scegliFotoScontrino() : []
}

/** Righe di testo delle pagine (file://) lette sul telefono; [] se non si puo'. */
export async function leggiTestoScontrino(pagine: string[]): Promise<string[]> {
  if (!modulo?.leggiTestoScontrino) {
    return []
  }
  try {
    return await modulo.leggiTestoScontrino(pagine)
  } catch {
    return []
  }
}

/** Dati estratti da Apple Intelligence sul telefono; null se non c'e' o non risponde. */
export async function analizzaScontrinoAI(testo: string, categorie: string[]): Promise<DatiScontrinoAI | null> {
  if (!modulo?.analizzaScontrino || !modulo.aiScontriniDisponibile?.()) {
    return null
  }
  try {
    return await modulo.analizzaScontrino(testo, categorie)
  } catch {
    return null
  }
}

export function ascolta<K extends keyof Eventi>(nome: K, fn: Eventi[K]): () => void {
  const sub = modulo?.addListener(nome, fn)
  return () => sub?.remove()
}

/**
 * Copia una password solo su questo iPhone (non va negli Appunti del Mac) e la
 * toglie dagli Appunti dopo `secondi`. false se la build non lo sa fare.
 */
export const copiaSegretaNativaPossibile = typeof modulo?.copiaSegreta === 'function'

export async function copiaSegretaNativa(testo: string, secondi: number): Promise<boolean> {
  if (!modulo?.copiaSegreta) {
    return false
  }
  try {
    await modulo.copiaSegreta(testo, secondi)
    return true
  } catch {
    return false
  }
}
