/**
 * FP - Financial Planning (modulo ticinoWEB tw_financial_planning).
 *
 * Il cruscotto e' quello di Odoo: `financial.planning.dashboard.get_dashboard_data`
 * da' saldi dei conti, allocation (Set Aside), impegni e ultimi FP in una
 * chiamata sola, gli stessi numeri del browser.
 *
 * Le azioni sono i pulsanti di Odoo («Calcola» `action_calculate`, «Conferma»
 * `action_confirm`, importo di una riga, «Fatto» delle voci private): il
 * modulo non scrive mai la contabilita'. Scrivere serve il gruppo Manager di
 * FP; chi e' solo User vede tutto in lettura.
 */

import { callKw } from './client'

type Id = number
type M2o = [number, string] | false

export const MODELLO_FP = 'financial.planning'
export const MODELLO_ALLOCAZIONE = 'financial.set.aside'

/** Icona dell'app FP (quella del menu di Odoo). */
export function iconaFp(server: string): string {
  return `${server}/tw_financial_planning/static/description/icon_fp.png`
}

/** Le icone Font Awesome di Odoo tradotte in Ionicons (le altre: portafoglio). */
const ICONE: Record<string, string> = {
  'fa-id-card-o': 'id-card-outline',
  'fa-folder-o': 'folder-outline',
  'fa-laptop': 'laptop-outline',
  'fa-server': 'server-outline',
  'fa-shield': 'shield-checkmark-outline',
  'fa-users': 'people-outline',
  'fa-line-chart': 'trending-up-outline',
  'fa-bullhorn': 'megaphone-outline',
  'fa-building-o': 'business-outline',
  'fa-building': 'business-outline',
  'fa-cogs': 'cog-outline',
  'fa-university': 'library-outline',
  'fa-percent': 'pricetag-outline',
  'fa-car': 'car-outline',
  'fa-money': 'cash-outline',
  'fa-credit-card': 'card-outline',
  'fa-home': 'home-outline',
  'fa-heart': 'heart-outline',
  'fa-plane': 'airplane-outline',
  'fa-gift': 'gift-outline',
  'fa-briefcase': 'briefcase-outline',
  'fa-bank': 'library-outline',
  'fa-shopping-cart': 'cart-outline',
  'fa-phone': 'call-outline',
}

export function iconaAllocazione(fa: string | false | undefined): string {
  return (fa && ICONE[fa]) || 'wallet-outline'
}

// ---------------------------------------------------------------------------
// Cruscotto
// ---------------------------------------------------------------------------

export type AllocazioneCruscotto = {
  id: Id
  name: string
  code: string | false
  icon: string | false
  allocated: number
  paid: number
  available: number
  committed: number
  next_due: string | false
  bank: string | false
  bank_id: Id | false
  private: boolean
}

export type ContoCruscotto = {
  id: Id
  name: string
  private: boolean
  account_number: string | false
  reading_date: string | false
  reading_difference: number
  balance: number
  set_aside_total: number
  set_aside_count: number
  unassigned: number
  overdraft: number
  overdraft_review: string | false
  overdraft_expired: boolean
  lines: AllocazioneCruscotto[]
}

export type ImpegnoCruscotto = {
  id: Id
  name: string
  partner: string | false
  date_due: string | false
  amount: number
  set_aside: string | false
  icon: string | false
  has_set_aside: boolean
}

export type FpCruscotto = { id: Id; name: string; state: StatoFp; income: number; allocated: number; unallocated: number }

export type Cruscotto = {
  valuta: string
  azienda: string
  kpi: { cash: number; set_aside: number; unassigned: number; overdraft: number; committed: number }
  conti: ContoCruscotto[]
  senzaConto: string[]
  impegni: ImpegnoCruscotto[]
  ultimi: FpCruscotto[]
}

type DatiOdoo = {
  currency_id: Id | false
  company_name: string
  kpi: Cruscotto['kpi']
  banks: ContoCruscotto[]
  unbanked: string[]
  commitments: ImpegnoCruscotto[]
  plannings: FpCruscotto[]
}

const valute = new Map<string, string>()

async function nomeValuta(server: string, id: Id | false): Promise<string> {
  if (!id) return ''
  const chiave = `${server}|${id}`
  const nota = valute.get(chiave)
  if (nota) return nota
  const [v] = await callKw<{ name: string }[]>(server, 'res.currency', 'read', [[id], ['name']]).catch(() => [])
  const nome = v?.name || ''
  if (nome) valute.set(chiave, nome)
  return nome
}

export async function cruscotto(server: string): Promise<Cruscotto> {
  const d = await callKw<DatiOdoo>(server, 'financial.planning.dashboard', 'get_dashboard_data', [])
  return {
    valuta: await nomeValuta(server, d.currency_id),
    azienda: d.company_name || '',
    kpi: d.kpi,
    conti: d.banks || [],
    senzaConto: d.unbanked || [],
    impegni: d.commitments || [],
    ultimi: d.plannings || [],
  }
}

// ---------------------------------------------------------------------------
// Financial Planning (periodi)
// ---------------------------------------------------------------------------

export type StatoFp = 'draft' | 'calculated' | 'confirmed' | 'cancelled'

export type Fp = {
  id: Id
  nome: string
  stato: StatoFp
  dal: string
  al: string
  entrate: number
  allocato: number
  daAllocare: number
}

const campiFp = new Map<string, Promise<Set<string>>>()

/** I campi di financial.planning su questo server (il modulo cambia tra le versioni). */
function strutturaFp(server: string): Promise<Set<string>> {
  let p = campiFp.get(server)
  if (!p) {
    p = callKw<Record<string, unknown>>(server, MODELLO_FP, 'fields_get', [], { attributes: ['type'] }).then((f) => new Set(Object.keys(f)))
    p.catch(() => campiFp.delete(server))
    campiFp.set(server, p)
  }
  return p
}

type RigaFp = {
  id: Id
  name: string
  state: StatoFp
  date_from: string | false
  date_to: string | false
  total_income?: number
  allocated_total?: number
  unallocated_amount?: number
} & Record<string, unknown>

/** Le date di FP sono Datetime in UTC («2026-11-28 09:28:00»): solo il giorno, nell'ora del telefono. */
function giornoDa(utc: string | false): string {
  if (!utc) return ''
  const d = new Date(utc.replace(' ', 'T') + 'Z')
  return Number.isNaN(d.getTime()) ? utc.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function daRiga(r: RigaFp): Fp {
  return {
    id: r.id,
    nome: r.name || '',
    stato: r.state,
    dal: giornoDa(r.date_from),
    al: giornoDa(r.date_to),
    entrate: r.total_income || 0,
    allocato: r.allocated_total || 0,
    daAllocare: r.unallocated_amount || 0,
  }
}

const CAMPI_ELENCO = ['name', 'state', 'date_from', 'date_to', 'total_income', 'allocated_total', 'unallocated_amount']

export async function pianificazioni(server: string): Promise<Fp[]> {
  const s = await strutturaFp(server)
  const r = await callKw<RigaFp[]>(server, MODELLO_FP, 'search_read', [[], CAMPI_ELENCO.filter((x) => s.has(x))], { order: 'date_from desc, id desc', limit: 60 })
  return r.map(daRiga)
}

export type RigaAllocazione = {
  id: Id
  allocazione: [Id, string] | null
  regola: string
  conto: string
  importo: number
  proposto: number
  saldo: number
  modificata: boolean
  residuo: boolean
  nota: string
}

export type VocePrivata = { id: Id; nome: string; importo: number; fatto: boolean }

export type DettaglioFp = Fp & {
  valuta: string
  entrateIncassi: number
  entrateExtra: number
  provenienzaExtra: string
  sovrallocato: number
  contoPrincipale: string
  principaleOra: number
  principaleDopo: number
  righe: RigaAllocazione[]
  private: VocePrivata[]
  privatoAllocato: number
  privatoRestante: number
}

const CAMPI_DETTAGLIO = [
  ...CAMPI_ELENCO,
  'income_amount',
  'extra_income',
  'extra_income_note',
  'over_allocated_amount',
  'main_journal_id',
  'main_current_amount',
  'main_after_amount',
  'line_ids',
  'private_item_ids',
  'private_allocated',
  'private_remaining',
  'currency_id',
]

export async function dettaglioFp(server: string, id: Id): Promise<DettaglioFp | null> {
  const s = await strutturaFp(server)
  const [r] = await callKw<RigaFp[]>(server, MODELLO_FP, 'read', [[id], CAMPI_DETTAGLIO.filter((x) => s.has(x))])
  if (!r) return null
  const idRighe = (r.line_ids as Id[] | undefined) || []
  const idPrivate = (r.private_item_ids as Id[] | undefined) || []
  const [righe, private_] = await Promise.all([
    idRighe.length
      ? callKw<Record<string, unknown>[]>(server, 'financial.planning.line', 'read', [
          idRighe,
          ['sequence', 'rule_id', 'set_aside_id', 'set_aside_journal_id', 'amount', 'amount_computed', 'set_aside_balance', 'is_manual', 'amount_select', 'calc_note'],
        ])
      : Promise.resolve([] as Record<string, unknown>[]),
    idPrivate.length
      ? callKw<Record<string, unknown>[]>(server, 'financial.planning.private.item', 'read', [idPrivate, ['sequence', 'name', 'amount', 'done']])
      : Promise.resolve([] as Record<string, unknown>[]),
  ])
  const ordine = (a: Record<string, unknown>, b: Record<string, unknown>) => ((a.sequence as number) || 0) - ((b.sequence as number) || 0) || (a.id as number) - (b.id as number)
  const nome = (x: unknown) => (x ? (x as [Id, string])[1] : '')
  return {
    ...daRiga(r),
    valuta: await nomeValuta(server, r.currency_id ? (r.currency_id as [Id, string])[0] : false),
    entrateIncassi: (r.income_amount as number) || 0,
    entrateExtra: (r.extra_income as number) || 0,
    provenienzaExtra: (r.extra_income_note as string) || '',
    sovrallocato: (r.over_allocated_amount as number) || 0,
    contoPrincipale: nome(r.main_journal_id),
    principaleOra: (r.main_current_amount as number) || 0,
    principaleDopo: (r.main_after_amount as number) || 0,
    privatoAllocato: (r.private_allocated as number) || 0,
    privatoRestante: (r.private_remaining as number) || 0,
    righe: righe.sort(ordine).map((x) => ({
      id: x.id as Id,
      allocazione: (x.set_aside_id as M2o) || null,
      regola: nome(x.rule_id),
      conto: nome(x.set_aside_journal_id),
      importo: (x.amount as number) || 0,
      proposto: (x.amount_computed as number) || 0,
      saldo: (x.set_aside_balance as number) || 0,
      modificata: !!x.is_manual,
      residuo: x.amount_select === 'residual',
      nota: (x.calc_note as string) || '',
    })),
    private: private_.sort(ordine).map((x) => ({ id: x.id as Id, nome: (x.name as string) || '', importo: (x.amount as number) || 0, fatto: !!x.done })),
  }
}

/** L'utente puo' modificare gli FP (gruppo Manager)? Nel dubbio no: i pulsanti restano nascosti. */
export async function puoModificare(server: string): Promise<boolean> {
  try {
    return !!(await callKw<boolean>(server, MODELLO_FP, 'check_access_rights', ['write'], { raise_exception: false }))
  } catch {
    try {
      return !!(await callKw<boolean>(server, MODELLO_FP, 'has_access', ['write']))
    } catch {
      return false
    }
  }
}

/** «Calcola»: legge gli incassi e rifa' le righe (gli importi cambiati a mano restano). */
export async function calcola(server: string, id: Id): Promise<void> {
  await callKw(server, MODELLO_FP, 'action_calculate', [[id]])
}

/** «Conferma»: registra le allocation del periodo (solo i movimenti di FP, mai la contabilita'). */
export async function confermaFp(server: string, id: Id): Promise<void> {
  await callKw(server, MODELLO_FP, 'action_confirm', [[id]])
}

export async function cambiaImporto(server: string, riga: Id, importo: number): Promise<void> {
  await callKw(server, 'financial.planning.line', 'write', [[riga], { amount: importo }])
}

export async function segnaFatto(server: string, voce: Id, fatto: boolean): Promise<void> {
  await callKw(server, 'financial.planning.private.item', 'write', [[voce], { done: fatto }])
}

// ---------------------------------------------------------------------------
// Allocation (Set Aside)
// ---------------------------------------------------------------------------

export type Movimento = {
  id: Id
  data: string
  descrizione: string
  importo: number
  tipo: string
  partner: string
  fattura: Id | null
}

export type DettaglioAllocazione = {
  id: Id
  nome: string
  icona: string
  valuta: string
  saldo: number
  allocato: number
  pagato: number
  conto: string
  movimenti: Movimento[]
}

export async function dettaglioAllocazione(server: string, id: Id): Promise<DettaglioAllocazione | null> {
  const [[r], mov] = await Promise.all([
    callKw<Record<string, unknown>[]>(server, MODELLO_ALLOCAZIONE, 'read', [[id], ['name', 'icon', 'currency_id', 'available_amount', 'allocated_amount', 'paid_amount', 'bank_journal_id']]),
    callKw<Record<string, unknown>[]>(
      server,
      'financial.set.aside.move',
      'search_read',
      [
        [
          ['set_aside_id', '=', id],
          ['state', '=', 'posted'],
        ],
        ['date', 'description', 'amount', 'move_type', 'partner_id', 'vendor_bill_id'],
      ],
      { order: 'date desc, id desc', limit: 60 },
    ),
  ])
  if (!r) return null
  return {
    id,
    nome: (r.name as string) || '',
    icona: iconaAllocazione(r.icon as string),
    valuta: await nomeValuta(server, r.currency_id ? (r.currency_id as [Id, string])[0] : false),
    saldo: (r.available_amount as number) || 0,
    allocato: (r.allocated_amount as number) || 0,
    pagato: (r.paid_amount as number) || 0,
    conto: r.bank_journal_id ? (r.bank_journal_id as [Id, string])[1] : '',
    movimenti: mov.map((m) => ({
      id: m.id as Id,
      data: (m.date as string) || '',
      descrizione: (m.description as string) || '',
      importo: (m.amount as number) || 0,
      tipo: (m.move_type as string) || '',
      partner: m.partner_id ? (m.partner_id as [Id, string])[1] : '',
      fattura: m.vendor_bill_id ? (m.vendor_bill_id as [Id, string])[0] : null,
    })),
  }
}
