/**
 * Fatturazione di Odoo (modulo account, modello account.move): fatture e note
 * di credito di clienti e fornitori, con righe, totali, quanto resta da pagare
 * e le azioni dei pulsanti di Odoo.
 *
 * Le azioni passano dai metodi di Odoo, cosi' numerazione, controlli, modelli
 * email e permessi restano quelli del browser:
 * - «Conferma» = `action_post`;
 * - «Invia» = `action_invoice_sent` e la procedura che Odoo restituisce:
 *   `account.move.send` nella 17, `account.move.send.wizard` dalla 18 alla 20.
 *   Si legge dal server quale procedura arriva e se l'email e' pronta; in ogni
 *   altro caso la fattura si apre in Odoo Web, dove si finisce a mano;
 * - «Registra pagamento» = `action_register_payment` e la procedura
 *   `account.payment.register` di Odoo (conto, importo, data, causale), poi
 *   `action_create_payments`. Una differenza d'importo resta aperta, come la
 *   scelta predefinita di Odoo; i casi speciali restano in Odoo Web.
 *
 * Pagamenti di una fattura: il riquadro «Pagamenti» di Odoo sotto i totali
 * (`invoice_payments_widget`), con data, conto, metodo e il pagamento da aprire.
 *
 * Allocation (modulo FP, tw_financial_planning): sulle fatture fornitore il
 * campo `set_aside_id` dice da quale Set Aside si paga, `set_aside_journal_id`
 * il conto su cui vive. Il pagamento propone quel conto.
 *
 * I campi si leggono dal server (fields_get) prima di usarli: unita' di misura
 * della riga `product_uom_id` (o `product_uom`), «inviata» `is_move_sent`,
 * condizioni di pagamento, origine e così via.
 */

import { callKw, ErroreOdoo } from './client'
import { testoDaHtml } from './testo'

type Id = number
type M2o = [number, string] | false

export const MODELLO = 'account.move'

/** Fatture e note di credito (le altre registrazioni contabili restano in Odoo Web). */
const TIPI_FATTURA = ['out_invoice', 'out_refund', 'in_invoice', 'in_refund']

type Struttura = { fattura: Set<string>; uom: 'product_uom_id' | 'product_uom' | null }

const strutture = new Map<string, Promise<Struttura>>()

function struttura(server: string): Promise<Struttura> {
  let p = strutture.get(server)
  if (!p) {
    p = Promise.all([
      callKw<Record<string, unknown>>(server, 'account.move', 'fields_get', [], { attributes: ['type'] }),
      callKw<Record<string, unknown>>(server, 'account.move.line', 'fields_get', [], { attributes: ['type'] }),
    ]).then(([fattura, riga]) => ({
      fattura: new Set(Object.keys(fattura)),
      uom: 'product_uom_id' in riga ? 'product_uom_id' : 'product_uom' in riga ? 'product_uom' : null,
    }))
    p.catch(() => strutture.delete(server))
    strutture.set(server, p)
  }
  return p
}

/** Solo i campi che questo Odoo ha. */
function presenti(s: Struttura, campi: string[]): string[] {
  return campi.filter((x) => s.fattura.has(x))
}

function oggi(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------------------------------------------------------------------------
// Elenco
// ---------------------------------------------------------------------------

export type Filtro = 'incassare' | 'scadute' | 'bozze' | 'fornitori' | 'tutte'

export const FILTRI: Filtro[] = ['incassare', 'scadute', 'bozze', 'fornitori', 'tutte']

/** 'entry' = registrazione contabile che non e' una fattura (da una notifica): la scheda la apre in Odoo Web. */
export type Tipo = 'out_invoice' | 'out_refund' | 'in_invoice' | 'in_refund' | 'entry'

/**
 * Lo stato come lo legge chi usa l'app: dalla fase (bozza, registrata,
 * annullata) e dal pagamento (payment_state di Odoo).
 */
export type StatoFattura = 'bozza' | 'daPagare' | 'parziale' | 'inPagamento' | 'pagata' | 'stornata' | 'bloccata' | 'annullata'

export type Fattura = {
  id: Id
  /** Numero (INV/2026/00042); vuoto per una bozza mai confermata. */
  nome: string
  tipo: Tipo
  cliente: string
  clienteId: Id | null
  totale: number
  /** Quanto resta da pagare (amount_residual). */
  residuo: number
  valuta: string
  /** Data della fattura, AAAA-MM-GG. */
  data: string
  /** Scadenza, AAAA-MM-GG. */
  scadenza: string
  stato: StatoFattura
  /** Registrata, non pagata del tutto e con la scadenza passata. */
  scaduta: boolean
  riferimento: string
}

type Riga = {
  id: Id
  name: string | false
  move_type: string
  partner_id: M2o
  amount_total: number
  amount_residual: number
  currency_id: M2o
  invoice_date: string | false
  invoice_date_due: string | false
  state: string
  payment_state: string | false
  ref?: string | false
}

/** Campi del modulo FP sulla fattura (Allocation), letti solo dove esistono. */
const CAMPI_FP = ['set_aside_id', 'set_aside_available_amount', 'set_aside_journal_id']

const CAMPI_ELENCO = ['name', 'move_type', 'partner_id', 'amount_total', 'amount_residual', 'currency_id', 'invoice_date', 'invoice_date_due', 'state', 'payment_state', 'ref']

function stato(state: string, pagamento: string | false): StatoFattura {
  if (state === 'draft') return 'bozza'
  if (state === 'cancel') return 'annullata'
  switch (pagamento) {
    case 'paid':
    // «Invoicing App Legacy»: fatture di prima della contabilita', considerate chiuse.
    case 'invoicing_legacy':
      return 'pagata'
    case 'partial':
      return 'parziale'
    case 'in_payment':
      return 'inPagamento'
    case 'reversed':
      return 'stornata'
    case 'blocked':
      return 'bloccata'
    default:
      return 'daPagare'
  }
}

function daRiga(r: Riga): Fattura {
  const st = stato(r.state, r.payment_state)
  const scadenza = r.invoice_date_due || ''
  const tipo = (TIPI_FATTURA.find((x) => x === r.move_type) || 'entry') as Tipo
  return {
    id: r.id,
    nome: r.name && r.name !== '/' ? r.name : '',
    tipo,
    cliente: r.partner_id ? r.partner_id[1] : '',
    clienteId: r.partner_id ? r.partner_id[0] : null,
    totale: r.amount_total || 0,
    residuo: r.amount_residual || 0,
    valuta: r.currency_id ? r.currency_id[1] : '',
    data: r.invoice_date || '',
    scadenza,
    stato: st,
    scaduta: (st === 'daPagare' || st === 'parziale') && !!scadenza && scadenza < oggi(),
    riferimento: r.ref || '',
  }
}

const DA_PAGARE = ['payment_state', 'in', ['not_paid', 'partial']]

function dominio(filtro: Filtro, testo: string): unknown[] {
  // Come Odoo: contano solo le fatture con data fino a oggi. Quelle registrate in
  // anticipo con una data futura (es. abbonamenti dell'anno prossimo) restano in «Tutte».
  const finoAOggi = ['invoice_date', '<=', oggi()]
  const d: unknown[] =
    filtro === 'incassare'
      ? [['move_type', '=', 'out_invoice'], ['state', '=', 'posted'], DA_PAGARE, finoAOggi]
      : filtro === 'scadute'
        ? [['move_type', '=', 'out_invoice'], ['state', '=', 'posted'], DA_PAGARE, finoAOggi, ['invoice_date_due', '<', oggi()]]
        : filtro === 'bozze'
          ? [['move_type', 'in', TIPI_FATTURA], ['state', '=', 'draft']]
          : filtro === 'fornitori'
            ? [['move_type', '=', 'in_invoice'], ['state', '=', 'posted'], DA_PAGARE, finoAOggi]
            : [['move_type', 'in', TIPI_FATTURA]]
  const q = testo.trim()
  if (q) {
    d.push('|', '|', ['name', 'ilike', q], ['partner_id', 'ilike', q], ['ref', 'ilike', q])
  }
  return d
}

function ordine(filtro: Filtro): string {
  // Da incassare e da pagare: prima quelle che scadono prima.
  return filtro === 'incassare' || filtro === 'scadute' || filtro === 'fornitori'
    ? 'invoice_date_due asc, id asc'
    : 'invoice_date desc, id desc'
}

export async function fatture(server: string, filtro: Filtro, testo = ''): Promise<Fattura[]> {
  const s = await struttura(server)
  const righe = await callKw<Riga[]>(server, 'account.move', 'search_read', [], {
    domain: dominio(filtro, testo),
    fields: presenti(s, CAMPI_ELENCO),
    order: ordine(filtro),
    limit: 200,
  })
  return righe.map(daRiga)
}

/** Fatture e note di credito di un cliente (e dei suoi contatti), dalla sua scheda: le piu' recenti prima. */
export async function fattureCliente(server: string, cliente: Id): Promise<Fattura[]> {
  const s = await struttura(server)
  const righe = await callKw<Riga[]>(server, 'account.move', 'search_read', [], {
    domain: [['move_type', 'in', ['out_invoice', 'out_refund']], ['partner_id', 'child_of', cliente]],
    fields: presenti(s, CAMPI_ELENCO),
    order: ordine('tutte'),
    limit: 200,
  })
  return righe.map(daRiga)
}

/** Alcune fatture per id (es. quelle pagate da un pagamento), con i campi dell'elenco. */
export async function fattureDaId(server: string, ids: Id[]): Promise<Fattura[]> {
  if (!ids.length) {
    return []
  }
  const s = await struttura(server)
  const righe = await callKw<Riga[]>(server, 'account.move', 'read', [ids, presenti(s, CAMPI_ELENCO)])
  return righe.map(daRiga)
}

/** Quanti documenti per filtro (i numeri sulle schede in alto). */
export async function conteggi(server: string): Promise<Record<Filtro, number>> {
  const conta = (f: Filtro) => callKw<number>(server, 'account.move', 'search_count', [dominio(f, '')]).catch(() => 0)
  const n = await Promise.all(FILTRI.map(conta))
  return Object.fromEntries(FILTRI.map((f, i) => [f, n[i]])) as Record<Filtro, number>
}

export type Riepilogo = { daIncassare: number; scaduto: number; valuta: string }

/**
 * Quanto c'e' da incassare dai clienti e quanto e' gia' scaduto, nella valuta
 * dell'azienda (amount_residual_signed). Somma fatta sul telefono invece di
 * read_group, che cambia tra la 17 e la 19. Null se le aziende hanno valute diverse.
 * Con `cliente` conta solo le sue fatture (e dei suoi contatti).
 */
export async function riepilogo(server: string, cliente?: Id): Promise<Riepilogo | null> {
  const s = await struttura(server)
  if (!s.fattura.has('amount_residual_signed') || !s.fattura.has('company_currency_id')) {
    return null
  }
  const righe = await callKw<{ amount_residual_signed: number; invoice_date_due: string | false; company_currency_id: M2o }[]>(
    server,
    'account.move',
    'search_read',
    [],
    { domain: [...dominio('incassare', ''), ...(cliente ? [['partner_id', 'child_of', cliente]] : [])], fields: ['amount_residual_signed', 'invoice_date_due', 'company_currency_id'], limit: 5000 },
  )
  const valute = new Set(righe.map((r) => (r.company_currency_id ? r.company_currency_id[1] : '')))
  if (valute.size > 1) {
    return null
  }
  const g = oggi()
  let daIncassare = 0
  let scaduto = 0
  for (const r of righe) {
    daIncassare += r.amount_residual_signed || 0
    if (r.invoice_date_due && r.invoice_date_due < g) {
      scaduto += r.amount_residual_signed || 0
    }
  }
  return { daIncassare, scaduto, valuta: [...valute][0] || '' }
}

// ---------------------------------------------------------------------------
// Un documento
// ---------------------------------------------------------------------------

export type RigaFattura = {
  id: Id
  /** Sezione o nota (righe senza prodotto) oppure riga di prodotto. */
  tipo: 'prodotto' | 'sezione' | 'nota'
  descrizione: string
  prodottoId: Id | null
  prodotto: string
  quantita: number
  unita: string
  prezzo: number
  sconto: number
  subtotale: number
}

export type Dettaglio = Fattura & {
  clienteAzienda: boolean
  email: string
  telefono: string
  imponibile: number
  imposte: number
  pagamento: string
  origine: string
  venditore: [Id, string] | null
  note: string
  /** Gia' inviata al cliente (is_move_sent), dove Odoo lo segna. */
  inviata: boolean
  segue: boolean
  /** PDF del fornitore allegato alla fattura (message_main_attachment_id), se c'e'. */
  allegatoPdf: Id | null
  /** Questo Odoo ha l'Allocation del modulo FP e il documento e' di un fornitore. */
  conAllocazione: boolean
  allocazione: [Id, string] | null
  /** Saldo del Set Aside scelto (set_aside_available_amount), in valuta dell'azienda. */
  saldoAllocazione: number
  /** Conto su cui vive l'Allocation: da qui si paga (set_aside_journal_id). */
  contoAllocazione: [Id, string] | null
  /** I pagamenti gia' abbinati, come il riquadro sotto i totali in Odoo. */
  pagamenti: PagamentoFattura[]
  righe: RigaFattura[]
}

export type PagamentoFattura = {
  chiave: string
  /** AAAA-MM-GG */
  data: string
  importo: number
  /** L'importo e' nella valuta della fattura (altrimenti si mostra `testoAzienda`). */
  stessaValuta: boolean
  /** L'importo nella valuta dell'azienda, gia' scritto da Odoo (CHF 82.32). */
  testoAzienda: string
  conto: string
  metodo: string
  riferimento: string
  /** Il pagamento (account.payment) da aprire; null per estratti conto e differenze di cambio. */
  pagamentoId: Id | null
  /** La registrazione contabile del pagamento. */
  movimentoId: Id | null
  /** Differenza di cambio, non un pagamento vero. */
  cambio: boolean
}

type VoceWidget = {
  date?: string | false
  amount?: number
  currency_id?: number | false
  journal_name?: string | false
  payment_method_name?: string | false
  ref?: string | false
  account_payment_id?: number | false
  move_id?: number | false
  partial_id?: number | false
  is_exchange?: boolean
  amount_company_currency?: string | false
}

function pagamentiDaWidget(w: unknown, valutaId: Id | null): PagamentoFattura[] {
  let dati = w
  if (typeof dati === 'string') {
    try {
      dati = JSON.parse(dati)
    } catch {
      return []
    }
  }
  const voci = dati && typeof dati === 'object' && Array.isArray((dati as { content?: unknown }).content) ? (dati as { content: VoceWidget[] }).content : []
  return voci.map((v, i) => ({
    chiave: String(v.partial_id || `${v.move_id || 0}-${i}`),
    data: v.date || '',
    importo: v.amount || 0,
    stessaValuta: !v.currency_id || !valutaId || v.currency_id === valutaId,
    testoAzienda: v.amount_company_currency || '',
    conto: v.journal_name || '',
    metodo: v.payment_method_name || '',
    riferimento: v.ref || '',
    pagamentoId: v.account_payment_id || null,
    movimentoId: v.move_id || null,
    cambio: !!v.is_exchange,
  }))
}

export async function dettaglio(server: string, id: Id): Promise<Dettaglio | null> {
  const s = await struttura(server)
  const extra = presenti(s, ['amount_untaxed', 'amount_tax', 'invoice_payment_term_id', 'invoice_origin', 'invoice_user_id', 'narration', 'is_move_sent', 'message_is_follower', 'message_main_attachment_id', 'invoice_line_ids', 'invoice_payments_widget', ...CAMPI_FP])
  const [r] = await callKw<(Riga & Record<string, unknown>)[]>(server, 'account.move', 'read', [[id], [...presenti(s, CAMPI_ELENCO), ...extra]])
  if (!r) {
    return null
  }
  const campiRiga = ['display_type', 'name', 'product_id', 'quantity', 'price_unit', 'discount', 'price_subtotal', 'sequence']
  if (s.uom) campiRiga.push(s.uom)
  const idRighe = (r.invoice_line_ids as Id[] | undefined) || []
  const [righe, partner] = await Promise.all([
    idRighe.length ? callKw<Record<string, unknown>[]>(server, 'account.move.line', 'read', [idRighe, campiRiga]) : Promise.resolve([] as Record<string, unknown>[]),
    r.partner_id
      ? callKw<Record<string, unknown>[]>(server, 'res.partner', 'read', [[r.partner_id[0]], ['is_company', 'email', 'phone', ...(await campiMobile(server))]]).catch(() => [])
      : Promise.resolve([] as Record<string, unknown>[]),
  ])
  const p = partner[0] || {}
  const pagamento = r.invoice_payment_term_id as M2o | undefined
  const venditore = r.invoice_user_id as M2o | undefined
  const allegato = r.message_main_attachment_id as M2o | undefined
  const fornitore = r.move_type === 'in_invoice' || r.move_type === 'in_refund'
  const allocazione = r.set_aside_id as M2o | undefined
  const contoAllocazione = r.set_aside_journal_id as M2o | undefined
  return {
    ...daRiga(r),
    clienteAzienda: !!p.is_company,
    email: (p.email as string) || '',
    telefono: (p.phone as string) || (p.mobile as string) || '',
    imponibile: (r.amount_untaxed as number) || 0,
    imposte: (r.amount_tax as number) || 0,
    pagamento: pagamento ? pagamento[1] : '',
    origine: (r.invoice_origin as string) || '',
    venditore: venditore || null,
    note: testoDaHtml(r.narration as string),
    inviata: !!r.is_move_sent,
    segue: !!r.message_is_follower,
    allegatoPdf: allegato && /\.pdf$/i.test(allegato[1] || '') ? allegato[0] : null,
    conAllocazione: fornitore && s.fattura.has('set_aside_id'),
    allocazione: allocazione || null,
    saldoAllocazione: (r.set_aside_available_amount as number) || 0,
    contoAllocazione: contoAllocazione || null,
    pagamenti: pagamentiDaWidget(r.invoice_payments_widget, r.currency_id ? r.currency_id[0] : null),
    righe: righe
      .sort((a, b) => ((a.sequence as number) || 0) - ((b.sequence as number) || 0) || (a.id as number) - (b.id as number))
      .map((x) => {
        const prodotto = x.product_id as M2o
        const unita = (s.uom ? x[s.uom] : false) as M2o
        const tipo = x.display_type === 'line_section' || x.display_type === 'line_subsection' ? 'sezione' : x.display_type === 'line_note' ? 'nota' : 'prodotto'
        return {
          id: x.id as Id,
          tipo,
          descrizione: (x.name as string) || '',
          prodottoId: prodotto ? prodotto[0] : null,
          prodotto: prodotto ? prodotto[1] : '',
          quantita: (x.quantity as number) || 0,
          unita: unita ? unita[1] : '',
          prezzo: (x.price_unit as number) || 0,
          sconto: (x.discount as number) || 0,
          subtotale: (x.price_subtotal as number) || 0,
        }
      }),
  }
}

/** `mobile` sul contatto c'e' fino alla 18. */
const mobili = new Map<string, Promise<string[]>>()
function campiMobile(server: string): Promise<string[]> {
  let p = mobili.get(server)
  if (!p) {
    p = callKw<Record<string, unknown>>(server, 'res.partner', 'fields_get', [['mobile']], { attributes: ['type'] })
      .then((f) => ('mobile' in f ? ['mobile'] : []))
      .catch(() => [])
    mobili.set(server, p)
  }
  return p
}

// ---------------------------------------------------------------------------
// Azioni (i pulsanti di Odoo)
// ---------------------------------------------------------------------------

type Azione = { type?: string; res_model?: string; context?: Record<string, unknown> } | false | null

/**
 * Conferma la bozza (numero, scritture contabili). Torna 'web' se Odoo chiede
 * altro con una sua finestra (es. date bloccate): si continua in Odoo Web.
 */
export async function conferma(server: string, id: Id): Promise<'fatto' | 'web'> {
  const r = await callKw<Azione>(server, 'account.move', 'action_post', [[id]])
  return r && typeof r === 'object' && r.type === 'ir.actions.act_window' ? 'web' : 'fatto'
}

/** Le procedure d'invio che l'app sa usare: 17 e dalla 18 alla 20. */
const PROCEDURE_INVIO = ['account.move.send', 'account.move.send.wizard']

/** Errori per cui neanche Odoo Web andrebbe: si mostrano invece di aprire il browser. */
function bloccante(e: unknown): boolean {
  return e instanceof ErroreOdoo && (e.tipo === 'rete' || e.tipo === 'sessione' || e.tipo === 'occupato')
}

/**
 * Invia la fattura al cliente con il modello email di Odoo (PDF allegato),
 * come «Invia» seguito da «Invia» nella finestra di Odoo.
 * Torna 'web' quando la procedura non e' quella attesa o l'email non e' pronta
 * (cliente senza email, invio con altri canali come Peppol): si apre la fattura
 * in Odoo Web invece di indovinare.
 */
export async function inviaFattura(server: string, id: Id): Promise<'inviata' | 'web'> {
  let azione: Azione = null
  for (const metodo of ['action_invoice_sent', 'action_send_and_print']) {
    try {
      azione = await callKw<Azione>(server, 'account.move', metodo, [[id]])
      break
    } catch (e) {
      if (bloccante(e)) throw e
    }
  }
  const modello = azione && typeof azione === 'object' ? azione.res_model || '' : ''
  if (!azione || !PROCEDURE_INVIO.includes(modello)) {
    return 'web'
  }
  const context = { ...(azione.context || {}), active_model: 'account.move', active_ids: [id], active_id: id }
  // Gli errori di Odoo da qui in poi (es. modello email mancante) si mostrano all'utente.
  const campi = await callKw<Record<string, unknown>>(server, modello, 'fields_get', [], { attributes: ['type'] })
  const daLeggere = ['checkbox_send_mail', 'sending_methods'].filter((x) => x in campi)
  if (!daLeggere.length) {
    return 'web'
  }
  const mago = await callKw<Id>(server, modello, 'create', [{}], { context })
  const [w] = await callKw<Record<string, unknown>[]>(server, modello, 'read', [[mago], daLeggere], { context })
  // 17: casella «Email»; 18-20: i canali scelti per il cliente.
  if ('checkbox_send_mail' in campi && !w?.checkbox_send_mail) {
    return 'web'
  }
  if ('sending_methods' in campi && !(Array.isArray(w?.sending_methods) && (w.sending_methods as unknown[]).includes('email'))) {
    return 'web'
  }
  await callKw(server, modello, 'action_send_and_print', [[mago]], { context })
  return 'inviata'
}

/** Il PDF della fattura, come «Stampa» di Odoo (con i pagamenti). */
export function urlPdf(server: string, id: Id): string {
  return `${server}/report/pdf/account.report_invoice_with_payments/${id}`
}

/**
 * Gli indirizzi da provare, in ordine, per il PDF da condividere. Per le fatture fornitore il documento
 * vero e' il PDF del fornitore allegato in Odoo; la stampa di Odoo resta come ripiego.
 */
export function urlPdfDaProvare(server: string, f: Pick<Dettaglio, 'id' | 'tipo' | 'allegatoPdf'>): string[] {
  const stampa = urlPdf(server, f.id)
  const fornitore = f.tipo === 'in_invoice' || f.tipo === 'in_refund'
  return fornitore && f.allegatoPdf ? [`${server}/web/content/${f.allegatoPdf}?download=true`, stampa] : [stampa]
}

/** Icona dell'app Fatturazione di Odoo (quella del menu, dal modulo account). */
export function iconaFatturazione(server: string): string {
  return `${server}/account/static/description/icon.png`
}


// ---------------------------------------------------------------------------
// Allocation (modulo FP)
// ---------------------------------------------------------------------------

export type Allocazione = { id: Id; nome: string; saldo: number; conto: string; icona: string | false }

/** Le Allocation che si possono scegliere su una fattura fornitore (come il menu di Odoo). */
export async function allocazioni(server: string): Promise<Allocazione[]> {
  const r = await callKw<{ id: Id; name: string; available_amount: number; bank_journal_id: M2o; icon?: string | false }[]>(
    server,
    'financial.set.aside',
    'search_read',
    [[['active', '=', true], ['consume_on_bill', '=', true]], ['name', 'available_amount', 'bank_journal_id', 'icon']],
    { order: 'sequence, name' },
  )
  return r.map((x) => ({ id: x.id, nome: x.name, saldo: x.available_amount || 0, conto: x.bank_journal_id ? x.bank_journal_id[1] : '', icona: x.icon || false }))
}

export async function cambiaAllocazione(server: string, id: Id, allocazione: Id | null): Promise<void> {
  await callKw(server, 'account.move', 'write', [[id], { set_aside_id: allocazione || false }])
}

// ---------------------------------------------------------------------------
// Registra pagamento
// ---------------------------------------------------------------------------

const PAGAMENTO = 'account.payment.register'

/** Odoo chiede altro per questo pagamento: si finisce in Odoo Web. */
export class PagamentoInWeb extends Error {}

export type Conto = { id: Id; nome: string }

export type ProposteDiPagamento = {
  conti: Conto[]
  conto: Id | null
  importo: number
  data: string
  causale: string
  valuta: string
}

/** Il contesto che Odoo da' alla sua finestra «Registra pagamento». */
async function contestoPagamento(server: string, id: Id): Promise<Record<string, unknown>> {
  const azione = await callKw<Azione>(server, 'account.move', 'action_register_payment', [[id]])
  if (!azione || typeof azione !== 'object' || azione.res_model !== PAGAMENTO) {
    throw new PagamentoInWeb()
  }
  // Il contesto di Odoo cosi' com'e': la 17 passa le righe da pagare (account.move.line), non la fattura.
  const c = azione.context || {}
  return c.active_model && c.active_ids ? c : { ...c, active_model: 'account.move', active_ids: [id], active_id: id }
}

/**
 * Apre la procedura di Odoo per leggerne le proposte (conti ammessi, importo,
 * data, causale). Se la fattura ha un'Allocation, il conto proposto e' quello
 * dell'Allocation, quando Odoo lo ammette.
 */
export async function proposteDiPagamento(server: string, id: Id, contoAllocazione: Id | null): Promise<ProposteDiPagamento> {
  const context = await contestoPagamento(server, id)
  const campi = await callKw<Record<string, unknown>>(server, PAGAMENTO, 'fields_get', [], { attributes: ['type'] })
  const daLeggere = ['journal_id', 'available_journal_ids', 'amount', 'payment_date', 'communication', 'currency_id'].filter((x) => x in campi)
  const mago = await callKw<Id>(server, PAGAMENTO, 'create', [{}], { context })
  const [w] = await callKw<Record<string, unknown>[]>(server, PAGAMENTO, 'read', [[mago], daLeggere], { context })
  // Senza l'elenco dei conti ammessi (versioni diverse di Odoo): i conti banca e cassa dell'azienda.
  const ammessi =
    (w.available_journal_ids as Id[] | undefined) ||
    (await callKw<Id[]>(server, 'account.journal', 'search', [[['type', 'in', ['bank', 'cash']]]], { context }))
  const conti = ammessi.length
    ? (await callKw<{ id: Id; display_name: string }[]>(server, 'account.journal', 'read', [ammessi, ['display_name']])).map((x) => ({ id: x.id, nome: x.display_name }))
    : []
  const predefinito = (w.journal_id as M2o) || false
  const conto = contoAllocazione && ammessi.includes(contoAllocazione) ? contoAllocazione : predefinito ? predefinito[0] : null
  return {
    conti,
    conto,
    importo: (w.amount as number) || 0,
    data: (w.payment_date as string) || oggi(),
    causale: (w.communication as string) || '',
    valuta: w.currency_id ? (w.currency_id as [Id, string])[1] : '',
  }
}

/**
 * Registra il pagamento con la procedura di Odoo: stessi controlli del browser
 * (anche quelli del modulo FP sul saldo dell'Allocation). Un importo minore
 * del dovuto lascia la fattura parzialmente pagata.
 */
export async function registraPagamento(
  server: string,
  id: Id,
  p: { conto: Id; importo: number; data: string; causale: string },
): Promise<void> {
  const context = await contestoPagamento(server, id)
  const mago = await callKw<Id>(
    server,
    PAGAMENTO,
    'create',
    [{ journal_id: p.conto, amount: p.importo, payment_date: p.data, communication: p.causale, payment_difference_handling: 'open' }],
    { context },
  )
  await callKw(server, PAGAMENTO, 'action_create_payments', [[mago]], { context })
}
