/**
 * Quali app di Odoo ha questo server, viste dall'utente collegato.
 *
 * L'elenco dei moduli (ir.module.module) lo legge solo l'amministratore: qui
 * si usano i menu che Odoo da' al suo client web, che ogni utente puo'
 * leggere e che portano l'identificativo di ogni app («calendar.mail_menu_calendar»).
 * Un'app che manca dai menu o non e' installata o l'utente non la puo' usare:
 * in tutti e due i casi deve intervenire l'amministratore del suo Odoo.
 */

import { spesePossibili } from '../../modules/gestable-nativo'
import { t } from '../i18n'
import { leggi, scrivi } from './archivio'
import { ErroreOdoo } from './client'

/** Gli identificativi dei menu che l'app sa usare. */
export const APP = {
  calendario: 'calendar.mail_menu_calendar',
  contatti: 'contacts.menu_contacts',
  messaggi: 'mail.menu_root_discuss',
  spese: 'hr_expense.menu_hr_expense_root',
  /** Helpdesk OCA (helpdesk_mgmt) e Helpdesk di Odoo Enterprise. */
  helpdesk: 'helpdesk_mgmt.helpdesk_ticket_main_menu',
  helpdeskEnterprise: 'helpdesk.menu_helpdesk_root',
  /** Assenze (hr_holidays): la radice del menu, uguale dalla 17 alla 20. */
  ferie: 'hr_holidays.menu_hr_holidays_root',
  /** CRM (crm): la radice del menu, uguale dalla 17 alla 20. */
  crm: 'crm.crm_menu_root',
  /** Vendite (sale_management attiva il menu di sale): uguale dalla 17 alla 20. */
  vendite: 'sale.sale_menu_root',
  /**
   * Fatturazione (account): la radice del menu, uguale dalla 17 alla 20; con la
   * Contabilita' (account_accountant) e' la stessa voce, rinominata.
   */
  fatturazione: 'account.menu_finance',
  /** FP - Financial Planning (modulo ticinoWEB tw_financial_planning). */
  fp: 'tw_financial_planning.menu_financial_planning_root',
  /** VOIP AI (modulo ticinoWEB ai_telemarketing_twilio): centralino e assistente AI. */
  voipai: 'ai_telemarketing_twilio.ai_telemarketing_menu_root',
  /**
   * Presenze (hr_attendance): la radice del menu la vede solo chi gestisce le
   * presenze; il dipendente timbra senza menu (vedi odoo/presenze.ts).
   */
  presenze: 'hr_attendance.menu_hr_attendance_root',
  /** WhatsApp (open_whatsapp_connector): le chat si leggono e si scrivono in Messaggi. */
  whatsapp: 'open_whatsapp_connector.menu_owa_root',
  /** Passwords (odoo_password_manager di faOtools). */
  passwords: 'odoo_password_manager.menu_password_manager_main',
  /** Progetti (project): la radice del menu, uguale dalla 17 alla 20. */
  progetti: 'project.menu_main_pm',
} as const

/** C'e' l'Helpdesk (uno dei due) tra le app di questo utente? */
export function conHelpdesk(menu: Set<string> | null): boolean {
  return !!menu && (menu.has(APP.helpdesk) || menu.has(APP.helpdeskEnterprise))
}

/**
 * Le app di Odoo che l'app mostra con schermate sue: nella griglia della
 * scheda Odoo non compaiono (si trovano lo stesso cercandole per nome).
 */
export const APP_NATIVE: readonly string[] = [
  APP.calendario,
  APP.contatti,
  APP.messaggi,
  APP.helpdesk,
  APP.helpdeskEnterprise,
  APP.ferie,
  APP.crm,
  APP.vendite,
  APP.fatturazione,
  APP.fp,
  APP.presenze,
  APP.voipai,
  APP.whatsapp,
  APP.passwords,
  APP.progetti,
  // Le Spese sono native solo dove c'e' lo scanner (iPhone 1.2+, Android 2.2.0+).
  ...(spesePossibili ? [APP.spese] : []),
]

const DURATA_MS = 10 * 60_000
const TIMEOUT_MS = 15_000

type Voce = { at: number; menu: Promise<Set<string> | null> }
const memoria = new Map<string, Voce>()

async function scarica(percorso: string): Promise<Response> {
  const controllo = new AbortController()
  const timer = setTimeout(() => controllo.abort(), TIMEOUT_MS)
  try {
    return await fetch(percorso, { credentials: 'include', headers: { Accept: 'application/json' }, signal: controllo.signal })
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Gli xmlid dei menu visibili all'utente, o null se non si sa (rete, Odoo
 * troppo vecchio): in quel caso l'app prova lo stesso invece di bloccare.
 * Lancia ErroreOdoo('sessione') se il server non riconosce l'accesso.
 */
async function leggiMenu(server: string): Promise<Set<string> | null> {
  // Odoo 18 e successivi: /web/webclient/load_menus; Odoo 17: con un valore in fondo.
  let r = await scarica(`${server}/web/webclient/load_menus`)
  if (r.status === 404) {
    r = await scarica(`${server}/web/webclient/load_menus/${Date.now()}`)
  }
  // Senza accesso Odoo rimanda alla pagina di login (HTML, non JSON).
  if (r.url.includes('/web/login') || (r.headers.get('content-type') || '').includes('text/html')) {
    throw new ErroreOdoo('sessione', t('accesso.sessioneScaduta'))
  }
  if (!r.ok) {
    return null
  }
  const menu = (await r.json()) as Record<string, { xmlid?: string }>
  const xmlid = new Set<string>()
  for (const m of Object.values(menu)) {
    if (m?.xmlid) {
      xmlid.add(m.xmlid)
    }
  }
  return xmlid.size ? xmlid : null
}

/**
 * Le app native trovate l'ultima volta su questo server per questo utente,
 * salvate sul telefono: all'avvio Calendario e Contatti si aprono subito, e
 * intanto si ricontrolla con Odoo (il menu completo pesa centinaia di KB).
 */
export function menuSalvato(server: string, uid: number): Set<string> | null {
  const lista = leggi<string[]>(server, uid, 'app-native')
  return lista ? new Set(lista) : null
}

export function menuOdoo(server: string, forza = false, uid?: number): Promise<Set<string> | null> {
  const v = memoria.get(server)
  if (v && !forza && Date.now() - v.at < DURATA_MS) {
    return v.menu
  }
  const letto = leggiMenu(server)
  if (uid) {
    void letto.then((m) => m && scrivi(server, uid, 'app-native', APP_NATIVE.filter((x) => m.has(x)))).catch(() => {})
  }
  const menu = letto.catch((e: unknown) => {
    memoria.delete(server)
    if (e instanceof ErroreOdoo) {
      throw e
    }
    return null
  })
  memoria.set(server, { at: Date.now(), menu })
  return menu
}

/** Dimentica quanto letto (all'uscita o cambiando server). */
export function dimenticaMenu(): void {
  memoria.clear()
}
