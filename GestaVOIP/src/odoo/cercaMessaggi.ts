/**
 * Ricerca nella schermata Messaggi: chat per nome o numero, messaggi per
 * testo, notifiche da leggere. Cerca in Odoo, quindi anche nei messaggi vecchi
 * e nelle chat non piu' in lista, ma solo in quelle di cui si fa parte.
 * Gli stessi metodi in Odoo 17, 19 e 20, senza modulo.
 */

import { callKw } from './client'
import {
  descriviCanali,
  mioPartner,
  notificaDaRiga,
  CAMPI_NOTIFICA,
  segnapostoWhatsapp,
  TIPI_CONVERSAZIONE,
  type Conversazione,
  type Membro,
  type Notifica,
  type RigaNotifica,
} from './lavoro'
import { contieneParole, dataOdoo, paroleCercate, testoDaHtml } from './testo'

type Id = number
type M2o = [number, string] | false

export type FiltroChat = 'tutte' | 'odoo' | 'whatsapp'

export type MessaggioTrovato = {
  id: Id
  chat: Conversazione
  testo: string
  autore: string
  mio: boolean
  data: Date | null
}

/** Una parola come sta nel corpo HTML dei messaggi. */
function inHtml(parola: string): string {
  return parola.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Le chat in cui cercare: tutte quelle di cui faccio parte, anche tolte dalla lista, secondo il filtro. */
export async function canaliDoveCercare(server: string, uid: number, filtro: FiltroChat): Promise<Id[]> {
  const io = await mioPartner(server, uid)
  const righe = await callKw<{ channel_id: M2o }[]>(server, 'discuss.channel.member', 'search_read', [], {
    domain: [['partner_id', '=', io]],
    fields: ['channel_id'],
  })
  const ids = righe.map((r) => (r.channel_id ? r.channel_id[0] : 0)).filter(Boolean)
  if (filtro === 'tutte' || !ids.length) {
    return ids
  }
  return callKw<Id[]>(server, 'discuss.channel', 'search', [
    [['id', 'in', ids], ['channel_type', filtro === 'whatsapp' ? '=' : '!=', 'whatsapp']],
  ])
}

/** Le chat date, con nome e foto: quelle gia' in lista non si richiedono. */
async function descrivi(server: string, uid: number, ids: Id[], note: Conversazione[]): Promise<Map<Id, Conversazione>> {
  const r = new Map(note.filter((x) => ids.includes(x.id)).map((x) => [x.id, x]))
  const mancano = [...new Set(ids)].filter((id) => !r.has(id))
  if (mancano.length) {
    const io = await mioPartner(server, uid)
    const miei = await callKw<Membro[]>(server, 'discuss.channel.member', 'search_read', [], {
      domain: [['partner_id', '=', io], ['channel_id', 'in', mancano]],
      fields: ['channel_id', 'message_unread_counter', 'mute_until_dt', 'custom_notifications'],
    })
    for (const x of await descriviCanali(server, io, miei)) {
      r.set(x.id, x)
    }
  }
  return r
}

/** Le chat con quel nome (della persona, del gruppo o del canale) o quel numero WhatsApp. */
export async function cercaChat(server: string, uid: number, testo: string, canali: Id[], note: Conversazione[]): Promise<Conversazione[]> {
  const parole = paroleCercate(testo)
  if (!canali.length || !parole.length) {
    return []
  }
  const io = await mioPartner(server, uid)
  const cerca = (dominio: unknown[]) =>
    callKw<Id[]>(server, 'discuss.channel', 'search', [[['id', 'in', canali], ...dominio]], { limit: 40, order: 'id desc' })
  // «+41 79 123 45 67», «0041…» o «079 123 45 67»: in Odoo il numero e' «41791234567».
  const cifre = /^[+\d\s().\-/]+$/.test(testo) ? testo.replace(/\D/g, '').replace(/^0+/, '') : ''
  const trovate = await Promise.all([
    cerca(parole.map((p) => ['name', 'ilike', p])),
    // Chat a due: il nome della persona dall'altra parte.
    callKw<{ channel_id: M2o }[]>(server, 'discuss.channel.member', 'search_read', [], {
      domain: [
        ['channel_id', 'in', canali],
        ['channel_id.channel_type', '=', 'chat'],
        ['partner_id', '!=', io],
        ...parole.map((p) => ['partner_id.name', 'ilike', p]),
      ],
      fields: ['channel_id'],
      limit: 40,
    }).then((r) => r.map((x) => (x.channel_id ? x.channel_id[0] : 0))),
    // Campi che ci sono solo con un modulo WhatsApp.
    cerca(parole.map((p) => ['whatsapp_partner_id.name', 'ilike', p])).catch(() => []),
    cifre.length >= 3 ? cerca([['whatsapp_number', 'ilike', cifre]]).catch(() => []) : [],
  ])
  const ids = [...new Set(trovate.flat())].filter(Boolean)
  return [...(await descrivi(server, uid, ids, note)).values()]
}

const PAGINA = 40

/**
 * I messaggi con tutte le parole, dal piu' recente. `prima`: la pagina dopo
 * quella che finiva con quel messaggio. `seguito`: da dove continuare, null se
 * non c'e' altro.
 */
export async function cercaMessaggi(
  server: string,
  uid: number,
  testo: string,
  canali: Id[],
  note: Conversazione[],
  prima = 0,
): Promise<{ righe: MessaggioTrovato[]; seguito: Id | null }> {
  const parole = paroleCercate(testo)
  if (!canali.length || !parole.length) {
    return { righe: [], seguito: null }
  }
  const io = await mioPartner(server, uid)
  const messaggi = await callKw<{ id: Id; res_id: Id; body: string; author_id: M2o; date: string }[]>(server, 'mail.message', 'search_read', [], {
    domain: [
      ['model', '=', 'discuss.channel'],
      ['res_id', 'in', canali],
      ['message_type', 'in', TIPI_CONVERSAZIONE],
      ...parole.map((p) => ['body', 'ilike', inHtml(p)]),
      ...(prima ? [['id', '<', prima]] : []),
    ],
    fields: ['res_id', 'body', 'author_id', 'date'],
    order: 'id desc',
    limit: PAGINA,
  })
  const seguito = messaggi.length === PAGINA ? messaggi[messaggi.length - 1].id : null
  // Odoo cerca nell'HTML: «span» o «href» troverebbero i tag, non le parole.
  const buoni = messaggi.filter((m) => !segnapostoWhatsapp(m.body) && contieneParole(testoDaHtml(m.body), parole))
  if (!buoni.length && seguito) {
    return cercaMessaggi(server, uid, testo, canali, note, seguito)
  }
  const chat = await descrivi(server, uid, buoni.map((m) => m.res_id), note)
  return {
    righe: buoni.flatMap((m) => {
      const x = chat.get(m.res_id)
      return x
        ? [
            {
              id: m.id,
              chat: x,
              testo: testoDaHtml(m.body),
              autore: m.author_id ? m.author_id[1] : '',
              mio: !!m.author_id && m.author_id[0] === io,
              data: dataOdoo(m.date),
            },
          ]
        : []
    }),
    seguito,
  }
}

/** Le notifiche da leggere con tutte le parole nel testo, nell'oggetto o nel nome di chi scrive. */
export async function cercaNotifiche(server: string, testo: string): Promise<Notifica[]> {
  const parole = paroleCercate(testo)
  const righe = await callKw<RigaNotifica[]>(server, 'mail.message', 'search_read', [], {
    domain: [
      ['needaction', '=', true],
      ...parole.flatMap((p) => ['|', '|', ['body', 'ilike', inHtml(p)], ['subject', 'ilike', p], ['author_id.name', 'ilike', p]]),
    ],
    fields: CAMPI_NOTIFICA,
    order: 'id desc',
    limit: 80,
  })
  return righe.map(notificaDaRiga).filter((n, i) => contieneParole(`${n.titolo} ${righe[i].subject || ''} ${n.autore} ${testoDaHtml(n.testo)}`, parole))
}
