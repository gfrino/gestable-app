/**
 * VOIP AI (modulo ai_telemarketing_twilio): numeri di telefono, registro delle
 * chiamate, orari di apertura e giorni di chiusura, con le schermate dell'app.
 *
 * Tutto passa dai modelli di Odoo con i diritti dell'utente: i numeri li
 * modifica ogni utente interno (come nel browser), orari e chiusure solo
 * l'amministratore (base.group_system); chi puo' scrivere lo dice Odoo
 * (check_access_rights). Le regole del modulo (una sola linea diretta per
 * collaboratore, sempre un numero principale, date di chiusura in ordine)
 * restano sul server: gli errori sono i suoi.
 *
 * Le impostazioni del modulo (Twilio, OpenAI, trunk, assistente) restano in
 * Odoo Web: sono rare e piene di chiavi.
 */

import { callKw } from './client'
import { dataOdoo } from './testo'

type Id = number
type Valori = Record<string, unknown>

const NUMERI = 'ai.telemarketing.number'
const REGISTRO = 'ai.telemarketing.call.log'
const ORARI = 'ai.telemarketing.office.hour'
const CHIUSURE = 'ai.telemarketing.closure'

export function iconaVoipAi(server: string): string {
  return `${server}/ai_telemarketing_twilio/static/description/icon.png`
}

function m2o(v: unknown): { id: number; nome: string } | null {
  return Array.isArray(v) && typeof v[0] === 'number' ? { id: v[0], nome: String(v[1] ?? '') } : null
}

function testo(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** L'utente puo' scrivere questo modello? Nel dubbio no: i pulsanti restano nascosti. */
async function puoScrivere(server: string, modello: string): Promise<boolean> {
  try {
    return !!(await callKw<boolean>(server, modello, 'check_access_rights', ['write'], { raise_exception: false }))
  } catch {
    try {
      return !!(await callKw<boolean>(server, modello, 'has_access', ['write']))
    } catch {
      return false
    }
  }
}

// ---------------------------------------------------------------------------
// Numeri di telefono
// ---------------------------------------------------------------------------

export type Operatore = 'twilio' | 'voiptel' | 'sunrise'

function operatoreDa(carrier: unknown): Operatore {
  return carrier === 'voiptel' || carrier === 'sunrise' ? carrier : 'twilio'
}

export type Numero = {
  id: Id
  /** Etichetta («Ufficio principale», «Diretto Mario»). */
  nome: string
  /** In formato internazionale (E.164). */
  numero: string
  operatore: Operatore
  /** Numero principale: il Caller ID di chi non ha una linea diretta, e il centralino. */
  principale: boolean
  /** Il collaboratore che ha questo numero come linea diretta. */
  collaboratore: { id: number; nome: string } | null
  trunk: { id: number; nome: string } | null
  attivo: boolean
  note: string
}

const CAMPI_NUMERO = ['name', 'phone_number', 'carrier', 'is_default', 'user_id', 'trunk_id', 'active', 'note']

function numero(r: Valori): Numero {
  return {
    id: r.id as Id,
    nome: testo(r.name),
    numero: testo(r.phone_number),
    operatore: operatoreDa(r.carrier),
    principale: !!r.is_default,
    collaboratore: m2o(r.user_id),
    trunk: m2o(r.trunk_id),
    attivo: r.active !== false,
    note: testo(r.note),
  }
}

/** I numeri attivi (o gli archiviati), il principale per primo come in Odoo. */
export async function numeri(server: string, archiviati = false): Promise<Numero[]> {
  const r = await callKw<Valori[]>(server, NUMERI, 'search_read', [[['active', '=', !archiviati]]], {
    fields: CAMPI_NUMERO,
    context: { active_test: false },
  })
  return r.map(numero)
}

export async function leggiNumero(server: string, id: Id): Promise<Numero | null> {
  const r = await callKw<Valori[]>(server, NUMERI, 'read', [[id], CAMPI_NUMERO], { context: { active_test: false } })
  return r[0] ? numero(r[0]) : null
}

export type ModificheNumero = {
  nome: string
  numero: string
  operatore: Operatore
  principale: boolean
  collaboratoreId: number | null
  trunkId: number | null
  attivo: boolean
  note: string
}

function valoriNumero(m: ModificheNumero): Valori {
  return {
    name: m.nome.trim(),
    phone_number: m.numero.replace(/[\s.\-()/]/g, ''),
    carrier: m.operatore,
    is_default: m.principale,
    user_id: m.collaboratoreId || false,
    // Il trunk vale solo per VoipTel (nel browser il campo sparisce con Twilio).
    trunk_id: m.operatore === 'voiptel' ? m.trunkId || false : false,
    active: m.attivo,
    note: m.note.trim() || false,
  }
}

export async function creaNumero(server: string, m: ModificheNumero): Promise<Id> {
  return callKw<Id>(server, NUMERI, 'create', [valoriNumero(m)])
}

/** Il numero, l'operatore e il trunk di un numero esistente non si cambiano dall'app. */
export async function salvaNumero(server: string, id: Id, m: ModificheNumero): Promise<void> {
  const valori = valoriNumero(m)
  delete valori.phone_number
  delete valori.carrier
  delete valori.trunk_id
  await callKw(server, NUMERI, 'write', [[id], valori])
}

/** Un numero tra cui scegliere: dei trunk VoipTel o dell'account Twilio. */
export type NumeroDisponibile = {
  numero: string
  operatore: Operatore
  trunk: { id: number; nome: string } | null
  /** Il nome che il numero ha su Twilio (vuoto per VoipTel). */
  etichetta: string
  /** Il numero e' gia' in VOIP AI: attivo («inUso») o archiviato. */
  esistente: { id: number; nome: string } | null
  inUso: boolean
}

/**
 * I numeri dei trunk VoipTel e dell'account Twilio, i liberi per primi:
 * operatore e trunk li decide Odoo. Serve il diritto di creare numeri.
 */
export async function numeriDisponibili(server: string): Promise<NumeroDisponibile[]> {
  const r = await callKw<Valori[]>(server, NUMERI, 'available_numbers', [], {})
  return (Array.isArray(r) ? r : []).map((x) => ({
    numero: testo(x.phone_number),
    operatore: operatoreDa(x.carrier),
    trunk: typeof x.trunk_id === 'number' ? { id: x.trunk_id, nome: testo(x.trunk_name) } : null,
    etichetta: testo(x.label),
    esistente: typeof x.number_id === 'number' ? { id: x.number_id, nome: testo(x.number_name) } : null,
    inUso: !!x.in_use,
  }))
}

export async function eliminaNumero(server: string, id: Id): Promise<void> {
  await callKw(server, NUMERI, 'unlink', [[id]])
}

export type Scelta = { id: number; nome: string }

/** I collaboratori che possono avere una linea diretta (softphone abilitato). */
export async function collaboratori(server: string): Promise<Scelta[]> {
  const r = await callKw<Valori[]>(server, 'res.users', 'search_read', [[['softphone_enabled', '=', true], ['share', '=', false]]], {
    fields: ['name'],
    order: 'name',
  })
  return r.map((x) => ({ id: x.id as number, nome: testo(x.name) }))
}

// ---------------------------------------------------------------------------
// Registro delle chiamate
// ---------------------------------------------------------------------------

export type FiltroRegistro = 'tutte' | 'ricevute' | 'effettuate' | 'perse'

/** Chiamate in entrata senza risposta: occupato, nessuna risposta, annullata, fallita. */
const STATI_PERSE = ['no-answer', 'busy', 'canceled', 'failed']

function dominioRegistro(filtro: FiltroRegistro, cerca: string): unknown[] {
  const d: unknown[] = []
  if (filtro === 'ricevute') {
    d.push(['direction', '=', 'inbound'])
  } else if (filtro === 'effettuate') {
    d.push(['direction', '=', 'outbound'])
  } else if (filtro === 'perse') {
    d.push(['direction', '=', 'inbound'], ['status', 'in', STATI_PERSE])
  }
  const q = cerca.trim()
  if (q) {
    d.push('|', '|', ['caller_number', 'ilike', q], ['called_number', 'ilike', q], ['partner_id.name', 'ilike', q])
  }
  return d
}

export type VoceRegistro = {
  id: Id
  data: Date | null
  entrata: boolean
  /** Il numero dall'altra parte (chi chiama o chi e' stato chiamato). */
  numero: string
  contatto: { id: number; nome: string } | null
  stato: string
  durata: number
  /** Gestita dall'assistente AI o da un collega. */
  ai: boolean
  operatore: { id: number; nome: string } | null
  /** L'assistente ha creato (o confermato) un lead. */
  lead: boolean
  riassunto: string
}

const CAMPI_VOCE = [
  'create_date',
  'direction',
  'caller_number',
  'phone_used',
  'partner_id',
  'status',
  'duration',
  'handled_by',
  'agent_user_id',
  'lead_created_flag',
  'ai_outcome_summary',
]

function voce(r: Valori): VoceRegistro {
  const entrata = r.direction === 'inbound'
  return {
    id: r.id as Id,
    data: dataOdoo(r.create_date as string),
    entrata,
    numero: testo(r.caller_number) || testo(r.phone_used),
    contatto: m2o(r.partner_id),
    stato: testo(r.status),
    durata: (r.duration as number) || 0,
    ai: r.handled_by === 'ai',
    operatore: m2o(r.agent_user_id),
    lead: !!r.lead_created_flag,
    riassunto: testo(r.ai_outcome_summary),
  }
}

export async function registro(server: string, filtro: FiltroRegistro, cerca = '', quante = 80): Promise<VoceRegistro[]> {
  const r = await callKw<Valori[]>(server, REGISTRO, 'search_read', [dominioRegistro(filtro, cerca)], {
    fields: CAMPI_VOCE,
    order: 'id desc',
    limit: quante,
  })
  return r.map(voce)
}

export type DettaglioChiamata = VoceRegistro & {
  chiamato: string
  citta: string
  paese: string
  leadId: { id: number; nome: string } | null
  /** Riassunto della conversazione (scritto dall'AI dopo la chiamata). */
  sintesi: string
  statoSintesi: string
  /** Quella dell'assistente AI in diretta o, per i colleghi, quella della registrazione. */
  trascrizione: string
  qualita: string
  notaQualita: string
}

/** Come _call_transcript di Odoo: '[]' (il valore iniziale) non e' una trascrizione. */
function trascrizione(x: Valori): string {
  const diretta = testo(x.conversation_history).trim()
  return (['[]', '{}', 'null', 'None'].includes(diretta) ? '' : diretta) || testo(x.recording_transcript).trim()
}

export async function dettaglioChiamata(server: string, id: Id): Promise<DettaglioChiamata | null> {
  const r = await callKw<Valori[]>(server, REGISTRO, 'read', [
    [id],
    [
      ...CAMPI_VOCE,
      'called_number',
      'caller_city',
      'caller_country',
      'lead_id',
      'call_summary',
      'summary_state',
      'recording_transcript',
      'conversation_history',
      'audio_quality',
      'audio_quality_note',
    ],
  ])
  const x = r[0]
  if (!x) {
    return null
  }
  return {
    ...voce(x),
    chiamato: testo(x.called_number),
    citta: testo(x.caller_city),
    paese: testo(x.caller_country),
    leadId: m2o(x.lead_id),
    sintesi: testo(x.call_summary),
    statoSintesi: testo(x.summary_state),
    trascrizione: trascrizione(x),
    qualita: testo(x.audio_quality),
    notaQualita: testo(x.audio_quality_note),
  }
}

/** Chiamate di oggi (dalla mezzanotte del telefono): ricevute, effettuate, perse, dall'assistente. */
export type Oggi = { ricevute: number; effettuate: number; perse: number; ai: number }

export async function chiamateOggi(server: string): Promise<Oggi> {
  const mezzanotte = new Date()
  mezzanotte.setHours(0, 0, 0, 0)
  // Odoo salva in UTC «AAAA-MM-GG HH:MM:SS».
  const da = mezzanotte.toISOString().slice(0, 19).replace('T', ' ')
  const conta = (d: unknown[]) => callKw<number>(server, REGISTRO, 'search_count', [[['create_date', '>=', da], ...d]])
  const [ricevute, effettuate, perse, ai] = await Promise.all([
    conta([['direction', '=', 'inbound']]),
    conta([['direction', '=', 'outbound']]),
    conta([['direction', '=', 'inbound'], ['status', 'in', STATI_PERSE]]),
    conta([['handled_by', '=', 'ai']]),
  ])
  return { ricevute, effettuate, perse, ai }
}

// ---------------------------------------------------------------------------
// Orari di apertura e giorni di chiusura
// ---------------------------------------------------------------------------

/** 0 = lunedi' ... 6 = domenica, come in Odoo. */
export type Fascia = { id: Id; giorno: number; dalle: number; alle: number }

export async function orari(server: string): Promise<Fascia[]> {
  const r = await callKw<Valori[]>(server, ORARI, 'search_read', [[]], { fields: ['dayofweek', 'hour_from', 'hour_to'] })
  return r.map((x) => ({ id: x.id as Id, giorno: Number(x.dayofweek) || 0, dalle: (x.hour_from as number) || 0, alle: (x.hour_to as number) || 0 }))
}

export async function salvaFascia(server: string, f: Omit<Fascia, 'id'> & { id?: Id }): Promise<Id> {
  const v = { dayofweek: String(f.giorno), hour_from: f.dalle, hour_to: f.alle }
  if (f.id) {
    await callKw(server, ORARI, 'write', [[f.id], v])
    return f.id
  }
  return callKw<Id>(server, ORARI, 'create', [v])
}

export async function eliminaFascia(server: string, id: Id): Promise<void> {
  await callKw(server, ORARI, 'unlink', [[id]])
}

export type Chiusura = {
  id: Id
  motivo: string
  /** «AAAA-MM-GG». */
  dal: string
  /** Vuoto: un giorno solo. */
  al: string
  ogniAnno: boolean
  messaggio: string
}

export async function chiusure(server: string): Promise<Chiusura[]> {
  const r = await callKw<Valori[]>(server, CHIUSURE, 'search_read', [[]], {
    fields: ['name', 'date_from', 'date_to', 'recurring', 'ai_message'],
  })
  return r.map((x) => ({
    id: x.id as Id,
    motivo: testo(x.name),
    dal: testo(x.date_from),
    al: testo(x.date_to),
    ogniAnno: !!x.recurring,
    messaggio: testo(x.ai_message),
  }))
}

export async function salvaChiusura(server: string, ch: Omit<Chiusura, 'id'> & { id?: Id }): Promise<Id> {
  const v = { name: ch.motivo.trim(), date_from: ch.dal, date_to: ch.al || false, recurring: ch.ogniAnno, ai_message: ch.messaggio.trim() || false }
  if (ch.id) {
    await callKw(server, CHIUSURE, 'write', [[ch.id], v])
    return ch.id
  }
  return callKw<Id>(server, CHIUSURE, 'create', [v])
}

export async function eliminaChiusura(server: string, id: Id): Promise<void> {
  await callKw(server, CHIUSURE, 'unlink', [[id]])
}

/** Chi puo' cambiare orari e chiusure (amministratore di Odoo). */
export function puoModificareOrari(server: string): Promise<boolean> {
  return puoScrivere(server, ORARI)
}

export function puoModificareNumeri(server: string): Promise<boolean> {
  return puoScrivere(server, NUMERI)
}

/** 8.5 -> «08:30». */
export function ora(valore: number): string {
  const v = Math.max(0, Math.min(24, valore || 0))
  let h = Math.floor(v)
  let m = Math.round((v - h) * 60)
  if (m === 60) {
    h += 1
    m = 0
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
