/**
 * Presenze di Odoo (modulo hr_attendance): entrata e uscita del dipendente
 * collegato, ore di oggi e della settimana, le ultime timbrature e, per chi
 * gestisce le presenze, chi c'e' adesso.
 *
 * Si usano le stesse rotte del pulsante in alto nel browser di Odoo, uguali
 * dalla 17 alla 20:
 * - `/hr_attendance/attendance_user_data`: stato del dipendente dell'utente
 *   ({} se l'utente non ha un dipendente);
 * - `/hr_attendance/systray_check_in_out`: entrata o uscita (Odoo decide quale,
 *   registra luogo da IP e modalita' «systray» come il browser).
 * Il menu dell'app Presenze lo vede solo chi gestisce le presenze: il
 * dipendente normale timbra senza menu, per questo l'app chiede la rotta.
 *
 * Le timbrature (hr.attendance) si leggono con i permessi di Odoo: il
 * dipendente vede le sue, il responsabile quelle dei suoi, l'amministratore
 * tutte. Le date di Odoo sono in UTC.
 */

import { leggi, scrivi } from './archivio'
import { callKw, ErroreOdoo, rpc } from './client'

type Id = number
type M2o = [number, string] | false

export const MODELLO_PRESENZA = 'hr.attendance'

/** Icona dell'app Presenze di Odoo. */
export function iconaPresenze(server: string): string {
  return `${server}/hr_attendance/static/description/icon.png`
}

/** Da «AAAA-MM-GG HH:MM:SS» (UTC, come lo da' Odoo) a una data del telefono. */
export function daUtc(s: string | false | null | undefined): Date | null {
  if (!s) return null
  const d = new Date(`${s.replace(' ', 'T')}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

function aUtc(d: Date): string {
  return d.toISOString().slice(0, 19).replace('T', ' ')
}

export type StatoPresenza = {
  dipendenteId: Id
  presente: boolean
  /** Entrata in corso (o l'ultima), ora del telefono. */
  entrata: Date | null
  /** Ore di oggi gia' chiuse prima dell'entrata in corso. */
  orePrimaOggi: number
  /** Ore di oggi al momento della lettura. */
  oreOggi: number
  /** L'azienda permette di timbrare dal pulsante (come nel browser). */
  timbraDaApp: boolean
}

type DatiUtente = {
  id?: Id
  attendance_state?: string
  last_check_in?: string | false
  hours_today?: number
  hours_previously_today?: number
  display_systray?: boolean
}

function daDati(d: DatiUtente | null | undefined): StatoPresenza | null {
  if (!d || !d.id) {
    return null
  }
  return {
    dipendenteId: d.id,
    presente: d.attendance_state === 'checked_in',
    entrata: daUtc(d.last_check_in),
    orePrimaOggi: d.hours_previously_today || 0,
    oreOggi: d.hours_today || 0,
    timbraDaApp: d.display_systray !== false,
  }
}

/** Lo stato del dipendente dell'utente collegato; null se l'utente non e' un dipendente. */
export async function statoPresenza(server: string): Promise<StatoPresenza | null> {
  return daDati(await rpc<DatiUtente>(server, '/hr_attendance/attendance_user_data'))
}

/** Entrata se fuori, uscita se dentro: Odoo decide, come il pulsante del browser. */
export async function timbra(server: string): Promise<StatoPresenza | null> {
  return daDati(await rpc<DatiUtente>(server, '/hr_attendance/systray_check_in_out'))
}

/**
 * Le Presenze ci sono e l'utente puo' timbrare? (modulo installato e utente
 * con un dipendente). Il risultato resta sul telefono per mostrare subito
 * l'icona; null = non si sa (rete).
 */
export async function presenzePossibili(server: string, uid: number): Promise<boolean | null> {
  try {
    const ok = !!(await statoPresenza(server))
    scrivi(server, uid, 'presenze-ok', ok)
    return ok
  } catch (e) {
    // 404: il modulo non c'e'.
    if (e instanceof ErroreOdoo && e.tipo === 'modulo') {
      scrivi(server, uid, 'presenze-ok', false)
      return false
    }
    return null
  }
}

export function presenzeSalvate(server: string, uid: number): boolean {
  return !!leggi<boolean>(server, uid, 'presenze-ok')
}

export type Timbratura = {
  id: Id
  entrata: Date
  uscita: Date | null
  /** Ore lavorate (worked_hours); per una timbratura aperta si calcolano sul telefono. */
  ore: number
  straordinario: number
  dipendente: string
  dipendenteId: Id | null
}

type Riga = {
  id: Id
  employee_id: M2o
  check_in: string
  check_out: string | false
  worked_hours?: number
  overtime_hours?: number
}

const campiServer = new Map<string, Promise<Set<string>>>()

function campi(server: string): Promise<Set<string>> {
  let p = campiServer.get(server)
  if (!p) {
    p = callKw<Record<string, unknown>>(server, MODELLO_PRESENZA, 'fields_get', [], { attributes: ['type'] }).then((f) => new Set(Object.keys(f)))
    p.catch(() => campiServer.delete(server))
    campiServer.set(server, p)
  }
  return p
}

function daRiga(r: Riga): Timbratura {
  return {
    id: r.id,
    entrata: daUtc(r.check_in) || new Date(),
    uscita: daUtc(r.check_out),
    ore: r.worked_hours || 0,
    straordinario: r.overtime_hours || 0,
    dipendente: r.employee_id ? r.employee_id[1] : '',
    dipendenteId: r.employee_id ? r.employee_id[0] : null,
  }
}

async function cerca(server: string, dominio: unknown[], limit: number): Promise<Timbratura[]> {
  const f = await campi(server)
  const leggere = ['employee_id', 'check_in', 'check_out', 'worked_hours', 'overtime_hours'].filter((x) => f.has(x))
  const righe = await callKw<Riga[]>(server, MODELLO_PRESENZA, 'search_read', [], { domain: dominio, fields: leggere, order: 'check_in desc', limit })
  return righe.map(daRiga)
}

/**
 * Le timbrature del dipendente dagli ultimi `giorni` giorni, dalla piu' recente.
 * null se Odoo non le lascia leggere a questo utente.
 */
export async function mieTimbrature(server: string, dipendenteId: Id, giorni = 35): Promise<Timbratura[] | null> {
  const dal = new Date()
  dal.setHours(0, 0, 0, 0)
  dal.setDate(dal.getDate() - giorni)
  try {
    return await cerca(server, [['employee_id', '=', dipendenteId], ['check_in', '>=', aUtc(dal)]], 300)
  } catch (e) {
    if (e instanceof ErroreOdoo && (e.tipo === 'rete' || e.tipo === 'sessione')) throw e
    return null
  }
}

/** Chi e' entrato e non e' ancora uscito, tra i dipendenti che l'utente puo' vedere (senza se stesso). */
export async function presentiOra(server: string, dipendenteId: Id | null): Promise<Timbratura[]> {
  try {
    const dominio: unknown[] = [['check_out', '=', false]]
    if (dipendenteId) dominio.push(['employee_id', '!=', dipendenteId])
    return await cerca(server, dominio, 200)
  } catch {
    return []
  }
}

/** Foto del dipendente (la versione pubblica, che ogni utente interno puo' vedere). */
export function urlFotoDipendente(server: string, id: Id): string {
  return `${server}/web/image/hr.employee.public/${id}/avatar_128`
}

/** Ore lavorate di una timbratura, aggiornate al momento per quella aperta. */
export function oreDi(x: Timbratura, ora: Date): number {
  return x.uscita ? x.ore : Math.max(0, (ora.getTime() - x.entrata.getTime()) / 3_600_000)
}

/** AAAA-MM-GG del giorno locale. */
export function giornoDi(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ------------------------------------------------------------------ modifica

/** Una timbratura sola, per la schermata di modifica; null se non c'e' piu' o non si vede. */
export async function leggiTimbratura(server: string, id: Id): Promise<Timbratura | null> {
  const r = await cerca(server, [['id', '=', id]], 1)
  return r[0] || null
}

/** Quale controllo dei permessi ha il server: `has_access` (Odoo 18 in su) o i due di Odoo 17. */
const apiAccesso = new Map<string, 'has_access' | 'check'>()

function diRete(e: unknown): boolean {
  return e instanceof ErroreOdoo && (e.tipo === 'rete' || e.tipo === 'sessione' || e.tipo === 'occupato')
}

/**
 * Odoo permette `op` su tutte queste timbrature? Lo decide Odoo con le sue
 * regole (diritti del gruppo e regole sui record: il responsabile solo per i
 * suoi dipendenti, in Odoo 20 anche il dipendente sulle sue). Con [] si
 * chiede solo se il gruppo dell'utente puo' farlo in generale.
 */
async function puo(server: string, ids: Id[], op: 'write' | 'unlink'): Promise<boolean> {
  const api = apiAccesso.get(server)
  if (api !== 'check') {
    try {
      const ok = await callKw<boolean>(server, MODELLO_PRESENZA, 'has_access', [ids, op])
      apiAccesso.set(server, 'has_access')
      return !!ok
    } catch (e) {
      if (diRete(e)) throw e
      if (api === 'has_access') return false
      apiAccesso.set(server, 'check') // Odoo 17: has_access non esiste
    }
  }
  try {
    if (!(await callKw<boolean>(server, MODELLO_PRESENZA, 'check_access_rights', [op], { raise_exception: false }))) return false
    if (ids.length) await callKw(server, MODELLO_PRESENZA, 'check_access_rule', [ids, op])
    return true
  } catch (e) {
    if (diRete(e)) throw e
    return false
  }
}

/** Le timbrature, fra queste, che l'utente puo' modificare (insieme vuoto se nessuna o se non si sa). */
export async function modificabili(server: string, ids: Id[]): Promise<Set<Id>> {
  try {
    if (!ids.length || !(await puo(server, [], 'write'))) return new Set()
    if (await puo(server, ids, 'write')) return new Set(ids)
    // Solo alcune (es. il responsabile: quelle dei suoi dipendenti).
    const si = await Promise.all(ids.map((id) => puo(server, [id], 'write').catch(() => false)))
    return new Set(ids.filter((_, i) => si[i]))
  } catch {
    return new Set()
  }
}

export type PermessiTimbratura = { modifica: boolean; elimina: boolean }

export async function permessiTimbratura(server: string, id: Id): Promise<PermessiTimbratura> {
  const [modifica, elimina] = await Promise.all([puo(server, [id], 'write'), puo(server, [id], 'unlink')])
  return { modifica, elimina }
}

/** Nuova entrata e uscita (null = ancora al lavoro). Odoo controlla sovrapposizioni e ordine. */
export async function salvaTimbratura(server: string, id: Id, entrata: Date, uscita: Date | null): Promise<void> {
  await callKw(server, MODELLO_PRESENZA, 'write', [[id], { check_in: aUtc(entrata), check_out: uscita ? aUtc(uscita) : false }])
}

export async function eliminaTimbratura(server: string, id: Id): Promise<void> {
  await callKw(server, MODELLO_PRESENZA, 'unlink', [[id]])
}
