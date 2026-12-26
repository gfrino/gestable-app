/**
 * Incasso con carta di un preventivo (Stripe Terminal), con il modulo
 * tw_gestable_mobile 1.4.0 o successivo sul server.
 *
 * La chiave di Stripe resta in Odoo: l'app chiede al server il token di
 * connessione, il pagamento (PaymentIntent) dell'importo da incassare e, dopo il
 * tocco della carta, la conferma. Il server rilegge il pagamento da Stripe e solo
 * allora lo registra sull'ordine; se l'app perde la rete subito dopo il tocco lo
 * registra da solo entro 10 minuti.
 *
 * Firma del cliente: i campi standard di sale.order (signature, signed_by,
 * signed_on), gli stessi della firma sul portale di Odoo.
 */

import { callKw, ErroreOdoo, rpc } from './client'

export type PagamentoFatto = { id: number; amount: number; card: string; date: string; user: string; test: boolean }

export type StatoIncasso = {
  enabled: boolean
  test_mode: boolean
  currency: string
  amount_total: number
  amount_paid: number
  due: number
  deposit: number
  signed: boolean
  state: string
  payment_link: string
  payments: PagamentoFatto[]
}

export type Connessione = { secret: string; location: string; test_mode: boolean; can_accept_terms?: boolean; merchant?: string }
/** Prima di ogni ordine: pagamenti con carta accesi, prova o vero, chi puo' accettare i termini Apple. */
export type InfoTerminale = { enabled: boolean; test_mode: boolean; can_accept_terms: boolean; merchant: string }
export type Intento = { id: string; client_secret: string; amount: number; currency: string }
export type Conferma = { state: 'pending' | 'paid' | 'canceled' | 'error'; message: string; card: string; status: StatoIncasso }

async function chiama<T>(server: string, percorso: string, params: Record<string, unknown>): Promise<T> {
  const r = await rpc<{ status: string; message?: string } & T>(server, percorso, params)
  if (r.status !== 'success') {
    throw new ErroreOdoo('server', r.message || 'Stripe')
  }
  return r
}

/** Null se il server non ha il modulo aggiornato (o non ha le Vendite): il pulsante non compare. */
export async function statoIncasso(server: string, ordine: number): Promise<StatoIncasso | null> {
  try {
    return await chiama<StatoIncasso>(server, '/gestable/stripe/status', { order_id: ordine })
  } catch (e) {
    if (e instanceof ErroreOdoo && (e.tipo === 'modulo' || e.tipo === 'server')) {
      return null
    }
    throw e
  }
}

/** Null se il server non ha il modulo 1.4.3 o non ha le Vendite. */
export async function infoTerminale(server: string): Promise<InfoTerminale | null> {
  try {
    return await chiama<InfoTerminale>(server, '/gestable/stripe/info', {})
  } catch {
    return null
  }
}

export function connessione(server: string, ordine?: number): Promise<Connessione> {
  return chiama<Connessione>(server, '/gestable/stripe/connection', ordine ? { order_id: ordine } : {})
}

export function creaPagamento(server: string, ordine: number, importo: number): Promise<Intento> {
  return chiama<Intento>(server, '/gestable/stripe/intent', { order_id: ordine, amount: importo })
}

export function confermaPagamento(server: string, ordine: number, intento: string): Promise<Conferma> {
  return chiama<Conferma>(server, '/gestable/stripe/confirm', { order_id: ordine, intent_id: intento })
}

export async function annullaPagamento(server: string, ordine: number, intento: string): Promise<void> {
  await chiama(server, '/gestable/stripe/cancel', { order_id: ordine, intent_id: intento }).catch(() => undefined)
}

/** «2026-12-15 21:30:00» in UTC, come vuole Odoo per i campi data e ora. */
function adessoOdoo(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

/** Salva la firma (PNG in base64, senza «data:») sul preventivo. */
export async function salvaFirma(server: string, ordine: number, png: string, nome: string): Promise<void> {
  await callKw(server, 'sale.order', 'write', [[ordine], { signature: png, signed_by: nome, signed_on: adessoOdoo() }])
}
