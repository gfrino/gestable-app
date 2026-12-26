/**
 * Progetti di Odoo (project): progetti, attivita' (project.task), fasi, stato,
 * sottoattivita', traguardi, ore e timer.
 *
 * Vale da Odoo 17 a 20. Quello che cambia tra le versioni, o che dipende dai
 * moduli e dai permessi, si legge dal server (fields_get): le priorita' (2
 * nella 17, 4 dalla 19), i modelli di attivita' e di progetto (dalla 19), le
 * ore (`hr_timesheet`) e il timer (OCA `project_timesheet_time_control`).
 */

import { callKw } from './client'
import { dataOdoo, htmlDaTesto, testoDaHtml } from './testo'

type Id = number
type M2o = [number, string] | false

export const MODELLO = 'project.task'
export const MODELLO_PROGETTO = 'project.project'

/** Gli stati che chiudono un'attivita', uguali dalla 17 alla 20. */
const CHIUSI = ['1_done', '1_canceled']
export const FATTA = '1_done'
export const IN_CORSO = '01_in_progress'
/** «In attesa» lo decide Odoo (attivita' bloccata da altre): non si sceglie. */
export const IN_ATTESA = '04_waiting_normal'

export function chiusa(stato: string): boolean {
  return CHIUSI.includes(stato)
}

/** Quante attivita' al massimo in un elenco. */
export const LIMITE = 300

export type Stato = { valore: string; nome: string }

export type Struttura = {
  /** Gli stati nella lingua dell'utente. */
  stati: Stato[]
  /** Quante stelle ha la priorita': 1 nella 17, 3 dalla 19. */
  stelle: number
  /** Dalla 19 un'attivita' puo' essere un modello: non e' lavoro da fare. */
  modelli: boolean
  modelliProgetto: boolean
  traguardi: boolean
  ore: boolean
  timer: boolean
}

type Campi = Record<string, { selection?: [string, string][] }>

const strutture = new Map<string, Promise<Struttura>>()

async function leggiStruttura(server: string): Promise<Struttura> {
  const leggi = (modello: string, campi: string[]) => callKw<Campi>(server, modello, 'fields_get', [campi], { attributes: ['selection'] })
  const [f, p] = await Promise.all([
    leggi(MODELLO, ['state', 'priority', 'has_template_ancestor', 'milestone_id', 'allow_milestones', 'timesheet_ids', 'allow_timesheets', 'effective_hours', 'show_time_control']),
    leggi(MODELLO_PROGETTO, ['is_template']),
  ])
  return {
    stati: (f.state?.selection || []).map(([valore, nome]) => ({ valore, nome })),
    stelle: Math.max(1, (f.priority?.selection?.length || 2) - 1),
    modelli: !!f.has_template_ancestor,
    modelliProgetto: !!p.is_template,
    traguardi: !!f.milestone_id && !!f.allow_milestones,
    ore: !!f.timesheet_ids && !!f.allow_timesheets && !!f.effective_hours,
    timer: !!f.show_time_control,
  }
}

export function struttura(server: string): Promise<Struttura> {
  let p = strutture.get(server)
  if (!p) {
    p = leggiStruttura(server)
    p.catch(() => strutture.delete(server))
    strutture.set(server, p)
  }
  return p
}

/** All'uscita: nomi degli stati e campi visibili dipendono dall'utente. */
export function dimenticaProgetti(): void {
  strutture.clear()
}

/** Icona dell'app Progetti di Odoo (uguale dalla 17 alla 20). */
export function iconaProgetti(server: string): string {
  return `${server}/project/static/description/icon.png`
}

// ---------------------------------------------------------------------------
// Elenco delle attivita'
// ---------------------------------------------------------------------------

export type Filtro = 'mie' | 'libere' | 'aperte' | 'chiuse'

export type Attivita = {
  id: Id
  titolo: string
  progettoId: Id | null
  progetto: string
  cliente: string
  faseId: Id | null
  fase: string
  stato: string
  priorita: number
  /** Data e ora di Odoo in ISO (si salva sul telefono com'e'); vuota se non c'e'. */
  scadenza: string
  assegnatari: Id[]
  sotto: number
  sottoFatte: number
}

type RigaAttivita = {
  id: Id
  name: string
  project_id: M2o
  partner_id: M2o
  stage_id: M2o
  state: string
  priority: string | false
  date_deadline: string | false
  user_ids: Id[]
  subtask_count: number
  closed_subtask_count: number
}

const CAMPI_ELENCO = ['name', 'project_id', 'partner_id', 'stage_id', 'state', 'priority', 'date_deadline', 'user_ids', 'subtask_count', 'closed_subtask_count']

function daRiga(r: RigaAttivita): Attivita {
  return {
    id: r.id,
    titolo: r.name,
    progettoId: r.project_id ? r.project_id[0] : null,
    progetto: r.project_id ? r.project_id[1] : '',
    cliente: r.partner_id ? r.partner_id[1] : '',
    faseId: r.stage_id ? r.stage_id[0] : null,
    fase: r.stage_id ? r.stage_id[1] : '',
    stato: r.state,
    priorita: Number(r.priority || 0),
    scadenza: dataOdoo(r.date_deadline)?.toISOString() || '',
    assegnatari: r.user_ids || [],
    sotto: r.subtask_count || 0,
    sottoFatte: r.closed_subtask_count || 0,
  }
}

function dominio(s: Struttura, filtro: Filtro, uid: number, testo: string, progetto: Id | null): unknown[] {
  const d: unknown[] = [['state', filtro === 'chiuse' ? 'in' : 'not in', CHIUSI]]
  if (s.modelli) {
    // Come «Le mie attivita'» di Odoo; le private (senza progetto) restano.
    d.push(['has_template_ancestor', '=', false], '|', ['project_id', '=', false], ['project_id.is_template', '=', false])
  }
  if (progetto) {
    d.push(['project_id', '=', progetto])
  }
  if (filtro === 'mie') {
    d.push(['user_ids', 'in', [uid]])
  } else {
    // Come in Odoo: le sottoattivita' stanno dentro la loro attivita', non nell'elenco del progetto.
    d.push(['display_in_project', '=', true])
    if (filtro === 'libere') {
      d.push(['user_ids', '=', false], ['project_id', '!=', false])
    }
  }
  const q = testo.trim()
  if (q) {
    d.push('|', '|', ['name', 'ilike', q], ['project_id', 'ilike', q], ['partner_id', 'ilike', q])
  }
  return d
}

export async function elencoAttivita(server: string, uid: number, filtro: Filtro, testo = '', progetto: Id | null = null): Promise<Attivita[]> {
  const s = await struttura(server)
  const righe = await callKw<RigaAttivita[]>(server, MODELLO, 'search_read', [], {
    domain: dominio(s, filtro, uid, testo, progetto),
    fields: CAMPI_ELENCO,
    // Le scadenze vuote vanno in fondo da sole.
    order: filtro === 'chiuse' ? 'date_last_stage_update desc, id desc' : progetto ? 'priority desc, sequence, date_deadline asc, id desc' : 'date_deadline asc, priority desc, id desc',
    limit: filtro === 'chiuse' ? 100 : LIMITE,
  })
  return righe.map(daRiga)
}

export type Conteggi = Record<'mie' | 'libere' | 'aperte', number>

export async function conteggi(server: string, uid: number, progetto: Id | null = null): Promise<Conteggi> {
  const s = await struttura(server)
  const conta = (f: Filtro) => callKw<number>(server, MODELLO, 'search_count', [dominio(s, f, uid, '', progetto)])
  const [mie, libere, aperte] = await Promise.all([conta('mie'), conta('libere'), conta('aperte')])
  return { mie, libere, aperte }
}

export type Gruppo = 'ritardo' | 'oggi' | 'settimana' | 'dopo' | 'senza'
export const GRUPPI: Gruppo[] = ['ritardo', 'oggi', 'settimana', 'dopo', 'senza']

/** In che gruppo sta una scadenza: conta il giorno del telefono, non l'ora. */
export function gruppoDi(scadenza: string, adesso = new Date()): Gruppo {
  if (!scadenza) {
    return 'senza'
  }
  const giorno = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const n = Math.round((giorno(new Date(scadenza)) - giorno(adesso)) / 86_400_000)
  return n < 0 ? 'ritardo' : n === 0 ? 'oggi' : n <= 7 ? 'settimana' : 'dopo'
}

// ---------------------------------------------------------------------------
// Progetti
// ---------------------------------------------------------------------------

export type Progetto = {
  id: Id
  nome: string
  cliente: string
  responsabile: [Id, string] | null
  preferito: boolean
  aperte: number
}

type RigaProgetto = { id: Id; name: string; partner_id: M2o; user_id: M2o; is_favorite: boolean; open_task_count: number }

const CAMPI_PROGETTO = ['name', 'partner_id', 'user_id', 'is_favorite', 'open_task_count']

function daProgetto(r: RigaProgetto, aperte = r.open_task_count || 0): Progetto {
  return {
    id: r.id,
    nome: r.name,
    cliente: r.partner_id ? r.partner_id[1] : '',
    responsabile: r.user_id || null,
    preferito: r.is_favorite,
    aperte,
  }
}

/**
 * Quante attivita' aperte per progetto, con lo stesso filtro dell'elenco: `open_task_count`
 * di Odoo conta anche le sottoattivita' e i modelli. Null se Odoo non risponde.
 */
async function apertePerProgetto(server: string, s: Struttura, uid: number): Promise<Map<Id, number> | null> {
  const d = [...dominio(s, 'aperte', uid, '', null), ['project_id', '!=', false]]
  try {
    // Dove ci sono i modelli (19 e 20) read_group e' sostituito da formatted_read_group.
    const righe = s.modelli
      ? await callKw<{ project_id: M2o; __count: number }[]>(server, MODELLO, 'formatted_read_group', [d, ['project_id'], ['__count']])
      : await callKw<{ project_id: M2o; __count: number }[]>(server, MODELLO, 'read_group', [d, ['project_id'], ['project_id']], { lazy: false })
    return new Map(righe.flatMap((r) => (r.project_id ? [[r.project_id[0], r.__count] as const] : [])))
  } catch {
    return null
  }
}

/** I progetti attivi, i preferiti in cima; con un testo cerca per nome o cliente. Con `uid` conta le attivita' aperte. */
export async function progetti(server: string, testo = '', uid?: number): Promise<Progetto[]> {
  const s = await struttura(server)
  const q = testo.trim()
  const base: unknown[] = [
    ...(s.modelliProgetto ? [['is_template', '=', false]] : []),
    ...(q ? ['|', ['name', 'ilike', q], ['partner_id', 'ilike', q]] : []),
  ]
  const leggi = (preferiti: boolean) =>
    callKw<RigaProgetto[]>(server, MODELLO_PROGETTO, 'search_read', [], {
      domain: [...base, ['is_favorite', '=', preferiti]],
      fields: CAMPI_PROGETTO,
      order: 'sequence, name, id',
      limit: LIMITE,
    })
  const [preferiti, altri, aperte] = await Promise.all([leggi(true), leggi(false), uid ? apertePerProgetto(server, s, uid) : null])
  return [...preferiti, ...altri].map((r) => daProgetto(r, aperte ? aperte.get(r.id) || 0 : undefined))
}

export async function progetto(server: string, id: Id): Promise<Progetto | null> {
  const [r] = await callKw<RigaProgetto[]>(server, MODELLO_PROGETTO, 'search_read', [], {
    domain: [['id', '=', id]],
    fields: CAMPI_PROGETTO,
    context: { active_test: false },
  })
  return r ? daProgetto(r) : null
}

/** Odoo lo permette a chi vede il progetto, anche senza il diritto di modificarlo. */
export async function cambiaPreferito(server: string, id: Id, si: boolean): Promise<void> {
  await callKw(server, MODELLO_PROGETTO, 'write', [[id], { is_favorite: si }])
}

export type Fase = { id: Id; nome: string; piegata: boolean }

export async function fasi(server: string, progettoId: Id): Promise<Fase[]> {
  const r = await callKw<{ id: Id; name: string; fold: boolean }[]>(server, 'project.task.type', 'search_read', [], {
    domain: [['project_ids', 'in', [progettoId]]],
    fields: ['name', 'fold'],
    order: 'sequence, id',
  })
  return r.map((x) => ({ id: x.id, nome: x.name, piegata: x.fold }))
}

// ---------------------------------------------------------------------------
// Un'attivita'
// ---------------------------------------------------------------------------

export type Scelta = { id: Id; nome: string }

export type Dettaglio = Attivita & {
  persone: Scelta[]
  clienteId: Id | null
  clienteAzienda: boolean
  email: string
  telefono: string
  descrizione: string
  /** Immagini, tabelle, elenchi, link...: riscriverla come testo li perderebbe. */
  descrizioneFormattata: boolean
  etichette: Scelta[]
  /** null se il progetto non usa i traguardi. */
  traguardi: boolean
  traguardo: Scelta | null
  padre: Scelta | null
  /** Il progetto accetta ore e l'utente le puo' vedere. */
  ore: boolean
  oreFatte: number
  orePreviste: number
  timer: 'start' | 'stop' | null
  segue: boolean
}

/** Vero se l'HTML contiene piu' di paragrafi e a capo. */
export function formattata(html: string | false | null | undefined): boolean {
  return !!html && /<(img|table|ul|ol|a|h[1-6]|pre|blockquote|iframe|video|hr|strong|b|em|i|u|s|font|code)\b|data-embedded|class="[^"]*\bo_(?!editable)/i.test(html)
}

export async function dettaglio(server: string, id: Id): Promise<Dettaglio | null> {
  const s = await struttura(server)
  const [r] = await callKw<(RigaAttivita & Record<string, unknown>)[]>(server, MODELLO, 'search_read', [], {
    domain: [['id', '=', id]],
    fields: [
      ...CAMPI_ELENCO,
      'description',
      'tag_ids',
      'parent_id',
      'allocated_hours',
      'message_is_follower',
      ...(s.traguardi ? ['allow_milestones', 'milestone_id'] : []),
      ...(s.ore ? ['allow_timesheets', 'effective_hours'] : []),
      ...(s.timer ? ['show_time_control'] : []),
    ],
    context: { active_test: false },
  })
  if (!r) {
    return null
  }
  const m2o = (v: unknown): Scelta | null => (Array.isArray(v) ? { id: v[0] as number, nome: v[1] as string } : null)
  const nomi = (modello: string, ids: Id[]) =>
    ids?.length ? callKw<{ id: Id; name: string }[]>(server, modello, 'read', [ids, ['name']]).catch(() => []) : Promise.resolve([])
  const [persone, etichette, partner] = await Promise.all([
    nomi('res.users', r.user_ids),
    nomi('project.tags', r.tag_ids as Id[]),
    r.partner_id
      ? callKw<{ phone: string | false; email: string | false; is_company: boolean }[]>(server, 'res.partner', 'read', [[r.partner_id[0]], ['phone', 'email', 'is_company']]).catch(() => [])
      : Promise.resolve([]),
  ])
  return {
    ...daRiga(r),
    persone: r.user_ids.map((u) => ({ id: u, nome: persone.find((p) => p.id === u)?.name || '?' })),
    clienteId: r.partner_id ? r.partner_id[0] : null,
    clienteAzienda: !!partner[0]?.is_company,
    email: partner[0]?.email || '',
    telefono: partner[0]?.phone || '',
    descrizione: testoDaHtml(r.description as string),
    descrizioneFormattata: formattata(r.description as string),
    etichette: etichette.map((x) => ({ id: x.id, nome: x.name })),
    traguardi: s.traguardi && !!r.allow_milestones,
    traguardo: m2o(r.milestone_id),
    padre: m2o(r.parent_id),
    ore: s.ore && !!r.project_id && !!r.allow_timesheets,
    oreFatte: (r.effective_hours as number) || 0,
    orePreviste: (r.allocated_hours as number) || 0,
    timer: r.show_time_control === 'start' || r.show_time_control === 'stop' ? r.show_time_control : null,
    segue: !!r.message_is_follower,
  }
}

export async function sottoattivita(server: string, id: Id): Promise<Attivita[]> {
  const r = await callKw<RigaAttivita[]>(server, MODELLO, 'search_read', [], {
    domain: [['parent_id', '=', id]],
    fields: CAMPI_ELENCO,
    order: 'sequence, id',
  })
  return r.map(daRiga)
}

export async function elenco(server: string, cosa: 'etichette' | 'traguardi', progettoId: Id | null): Promise<Scelta[]> {
  const [modello, domain, order]: [string, unknown[], string] =
    cosa === 'etichette' ? ['project.tags', [], 'name'] : ['project.milestone', [['project_id', '=', progettoId]], 'deadline, id']
  const r = await callKw<{ id: Id; name: string }[]>(server, modello, 'search_read', [], { domain, fields: ['name'], order, limit: 200 })
  return r.map((x) => ({ id: x.id, nome: x.name }))
}

/** La data per Odoo: UTC, senza fuso («2026-12-31 16:00:00»). */
export function perOdoo(d: Date): string {
  return d.toISOString().slice(0, 19).replace('T', ' ')
}

export type Modifica = Partial<{
  stato: string
  faseId: Id
  priorita: number
  persone: Id[]
  scadenza: Date | null
  clienteId: Id | false
  progettoId: Id
  etichette: Id[]
  traguardoId: Id | false
  titolo: string
  descrizione: string
}>

export async function aggiorna(server: string, id: Id, m: Modifica): Promise<void> {
  const v: Record<string, unknown> = {}
  if (m.stato !== undefined) v.state = m.stato
  if (m.faseId !== undefined) v.stage_id = m.faseId
  if (m.priorita !== undefined) v.priority = String(m.priorita)
  if (m.persone !== undefined) v.user_ids = [[6, 0, m.persone]]
  if (m.scadenza !== undefined) v.date_deadline = m.scadenza ? perOdoo(m.scadenza) : false
  if (m.clienteId !== undefined) v.partner_id = m.clienteId
  if (m.progettoId !== undefined) v.project_id = m.progettoId
  if (m.etichette !== undefined) v.tag_ids = [[6, 0, m.etichette]]
  if (m.traguardoId !== undefined) v.milestone_id = m.traguardoId
  if (m.titolo !== undefined) v.name = m.titolo.trim()
  if (m.descrizione !== undefined) v.description = htmlDaTesto(m.descrizione)
  await callKw(server, MODELLO, 'write', [[id], v])
}

export type Nuova = {
  titolo: string
  descrizione: string
  /** Per una sottoattivita' il progetto lo prende Odoo dal padre. */
  progettoId: Id | null
  padreId: Id | null
  persone: Id[]
  scadenza: Date | null
  priorita: number
}

export async function crea(server: string, n: Nuova): Promise<Id> {
  const v: Record<string, unknown> = {
    name: n.titolo.trim(),
    priority: String(n.priorita),
    user_ids: [[6, 0, n.persone]],
  }
  if (n.descrizione.trim()) v.description = htmlDaTesto(n.descrizione)
  if (n.scadenza) v.date_deadline = perOdoo(n.scadenza)
  if (n.padreId) {
    v.parent_id = n.padreId
  } else if (n.progettoId) {
    v.project_id = n.progettoId
  }
  return callKw<Id>(server, MODELLO, 'create', [v])
}

// ---------------------------------------------------------------------------
// Ore
// ---------------------------------------------------------------------------

export type RigaOre = { id: Id; data: string; descrizione: string; ore: number; persona: string }

export async function ore(server: string, id: Id): Promise<RigaOre[]> {
  const r = await callKw<{ id: Id; date: string; name: string | false; unit_amount: number; employee_id: M2o }[]>(server, 'account.analytic.line', 'search_read', [], {
    domain: [['task_id', '=', id]],
    fields: ['date', 'name', 'unit_amount', 'employee_id'],
    order: 'date desc, id desc',
    limit: 50,
  })
  return r.map((x) => ({
    id: x.id,
    data: x.date,
    descrizione: x.name && x.name !== '/' ? x.name : '',
    ore: x.unit_amount || 0,
    persona: x.employee_id ? x.employee_id[1] : '',
  }))
}

export async function aggiungiOre(server: string, a: Dettaglio, quante: number, descrizione: string, data: string): Promise<void> {
  await callKw(server, 'account.analytic.line', 'create', [
    { task_id: a.id, project_id: a.progettoId, name: descrizione.trim() || a.titolo, unit_amount: quante, date: data },
  ])
}

/** Come il pulsante di Odoo (OCA): la procedura ferma anche l'eventuale altro timer in corso. */
export async function avviaTimer(server: string, a: Dettaglio): Promise<void> {
  const context = { default_task_id: a.id, default_project_id: a.progettoId }
  const mago = await callKw<Id>(server, 'hr.timesheet.switch', 'create', [{ name: a.titolo }], { context })
  await callKw(server, 'hr.timesheet.switch', 'action_switch', [[mago]], { context })
}

export async function fermaTimer(server: string, id: Id): Promise<void> {
  await callKw(server, MODELLO, 'button_end_work', [[id]])
}
