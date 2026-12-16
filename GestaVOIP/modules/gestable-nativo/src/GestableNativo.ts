/**
 * GestABLE nativo. iOS: chiamate chieste da Siri e dai Recenti del Telefono, schermata CarPlay,
 * scanner degli scontrini per le Spese, token delle notifiche VoIP. Android: la chiamata in
 * arrivo (notifica a tutto schermo). Opzionale: nelle build senza il modulo (o senza una
 * funzione) tutto non fa nulla, cosi' lo stesso JavaScript va su ogni build.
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
  /** iOS: token PushKit nuovo ('' se iOS l'ha tolto). */
  onTokenVoip: (e: { token: string }) => void
  /** iOS: chiamata chiusa da un annullamento arrivato con la notifica VoIP. */
  onChiamataChiusa: (e: { uuid: string }) => void
  /** Android: «Rifiuta» nella notifica della chiamata in arrivo. */
  onRifiutaChiamata: (e: { uuid: string }) => void
}

type Modulo = {
  prendiNumeroInAttesa?(): string | null
  autoCollegata?(): boolean
  aggiornaAuto?(d: DatiAuto): Promise<void>
  chiediSiri?(): Promise<boolean>
  tokenVoip?(): string | null
  mostraChiamataInArrivo?(uuid: string, nome: string, numero: string): void
  togliChiamataInArrivo?(): void
  microfonoInChiamata?(): boolean
  schermoInteroConsentito?(): boolean
  apriPermessoSchermoIntero?(): void
  sopraBlocco?(attivo: boolean): void
  guidaTapToPayDisponibile?(): boolean
  mostraGuidaTapToPay?(): Promise<boolean>
  scannerScontrini?(): boolean
  scansionaScontrino?(): Promise<string[]>
  scegliFotoScontrino?(): Promise<string[]>
  leggiTestoScontrino?(pagine: string[]): Promise<string[]>
  aiScontriniDisponibile?(): boolean
  analizzaScontrino?(testo: string, categorie: string[]): Promise<DatiScontrinoAI | null>
  addListener<K extends keyof Eventi>(nome: K, fn: Eventi[K]): EventSubscription
}

const modulo = requireOptionalNativeModule<Modulo>('GestableNativo')

export const nativoDisponibile = !!modulo

export function prendiNumeroInAttesa(): string | null {
  return modulo?.prendiNumeroInAttesa?.() ?? null
}

export function autoCollegata(): boolean {
  return modulo?.autoCollegata?.() ?? false
}

export async function aggiornaAuto(d: DatiAuto): Promise<void> {
  await modulo?.aggiornaAuto?.(d)
}

export async function chiediSiri(): Promise<boolean> {
  return modulo?.chiediSiri ? modulo.chiediSiri() : false
}

// ---------------------------------------------------------------- chiamate (Asterisk)

/** iOS: token PushKit esadecimale delle notifiche di chiamata, null finche' iOS non lo da'. */
export function tokenVoip(): string | null {
  return modulo?.tokenVoip?.() || null
}

/** Android: notifica di chiamata in arrivo (squillo, schermo intero, Rispondi e Rifiuta). */
export function mostraChiamataInArrivo(uuid: string, nome: string, numero: string): void {
  modulo?.mostraChiamataInArrivo?.(uuid, nome, numero)
}

export function togliChiamataInArrivo(): void {
  modulo?.togliChiamataInArrivo?.()
}

/** Android: chiamata risposta, il microfono resta acceso anche con l'app in secondo piano. */
export function microfonoInChiamata(): boolean {
  return modulo?.microfonoInChiamata?.() ?? false
}

/** Android 14+: l'utente ha consentito la chiamata a tutto schermo? (true dove non serve). */
export function schermoInteroConsentito(): boolean {
  return modulo?.schermoInteroConsentito?.() ?? true
}

export function apriPermessoSchermoIntero(): void {
  modulo?.apriPermessoSchermoIntero?.()
}

/** Android: durante una chiamata l'app si mostra sopra lo schermo bloccato. */
export function sopraBlocco(attivo: boolean): void {
  modulo?.sopraBlocco?.(attivo)
}

/**
 * C'e' lo scanner degli scontrini in questa build? Le build iOS precedenti alla
 * 1.2 e quelle Android precedenti alla 2.2.0 non l'hanno: li' le Spese restano
 * quelle di Odoo. Su Android e' lo scanner di Google (ML Kit).
 */
export const spesePossibili = typeof modulo?.scansionaScontrino === 'function'

/** Scontrino fotografato con lo scanner di iOS o di Google (Android): indirizzi file:// delle pagine, [] se annullato. */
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

/** Tap to Pay on iPhone: la guida ufficiale di Apple c'e' (iOS 18+, telefono adatto). */
export function guidaTapToPayDisponibile(): boolean {
  try {
    return !!modulo?.guidaTapToPayDisponibile?.()
  } catch {
    return false
  }
}

/** Apre la guida di Apple; false se non si e' aperta (l'app mostra la sua). */
export async function mostraGuidaTapToPay(): Promise<boolean> {
  try {
    return !!(await modulo?.mostraGuidaTapToPay?.())
  } catch {
    return false
  }
}
