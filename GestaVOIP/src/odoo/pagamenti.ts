/**
 * Pagamenti di Odoo (modello account.payment): incassi dai clienti e
 * pagamenti ai fornitori, come il menu Fatturazione → Pagamenti di Odoo.
 *
 * Tra le versioni cambiano alcuni campi, letti dal server prima di usarli:
 * - la causale e' `ref` nella 17 e `memo` dalla 18;
 * - lo stato nella 17 e' quello della registrazione (bozza, registrato,
 *   annullato); dalla 18 il pagamento ha il suo (in corso, pagato, rifiutato…).
 * Con il modulo FP (tw_financial_planning) il pagamento dice anche da quale
 * Allocation sono usciti i soldi (`fp_set_aside_ids`).
 */

import { callKw } from './client'
import { fattureDaId, type Fattura } from './fatturazione'

type Id = number
type M2o = [number, string] | false

export const MODELLO_PAGAMENTO = 'account.payment'

export type FiltroPagamenti = 'incassi' | 'uscite' | 'tutti'

export const FILTRI_PAGAMENTI: FiltroPagamenti[] = ['incassi', 'uscite', 'tutti']

export type StatoPagamento = 'bozza' | 'registrato' | 'inCorso' | 'pagato' | 'annullato' | 'rifiutato'

export type Pagamento = {
  id: Id
  /** Numero (PBNK1/2026/00042); vuoto per una bozza. */
  nome: string
  /** AAAA-MM-GG */
  data: string
  partner: string
  partnerId: Id | null
  importo: number
  valuta: string
  /** Incasso (soldi che entrano) o pagamento (soldi che escono). */
  entrata: boolean
  conto: string
  stato: StatoPagamento
  causale: string
}

export type DettaglioPagamento = Pagamento & {
  clientePartner: boolean
  metodo: string
  riferimento: string
  interno: boolean
  fatture: Fattura[]
  /** Allocation (modulo FP) da cui sono usciti i soldi. */
  allocazioni: { id: Id; nome: string; icona: string | false }[]
}

type Riga = {
  id: Id
  name?: string | false
  date?: string | false
  partner_id?: M2o
  amount?: number
  currency_id?: M2o
  journal_id?: M2o
  payment_type?: string
  partner_type?: string
  state?: string
  memo?: string | false
  ref?: string | false
}

const strutture = new Map<string, Promise<Set<string>>>()

function struttura(server: string): Promise<Set<string>> {
  let p = strutture.get(server)
  if (!p) {
    p = callKw<Record<string, unknown>>(server, MODELLO_PAGAMENTO, 'fields_get', [], { attributes: ['type'] }).then((f) => new Set(Object.keys(f)))
    p.catch(() => strutture.delete(server))
    strutture.set(server, p)
  }
  return p
}

const CAMPI_ELENCO = ['name', 'date', 'partner_id', 'amount', 'currency_id', 'journal_id', 'payment_type', 'partner_type', 'state', 'memo', 'ref']

function stato(state: string | undefined): StatoPagamento {
  switch (state) {
    case 'draft':
      return 'bozza'
    case 'in_process':
      return 'inCorso'
    case 'paid':
      return 'pagato'
    case 'cancel':
    case 'canceled':
      return 'annullato'
    case 'rejected':
      return 'rifiutato'
    default:
      return 'registrato'
  }
}

function daRiga(r: Riga): Pagamento {
  return {
    id: r.id,
    nome: r.name && r.name !== '/' ? r.name : '',
    data: r.date || '',
    partner: r.partner_id ? r.partner_id[1] : '',
    partnerId: r.partner_id ? r.partner_id[0] : null,
    importo: r.amount || 0,
    valuta: r.currency_id ? r.currency_id[1] : '',
    entrata: r.payment_type === 'inbound',
    conto: r.journal_id ? r.journal_id[1] : '',
    stato: stato(r.state),
    causale: r.memo || r.ref || '',
  }
}

function dominio(campi: Set<string>, filtro: FiltroPagamenti, testo: string): unknown[] {
  const d: unknown[] = filtro === 'incassi' ? [['payment_type', '=', 'inbound']] : filtro === 'uscite' ? [['payment_type', '=', 'outbound']] : []
  const q = testo.trim()
  if (q) {
    const causale = campi.has('memo') ? 'memo' : 'ref'
    d.push('|', '|', ['name', 'ilike', q], ['partner_id', 'ilike', q], [causale, 'ilike', q])
  }
  return d
}

/** I pagamenti piu' recenti (l'ordine e' quello di Odoo: dal piu' nuovo). */
export async function pagamenti(server: string, filtro: FiltroPagamenti, testo = ''): Promise<Pagamento[]> {
  const campi = await struttura(server)
  const righe = await callKw<Riga[]>(server, MODELLO_PAGAMENTO, 'search_read', [], {
    domain: dominio(campi, filtro, testo),
    fields: CAMPI_ELENCO.filter((x) => campi.has(x)),
    limit: 200,
  })
  return righe.map(daRiga)
}

export async function dettaglioPagamento(server: string, id: Id): Promise<DettaglioPagamento | null> {
  const campi = await struttura(server)
  const extra = ['payment_method_line_id', 'payment_reference', 'is_internal_transfer', 'reconciled_invoice_ids', 'reconciled_bill_ids', 'fp_set_aside_ids'].filter((x) => campi.has(x))
  const [r] = await callKw<(Riga & Record<string, unknown>)[]>(server, MODELLO_PAGAMENTO, 'read', [[id], [...CAMPI_ELENCO.filter((x) => campi.has(x)), ...extra]])
  if (!r) {
    return null
  }
  const idFatture = [...((r.reconciled_invoice_ids as Id[] | undefined) || []), ...((r.reconciled_bill_ids as Id[] | undefined) || [])]
  const idAllocazioni = (r.fp_set_aside_ids as Id[] | undefined) || []
  const [fatture, allocazioni] = await Promise.all([
    fattureDaId(server, idFatture).catch(() => [] as Fattura[]),
    idAllocazioni.length
      ? callKw<{ id: Id; name: string; icon?: string | false }[]>(server, 'financial.set.aside', 'read', [idAllocazioni, ['name', 'icon']]).catch(() => [])
      : Promise.resolve([] as { id: Id; name: string; icon?: string | false }[]),
  ])
  const metodo = r.payment_method_line_id as M2o | undefined
  return {
    ...daRiga(r),
    clientePartner: r.partner_type !== 'supplier',
    metodo: metodo ? metodo[1] : '',
    riferimento: (r.payment_reference as string) || '',
    interno: !!r.is_internal_transfer,
    fatture,
    allocazioni: allocazioni.map((a) => ({ id: a.id, nome: a.name, icona: a.icon || false })),
  }
}
