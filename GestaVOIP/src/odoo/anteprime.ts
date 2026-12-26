/**
 * Anteprime dei link nei messaggi: le prepara Odoo (Discuss, e per WhatsApp il
 * nostro modulo), qui si leggono soltanto. Senza anteprima resta il link.
 */

import { ErroreOdoo, rpc } from './client'
import { testoDaHtml } from './testo'

type Id = number

export type Anteprima = { url: string; titolo: string; descrizione: string; sito: string; immagine: string }

type Riga = Record<string, unknown>
type Risposta = { messages?: unknown[]; data?: Record<string, Riga[] | undefined> }

// Gia' chieste: quando l'ultima volta e, se c'era, l'anteprima.
const lette = new Map<string, { quando: number; anteprima: Anteprima | null }>()

/** Di un messaggio appena arrivato l'anteprima puo' essere ancora in preparazione: si richiede per un po'. */
const FRESCO_MS = 90_000

const testo = (v: unknown) => (typeof v === 'string' ? testoDaHtml(v).replace(/\s+/g, ' ') : '')

function daRiga(r: Riga): Anteprima | null {
  const url = typeof r.source_url === 'string' ? r.source_url : ''
  const immagine = typeof r.og_image === 'string' && r.og_image.startsWith('https://') ? r.og_image : ''
  if (!/^https?:\/\//i.test(url) || (!r.og_title && !immagine)) {
    return null
  }
  return { url, titolo: testo(r.og_title), descrizione: testo(r.og_description), sito: testo(r.og_site_name) || dominio(url), immagine }
}

export function dominio(url: string): string {
  return /^https?:\/\/(?:www\.)?([^/?#:]+)/i.exec(url)?.[1] || url
}

const idDi = (v: unknown): number => (typeof v === 'number' ? v : Array.isArray(v) ? Number(v[0]) : Number((v as Riga | null)?.id) || 0)

/** Odoo 17 mette le anteprime dentro i messaggi, dalla 18 in un elenco a parte (dalla 19 con una tabella di mezzo). */
function leggi(r: Risposta): Map<Id, Anteprima> {
  const trovate = new Map<Id, Anteprima>()
  const segna = (id: Id, riga: Riga | undefined) => {
    const a = riga && daRiga(riga)
    if (id && a && !trovate.has(id)) {
      trovate.set(id, a)
    }
  }
  for (const m of r.messages || []) {
    if (m && typeof m === 'object') {
      const righe = (m as Riga).linkPreviews
      if (Array.isArray(righe)) segna(idDi((m as Riga).id), righe[0] as Riga)
    }
  }
  const righe = r.data?.['mail.link.preview'] || []
  for (const x of righe) {
    segna(idDi(x.message_id ?? x.message), x)
  }
  for (const x of r.data?.['mail.message.link.preview'] || []) {
    segna(idDi(x.message_id), righe.find((y) => y.id === idDi(x.link_preview_id)))
  }
  return trovate
}

// Odoo 20 non ha piu' l'indirizzo dei messaggi: la stessa richiesta passa da quello comune di Discuss.
const comune = new Set<string>()

async function chiedi(server: string, canale: Id, dopo: { after: Id; limit: number }): Promise<Risposta> {
  const parametri = { channel_id: canale, fetch_params: dopo }
  if (!comune.has(server)) {
    try {
      return await rpc<Risposta>(server, '/discuss/channel/messages', { ...parametri, ...dopo })
    } catch (e) {
      if (!(e instanceof ErroreOdoo) || e.tipo !== 'modulo') {
        throw e
      }
      comune.add(server)
    }
  }
  return { data: await rpc<Risposta['data']>(server, '/mail/store', { fetch_params: [['/discuss/channel/messages', parametri]] }) }
}

/** Le anteprime dei messaggi con un link. Non fallisce mai: al peggio non ce ne sono. */
export async function anteprime(server: string, canale: Id, messaggi: { id: Id; data: Date | null }[]): Promise<Map<Id, Anteprima>> {
  const chiave = (id: Id) => `${server}:${id}`
  const adesso = Date.now()
  const mancano = messaggi.filter((m) => {
    const gia = lette.get(chiave(m.id))
    return !gia || (!gia.anteprima && gia.quando - (m.data?.getTime() || 0) < FRESCO_MS)
  })
  if (mancano.length) {
    const primo = Math.min(...mancano.map((m) => m.id))
    const dopo = { after: primo - 1, limit: 100 }
    const r = await chiedi(server, canale, dopo).catch(() => null)
    if (r) {
      const trovate = leggi(r)
      for (const m of mancano) {
        lette.set(chiave(m.id), { quando: adesso, anteprima: trovate.get(m.id) || null })
      }
    }
  }
  const tutte = new Map<Id, Anteprima>()
  for (const m of messaggi) {
    const a = lette.get(chiave(m.id))?.anteprima
    if (a) tutte.set(m.id, a)
  }
  return tutte
}
