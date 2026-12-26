/**
 * Quello che in Odoo sta nella barra in alto: presenze, chat e posta in arrivo,
 * attivita'. Tutto con le route e i metodi che esistono sia in Odoo 17 sia in
 * Odoo 19; dove cambiano (segnare letta una chat) si prova la nuova e poi la
 * vecchia.
 */

import { t } from '../i18n'
import { callKw, ErroreOdoo, rpc, TIMEOUT_INVIO_MS } from './client'
import { collega } from './collegamenti'
import { dataOdoo } from './testo'

type Id = number
type M2o = [number, string] | false

// ---------------------------------------------------------------------------
// Chi sono
// ---------------------------------------------------------------------------

const partnerDi = new Map<string, Promise<Id>>()

export function mioPartner(server: string, uid: number): Promise<Id> {
  const chiave = `${server}|${uid}`
  let p = partnerDi.get(chiave)
  if (!p) {
    p = callKw<{ partner_id: M2o }[]>(server, 'res.users', 'read', [[uid], ['partner_id']]).then((r) =>
      r[0]?.partner_id ? r[0].partner_id[0] : 0,
    )
    p.catch(() => partnerDi.delete(chiave))
    partnerDi.set(chiave, p)
  }
  return p
}

export function urlAvatar(server: string, modello: 'res.partner' | 'res.users', id: number): string {
  return `${server}/web/image/${modello}/${id}/avatar_128`
}

// ---------------------------------------------------------------------------
// Presenze (il pallino rosso/verde di Odoo)
// ---------------------------------------------------------------------------

export type Presenza = {
  dentro: boolean
  /** Ore lavorate oggi, decimali. */
  oreOggi: number
  entrata: Date | null
}

/** null se il server non ha le presenze, o l'utente non e' un dipendente. */
export async function presenza(server: string): Promise<Presenza | null> {
  try {
    const r = await rpc<{
      id?: number
      attendance_state?: string
      hours_today?: number
      last_check_in?: string | false
      display_systray?: boolean
    }>(server, '/hr_attendance/attendance_user_data')
    if (!r?.id || r.display_systray === false) {
      return null
    }
    return {
      dentro: r.attendance_state === 'checked_in',
      oreOggi: r.hours_today || 0,
      entrata: dataOdoo(r.last_check_in),
    }
  } catch {
    return null
  }
}

export async function cambiaPresenza(server: string): Promise<Presenza | null> {
  await rpc(server, '/hr_attendance/systray_check_in_out', { latitude: false, longitude: false })
  return presenza(server)
}

// ---------------------------------------------------------------------------
// Chat e canali
// ---------------------------------------------------------------------------

export type Conversazione = {
  id: Id
  tipo: string
  nome: string
  /** Per le chat a due: il partner dall'altra parte (per la foto). */
  partnerId: Id | null
  nonLetti: number
  /** Conta nel pallino e nel numero «Chat»: chat a due o di gruppo, non silenziata. */
  conta: boolean
  ultimo: { testo: string; autore: string; data: Date | null; mio: boolean } | null
  /** Le conversazioni WhatsApp di Odoo (open_whatsapp_connector o WhatsApp di Odoo Enterprise). */
  /**
   * `account`: il numero WhatsApp di Odoo da cui passa la chat («Assistenza
   * ticinoWEB»), solo se le chat dell'utente passano da piu' di un numero.
   */
  whatsapp?: { gruppo: boolean; account?: string }
}

export type Membro = {
  channel_id: M2o
  partner_id: M2o
  message_unread_counter?: number
  mute_until_dt?: string | false
  custom_notifications?: string | false
}

/**
 * Come il contatore di Odoo 20: contano solo le chat a due e di gruppo, non
 * silenziate, e le chat WhatsApp con una persona (l'app le mostra insieme alle
 * altre). I canali pubblici, i gruppi WhatsApp, la chat del sito e simili si
 * leggono nella lista ma non accendono il pallino.
 */
function contaPerPallino(tipo: string, m: Membro | undefined, gruppoWhatsapp = false): boolean {
  if (tipo !== 'chat' && tipo !== 'group' && !(tipo === 'whatsapp' && !gruppoWhatsapp)) {
    return false
  }
  if (m?.custom_notifications === 'no_notif') {
    return false
  }
  const muto = m?.mute_until_dt ? dataOdoo(m.mute_until_dt) : null
  return !muto || muto.getTime() < Date.now()
}
type Canale = { id: Id; name: string; channel_type: string }
type CanaleWhatsapp = { id: Id; whatsapp_number: string | false; whatsapp_partner_id: M2o }

/** I tipi di messaggio che sono conversazione (non avvisi di sistema). */
export const TIPI_CONVERSAZIONE = ['comment', 'email', 'whatsapp_message']

/** Un gruppo WhatsApp ha un numero che finisce con «@g.us». */
function eGruppoWhatsapp(numero: string | false | undefined): boolean {
  return !!numero && numero.endsWith('@g.us')
}

/** «Rita Ispan (41765714982)» → «Rita Ispan»: il numero lo aggiunge il modulo al nome della conversazione. */
export function nomeWhatsapp(nome: string): string {
  return nome.replace(/\s*\(\+?\d[\d\s-]*\)\s*$/, '').trim() || nome
}
type Messaggio = {
  id: Id
  res_id: Id
  body: string
  author_id: M2o
  date: string
  attachment_ids: Id[]
  message_type: string
  parent_id?: M2o
}

/** I miei canali e chat: quelli fissati in Discuss, come li mostra Odoo. */
async function mieiCanali(server: string, io: Id): Promise<Membro[]> {
  const campi = ['channel_id', 'message_unread_counter', 'mute_until_dt', 'custom_notifications']
  try {
    return await callKw<Membro[]>(server, 'discuss.channel.member', 'search_read', [], {
      domain: [['partner_id', '=', io], ['is_pinned', '=', true]],
      fields: campi,
    })
  } catch (e) {
    if (e instanceof ErroreOdoo && e.tipo === 'sessione') {
      throw e
    }
    return callKw<Membro[]>(server, 'discuss.channel.member', 'search_read', [], {
      domain: [['partner_id', '=', io]],
      fields: campi,
    })
  }
}

export async function conversazioni(server: string, uid: number): Promise<Conversazione[]> {
  const io = await mioPartner(server, uid)
  return descriviCanali(server, io, await mieiCanali(server, io))
}

/** Nome, foto, ultimo messaggio e non letti dei canali dati (le mie righe di discuss.channel.member). */
export async function descriviCanali(server: string, io: Id, miei: Membro[]): Promise<Conversazione[]> {
  const ids = miei.map((m) => (m.channel_id ? m.channel_id[0] : 0)).filter(Boolean)
  if (!ids.length) {
    return []
  }
  const [canali, altri, ultimi] = await Promise.all([
    callKw<Canale[]>(server, 'discuss.channel', 'read', [ids, ['name', 'channel_type']]),
    callKw<Membro[]>(server, 'discuss.channel.member', 'search_read', [], {
      domain: [['channel_id', 'in', ids], ['partner_id', '!=', io]],
      fields: ['channel_id', 'partner_id'],
    }),
    callKw<Messaggio[]>(server, 'mail.message', 'search_read', [], {
      domain: [['model', '=', 'discuss.channel'], ['res_id', 'in', ids], ['message_type', 'in', TIPI_CONVERSAZIONE]],
      fields: ['res_id', 'body', 'author_id', 'date', 'attachment_ids'],
      order: 'id desc',
      limit: Math.min(400, ids.length * 8),
    }),
  ])
  // WhatsApp: con chi si parla e se e' un gruppo (campi che ci sono solo con un modulo WhatsApp).
  const idWhatsapp = canali.filter((c) => c.channel_type === 'whatsapp').map((c) => c.id)
  const datiWhatsapp = new Map<Id, CanaleWhatsapp>()
  if (idWhatsapp.length) {
    const righe = await callKw<CanaleWhatsapp[]>(server, 'discuss.channel', 'read', [
      idWhatsapp,
      ['whatsapp_number', 'whatsapp_partner_id'],
    ]).catch(() => [])
    for (const r of righe) {
      datiWhatsapp.set(r.id, r)
    }
  }
  // Da quale numero WhatsApp di Odoo passa ogni chat (solo il connettore aperto ha owa_account_id).
  const accountDi = new Map<Id, string>()
  if (idWhatsapp.length) {
    const righe = await callKw<{ id: Id; owa_account_id: M2o }[]>(server, 'discuss.channel', 'read', [
      idWhatsapp,
      ['owa_account_id'],
    ]).catch(() => [])
    for (const r of righe) {
      if (r.owa_account_id) {
        accountDi.set(r.id, r.owa_account_id[1])
      }
    }
  }
  const piuAccount = new Set(accountDi.values()).size > 1
  // Il nome della persona senza l'azienda davanti («ticinoWEB, Rita Ispan» → «Rita Ispan»).
  const idPartner = [
    ...new Set(
      [
        ...altri.map((a) => (a.partner_id ? a.partner_id[0] : 0)),
        ...[...datiWhatsapp.values()].map((w) => (w.whatsapp_partner_id ? w.whatsapp_partner_id[0] : 0)),
      ].filter(Boolean),
    ),
  ]
  const nomi = idPartner.length
    ? await callKw<{ id: Id; name: string }[]>(server, 'res.partner', 'read', [idPartner, ['name']]).catch(() => [])
    : []
  const nomeDi = new Map(nomi.map((n) => [n.id, n.name]))
  const membro = new Map(miei.map((m) => [m.channel_id ? m.channel_id[0] : 0, m]))
  const ultimo = new Map<Id, Messaggio>()
  for (const m of ultimi) {
    if (!ultimo.has(m.res_id)) {
      ultimo.set(m.res_id, m)
    }
  }

  return canali
    .map((c) => {
      const altro = c.channel_type === 'chat' ? altri.find((a) => a.channel_id && a.channel_id[0] === c.id) : undefined
      const wa = c.channel_type === 'whatsapp' ? datiWhatsapp.get(c.id) : undefined
      const gruppo = eGruppoWhatsapp(wa?.whatsapp_number)
      const persona = altro?.partner_id || (wa && !gruppo ? wa.whatsapp_partner_id : false)
      const u = ultimo.get(c.id)
      return {
        id: c.id,
        tipo: c.channel_type,
        nome: persona
          ? nomeDi.get(persona[0]) || persona[1]
          : c.channel_type === 'whatsapp'
            ? nomeWhatsapp(c.name)
            : c.name,
        partnerId: persona ? persona[0] : null,
        nonLetti: membro.get(c.id)?.message_unread_counter || 0,
        conta: contaPerPallino(c.channel_type, membro.get(c.id), gruppo),
        ...(c.channel_type === 'whatsapp'
          ? { whatsapp: { gruppo, ...(piuAccount && accountDi.has(c.id) ? { account: accountDi.get(c.id) } : {}) } }
          : {}),
        ultimo: u
          ? {
              // Una foto o un vocale senza testo: «📎» al posto di una riga vuota.
              // Il segnaposto del connettore WhatsApp («[text message]») non dice niente: «💬».
              testo: segnapostoWhatsapp(u.body) ? '💬' : u.body || (u.attachment_ids?.length ? '📎' : ''),
              autore: u.author_id ? u.author_id[1] : '',
              data: dataOdoo(u.date),
              mio: !!u.author_id && u.author_id[0] === io,
            }
          : null,
      }
    })
    .sort((a, b) => (b.ultimo?.data?.getTime() || 0) - (a.ultimo?.data?.getTime() || 0))
}

export type Citato = { id: Id; autore: string; mio: boolean; testo: string; allegati: AllegatoChat[] }

export type MessaggioChat = {
  id: Id
  testo: string
  autore: string
  autoreId: Id | null
  data: Date | null
  mio: boolean
  allegati: AllegatoChat[]
  /** Il messaggio a cui risponde, se Odoo lo ha ancora. */
  citato: Citato | null
  /** Il connettore WhatsApp ha ricevuto il messaggio ma non ne ha letto il contenuto («[text message]»). */
  illeggibile: boolean
}

export type AllegatoChat = { id: Id; nome: string; tipo: string }

/** «[text message]», «[poll message]»…: il segnaposto del connettore WhatsApp quando non legge il contenuto. */
export function segnapostoWhatsapp(html: string): boolean {
  return /^\s*(<[^>]+>\s*)*\[[a-z_]+ message\]\s*(<\/[^>]+>\s*)*$/i.test(html || '')
}

/** Immagine di un allegato, ridotta alla larghezza chiesta (la sessione di Odoo del telefono apre il file). */
export function urlImmagineAllegato(server: string, id: Id, larghezza = 900): string {
  return `${server}/web/image/${id}?width=${larghezza}`
}

export function urlFileAllegato(server: string, id: Id): string {
  return `${server}/web/content/${id}`
}

/** Un pezzo di chat lontano dagli ultimi messaggi: dal messaggio `da` al messaggio `a` (null: fino all'ultimo). */
export type Finestra = { da: Id; a: Id | null }

/** I messaggi di una chat che si vedono nelle bolle. */
const dominioChat = (canale: Id): unknown[] => [
  ['model', '=', 'discuss.channel'],
  ['res_id', '=', canale],
  ['message_type', '!=', 'notification'],
]

/** Gli id dei messaggi subito prima (o subito dopo) di quello dato, dal piu' vicino. */
async function vicini(server: string, canale: Id, messaggio: Id, verso: 'prima' | 'dopo', quanti: number): Promise<Id[]> {
  const righe = await callKw<{ id: Id }[]>(server, 'mail.message', 'search_read', [], {
    domain: [...dominioChat(canale), ['id', verso === 'prima' ? '<' : '>', messaggio]],
    fields: ['id'],
    order: verso === 'prima' ? 'id desc' : 'id asc',
    limit: quanti,
  })
  return righe.map((r) => r.id)
}

const INTORNO = 30

/** La finestra attorno a un messaggio trovato con la ricerca; null se e' gia' tra gli ultimi, che si caricano sempre. */
export async function finestraIntorno(server: string, canale: Id, messaggio: Id): Promise<Finestra | null> {
  const [prima, dopo] = await Promise.all([
    vicini(server, canale, messaggio, 'prima', INTORNO),
    vicini(server, canale, messaggio, 'dopo', INTORNO),
  ])
  return dopo.length < INTORNO ? null : { da: prima[prima.length - 1] || messaggio, a: dopo[dopo.length - 1] }
}

/** Allarga la finestra di un altro pezzo verso i messaggi prima o dopo. Senza altro da caricare la restituisce uguale. */
export async function allargaFinestra(server: string, canale: Id, f: Finestra, verso: 'prima' | 'dopo'): Promise<Finestra> {
  const quanti = INTORNO * 2
  if (verso === 'prima') {
    const ids = await vicini(server, canale, f.da, 'prima', quanti)
    return ids.length ? { ...f, da: ids[ids.length - 1] } : f
  }
  if (f.a === null) {
    return f
  }
  const ids = await vicini(server, canale, f.a, 'dopo', quanti)
  return { ...f, a: ids.length < quanti ? null : ids[ids.length - 1] }
}

/** Quanti messaggi alla volta: gli ultimi all'apertura, e ogni pezzo piu' vecchio scorrendo in su. */
const PAGINA = 60

/** I messaggi della finestra; senza finestra gli ultimi o, con `primaDi`, quelli subito prima di quel messaggio. */
export async function messaggiChat(
  server: string,
  uid: number,
  canale: Id,
  finestra: Finestra | null = null,
  primaDi: Id = 0,
): Promise<MessaggioChat[]> {
  const io = await mioPartner(server, uid)
  const righe = await callKw<Messaggio[]>(server, 'mail.message', 'search_read', [], {
    domain: [
      ...dominioChat(canale),
      ...(finestra ? [['id', '>=', finestra.da]] : []),
      ...(finestra?.a ? [['id', '<=', finestra.a]] : []),
      ...(primaDi ? [['id', '<', primaDi]] : []),
    ],
    fields: ['body', 'author_id', 'date', 'attachment_ids', 'message_type', 'parent_id'],
    order: 'id desc',
    limit: finestra ? 1000 : PAGINA,
  })
  // I messaggi citati che non sono tra questi (solo della stessa chat: altri non si mostrano).
  const citati = new Map<Id, Messaggio>(righe.map((m) => [m.id, m]))
  const lontani = [...new Set(righe.flatMap((m) => (m.parent_id && !citati.has(m.parent_id[0]) ? [m.parent_id[0]] : [])))]
  if (lontani.length) {
    const altri = await callKw<Messaggio[]>(server, 'mail.message', 'search_read', [], {
      domain: [...dominioChat(canale), ['id', 'in', lontani]],
      fields: ['body', 'author_id', 'attachment_ids'],
    }).catch(() => [])
    for (const m of altri) citati.set(m.id, m)
  }
  // Nome e tipo degli allegati in una sola lettura, per mostrare le foto nella chat.
  const ids = [...new Set([...citati.values()].flatMap((m) => m.attachment_ids || []))]
  const info = new Map<Id, AllegatoChat>()
  if (ids.length) {
    const letti = await callKw<{ id: Id; name: string; mimetype: string | false }[]>(server, 'ir.attachment', 'read', [ids, ['name', 'mimetype']]).catch(
      () => [],
    )
    for (const f of letti) info.set(f.id, { id: f.id, nome: f.name || '', tipo: f.mimetype || '' })
  }
  const file = (m: Messaggio) => (m.attachment_ids || []).map((id) => info.get(id) || { id, nome: '', tipo: '' })
  const mio = (m: Messaggio) => !!m.author_id && m.author_id[0] === io
  const citato = (m: Messaggio): Citato | null => {
    const x = m.parent_id && citati.get(m.parent_id[0])
    return x
      ? { id: x.id, autore: x.author_id ? x.author_id[1] : '', mio: mio(x), testo: segnapostoWhatsapp(x.body) ? '' : x.body, allegati: file(x) }
      : null
  }
  return righe
    .map((m) => ({
      id: m.id,
      testo: segnapostoWhatsapp(m.body) ? '' : m.body,
      autore: m.author_id ? m.author_id[1] : '',
      autoreId: m.author_id ? m.author_id[0] : null,
      data: dataOdoo(m.date),
      mio: mio(m),
      allegati: file(m),
      citato: citato(m),
      illeggibile: segnapostoWhatsapp(m.body),
    }))
    .reverse()
}

/**
 * Gli ultimi messaggi appena letti, con davanti quelli piu' vecchi gia' caricati
 * scorrendo in su. Se nel frattempo ne sono arrivati cosi' tanti da lasciare un
 * buco in mezzo, si riparte dagli ultimi (scorrendo si ricaricano gli altri).
 */
export function unisciUltimi(prima: MessaggioChat[] | null, ultimi: MessaggioChat[]): MessaggioChat[] {
  if (!prima?.length || ultimi.length < PAGINA || prima[prima.length - 1].id < ultimi[0].id) {
    return ultimi
  }
  return [...prima.filter((m) => m.id < ultimi[0].id), ...ultimi]
}

/**
 * In una conversazione WhatsApp il messaggio parte come «whatsapp_message»,
 * come fa il compositore di Odoo: con «comment» resterebbe in Odoo senza
 * arrivare al telefono di chi lo deve leggere.
 */
export async function inviaChat(
  server: string,
  canale: Id,
  html: string,
  whatsapp = false,
  allegati: Id[] = [],
  /** Il messaggio a cui si risponde. */
  risposta?: Id,
): Promise<void> {
  // In WhatsApp il testo parte com'e'; in Discuss Odoo prepara l'anteprima solo dei collegamenti veri.
  const corpo = whatsapp || /<a\s/i.test(html) ? html : collega(html)
  const r = await rpc<{ id?: Id; message_id?: Id } | null>(server, '/mail/message/post', {
    thread_model: 'discuss.channel',
    thread_id: canale,
    post_data: {
      body: corpo,
      message_type: whatsapp ? 'whatsapp_message' : 'comment',
      subtype_xmlid: 'mail.mt_comment',
      ...(allegati.length ? { attachment_ids: allegati } : {}),
      ...(risposta ? { parent_id: risposta } : {}),
    },
  }, allegati.length ? TIMEOUT_INVIO_MS : undefined)
  const id = r?.id || r?.message_id
  if (id && !whatsapp && corpo !== html) {
    // Come fa Discuss dopo l'invio; se non riesce resta il link.
    rpc(server, '/mail/link_preview', { message_id: id }).catch(() => undefined)
  }
}

/**
 * Carica un vocale registrato (OGG/Opus in base64) e torna l'allegato, da
 * mandare con inviaChat. «mail.compose.message» e' il modello degli allegati in
 * attesa: all'invio Odoo li sposta sulla conversazione.
 *
 * Il connettore aperto passa il tipo a WhatsApp cosi' com'e', e senza
 * «codecs=opus» l'iPhone di chi riceve non lo suona; WhatsApp di Odoo
 * Enterprise accetta invece solo «audio/ogg».
 */
export async function caricaVocale(server: string, dati: string, codec: boolean): Promise<Id> {
  return caricaFile(server, `vocale-${adesso()}.ogg`, codec ? 'audio/ogg; codecs=opus' : 'audio/ogg', dati)
}

/** «20261224-114624», per dare un nome a un file che non ce l'ha. */
export function adesso(): string {
  const d = new Date()
  const due = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${due(d.getMonth() + 1)}${due(d.getDate())}-${due(d.getHours())}${due(d.getMinutes())}${due(d.getSeconds())}`
}

/** Carica un file (base64) e torna l'allegato in attesa, da mandare con inviaChat. */
export async function caricaFile(server: string, nome: string, tipo: string, dati: string): Promise<Id> {
  const campi = await callKw<Record<string, unknown>>(server, 'ir.attachment', 'fields_get', [], { attributes: ['type'] })
  return callKw<Id>(server, 'ir.attachment', 'create', [
    {
      name: nome,
      ['datas' in campi ? 'datas' : 'raw']: dati,
      // Senza tipo lo ricava Odoo dal nome.
      ...(tipo ? { mimetype: tipo } : {}),
      res_model: 'mail.compose.message',
      res_id: 0,
    },
  ], {}, TIMEOUT_INVIO_MS)
}

/**
 * Il messaggio con una posizione: segnaposto e collegamento alla mappa. Il
 * modulo WhatsApp di ticinoWEB lo riconosce e manda una posizione vera; senza,
 * parte cosi' com'e' e si apre nelle mappe.
 */
export function htmlPosizione(lat: number, lng: number): string {
  const url = `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`
  return `<p>📍 ${t('lavoro.allegati.posizione')}<br><a href="${url}" target="_blank">${url}</a></p>`
}

// ---------------------------------------------------------------------------
// WhatsApp
// ---------------------------------------------------------------------------

export type InfoWhatsapp = {
  gruppo: boolean
  /** Il numero da chiamare (chat con una persona), con il «+». */
  numero: string
  partnerId: Id | null
  /**
   * WhatsApp di Odoo Enterprise: si scrive liberamente solo entro 24 ore
   * dall'ultimo messaggio ricevuto. Con il connettore aperto la data e' lontana.
   */
  chiusa: boolean
  /** Il numero WhatsApp di Odoo da cui passa la chat, se in Odoo ce n'e' piu' di uno. */
  account: string
  /** Passa dal connettore aperto (open_whatsapp_connector), non da WhatsApp di Odoo Enterprise. */
  connettore: boolean
}

/** Che conversazione e': null se non e' WhatsApp. */
export async function infoWhatsapp(server: string, canale: Id): Promise<InfoWhatsapp | null> {
  const [c] = await callKw<{ channel_type: string }[]>(server, 'discuss.channel', 'read', [[canale], ['channel_type']])
  if (!c || c.channel_type !== 'whatsapp') {
    return null
  }
  const [w] = await callKw<(CanaleWhatsapp & { whatsapp_channel_valid_until?: string | false })[]>(
    server,
    'discuss.channel',
    'read',
    [[canale], ['whatsapp_number', 'whatsapp_partner_id', 'whatsapp_channel_valid_until']],
  ).catch(() => [])
  const gruppo = eGruppoWhatsapp(w?.whatsapp_number)
  const fino = w?.whatsapp_channel_valid_until ? dataOdoo(w.whatsapp_channel_valid_until) : null
  // Connettore aperto: il nome del numero da cui passa, se ce n'e' piu' di uno.
  const [a, quanti] = await Promise.all([
    callKw<{ owa_account_id: M2o }[]>(server, 'discuss.channel', 'read', [[canale], ['owa_account_id']]).catch(() => []),
    callKw<number>(server, 'owa.account', 'search_count', [[]]).catch(() => 0),
  ])
  const account = quanti > 1 && a[0]?.owa_account_id ? a[0].owa_account_id[1] : ''
  return {
    account,
    connettore: !!a[0]?.owa_account_id,
    gruppo,
    numero: !gruppo && w?.whatsapp_number ? `+${String(w.whatsapp_number).replace(/^\+/, '')}` : '',
    partnerId: !gruppo && w?.whatsapp_partner_id ? w.whatsapp_partner_id[0] : null,
    chiusa: !!fino && fino.getTime() < Date.now(),
  }
}

export type StatoWhatsapp = Letture & { errori: Set<Id> }

/**
 * Le spunte dei messaggi mandati su WhatsApp, dal registro del connettore
 * (owa.message): arrivato, letto o non partito. Senza il connettore (WhatsApp
 * di Odoo Enterprise) restano vuote e si vede solo l'ora.
 */
export async function statoWhatsapp(server: string, messaggi: Id[]): Promise<StatoWhatsapp> {
  const vuoto: StatoWhatsapp = { visto: 0, ricevuto: 0, errori: new Set() }
  if (!messaggi.length) {
    return vuoto
  }
  const righe = await callKw<{ mail_message_id: M2o; state: string }[]>(server, 'owa.message', 'search_read', [], {
    domain: [['mail_message_id', 'in', messaggi], ['message_type', '=', 'outbound']],
    fields: ['mail_message_id', 'state'],
  }).catch(() => [])
  const stato = { ...vuoto, errori: new Set<Id>() }
  for (const r of righe) {
    const id = r.mail_message_id ? r.mail_message_id[0] : 0
    if (r.state === 'read' || r.state === 'replied') {
      stato.visto = Math.max(stato.visto, id)
    } else if (r.state === 'delivered') {
      stato.ricevuto = Math.max(stato.ricevuto, id)
    } else if (r.state === 'error' || r.state === 'bounced') {
      stato.errori.add(id)
    }
  }
  return stato
}

/**
 * Apre (o crea) la conversazione WhatsApp con un contatto, come il pulsante
 * «WhatsApp» del contatto in Odoo: restituisce l'id della conversazione.
 */
export async function apriWhatsappContatto(server: string, partner: Id): Promise<Id> {
  const azione = await callKw<{ context?: { active_id?: string }; params?: { active_id?: string } }>(
    server,
    'res.partner',
    'action_open_wa_discuss',
    [[partner]],
  )
  const chiave = azione?.context?.active_id || azione?.params?.active_id || ''
  const id = Number(String(chiave).replace('discuss.channel_', ''))
  if (!id) {
    throw new Error(t('lavoro.whatsapp.nonAperta'))
  }
  return id
}

/**
 * Fin dove gli altri hanno letto: le spunte dei miei messaggi, come WhatsApp.
 * `visto`: l'ultimo messaggio letto da tutti gli altri (due spunte verdi);
 * `ricevuto`: l'ultimo arrivato a tutti (due spunte grigie; Odoo 20 non lo
 * tiene piu', resta 0 e si passa da una spunta a due verdi). Solo chat a due e
 * di gruppo: nei canali aperti a tutta l'azienda non ha senso.
 */
export type Letture = { visto: Id; ricevuto: Id }

const campiMembroDi = new Map<string, Promise<Set<string>>>()

function campiMembro(server: string): Promise<Set<string>> {
  let p = campiMembroDi.get(server)
  if (!p) {
    p = callKw<Record<string, unknown>>(server, 'discuss.channel.member', 'fields_get', [], { attributes: ['type'] }).then(
      (f) => new Set(Object.keys(f)),
    )
    p.catch(() => campiMembroDi.delete(server))
    campiMembroDi.set(server, p)
  }
  return p
}

export async function letture(server: string, uid: number, canale: Id): Promise<Letture> {
  const io = await mioPartner(server, uid)
  const campi = await campiMembro(server)
  const conRicevuto = campi.has('fetched_message_id')
  const altri = await callKw<{ partner_id: M2o; seen_message_id: M2o; fetched_message_id?: M2o }[]>(
    server,
    'discuss.channel.member',
    'search_read',
    [],
    {
      domain: [['channel_id', '=', canale], ['partner_id', '!=', io], ['partner_id', '!=', false]],
      fields: ['partner_id', 'seen_message_id', ...(conRicevuto ? ['fetched_message_id'] : [])],
      limit: 50,
    },
  )
  if (!altri.length) {
    return { visto: 0, ricevuto: 0 }
  }
  const id = (v: M2o | undefined) => (v ? v[0] : 0)
  const visto = Math.min(...altri.map((a) => id(a.seen_message_id)))
  const ricevuto = conRicevuto ? Math.min(...altri.map((a) => Math.max(id(a.fetched_message_id), id(a.seen_message_id)))) : 0
  return { visto, ricevuto }
}

/**
 * Chi chiamare dalla chat a due: l'interno se la persona e' un collega con il
 * telefono dell'ufficio, altrimenti il suo numero (cellulare prima).
 */
export async function numeroDelPartner(server: string, partner: Id): Promise<{ utente: Id | null; numero: string }> {
  const [utenti, dati] = await Promise.all([
    callKw<{ id: Id }[]>(server, 'res.users', 'search_read', [], {
      domain: [['partner_id', '=', partner], ['share', '=', false]],
      fields: ['id'],
      limit: 1,
    }).catch(() => []),
    callKw<{ phone?: string | false; mobile?: string | false }[]>(server, 'res.partner', 'read', [[partner], ['phone', 'mobile']]).catch(() =>
      callKw<{ phone?: string | false; mobile?: string | false }[]>(server, 'res.partner', 'read', [[partner], ['phone']]).catch(() => []),
    ),
  ])
  const p = dati[0]
  return { utente: utenti[0]?.id || null, numero: (p?.mobile || p?.phone || '') as string }
}

/** Il partner dall'altra parte di una chat a due. */
export async function altroNellaChat(server: string, uid: number, canale: Id): Promise<Id | null> {
  const io = await mioPartner(server, uid)
  const r = await callKw<{ partner_id: M2o }[]>(server, 'discuss.channel.member', 'search_read', [], {
    domain: [['channel_id', '=', canale], ['partner_id', '!=', io], ['partner_id', '!=', false]],
    fields: ['partner_id'],
    limit: 1,
  })
  return r[0]?.partner_id ? r[0].partner_id[0] : null
}

/** Segna letta la chat fino al messaggio dato. Odoo 18+ e Odoo 17 hanno route diverse. */
export async function segnaLetta(server: string, canale: Id, ultimo: Id): Promise<void> {
  try {
    await rpc(server, '/discuss/channel/mark_as_read', { channel_id: canale, last_message_id: ultimo })
  } catch (e) {
    if (e instanceof ErroreOdoo && e.tipo === 'sessione') {
      throw e
    }
    await rpc(server, '/discuss/channel/set_last_seen_message', { channel_id: canale, last_message_id: ultimo }).catch(
      () => undefined,
    )
  }
}

// ---------------------------------------------------------------------------
// Posta in arrivo (notifiche e menzioni da segnare come lette)
// ---------------------------------------------------------------------------

export type Notifica = {
  id: Id
  titolo: string
  testo: string
  autore: string
  autoreId: Id | null
  data: Date | null
  modello: string
  recordId: Id
}

export type RigaNotifica = {
  id: Id
  subject: string | false
  body: string
  author_id: M2o
  date: string
  model: string | false
  res_id: Id
  record_name: string | false
}

export const CAMPI_NOTIFICA = ['subject', 'body', 'author_id', 'date', 'model', 'res_id', 'record_name']

export function notificaDaRiga(m: RigaNotifica): Notifica {
  return {
    id: m.id,
    titolo: m.record_name || m.subject || '',
    testo: m.body,
    autore: m.author_id ? m.author_id[1] : '',
    autoreId: m.author_id ? m.author_id[0] : null,
    data: dataOdoo(m.date),
    modello: m.model || '',
    recordId: m.res_id,
  }
}

export async function postaInArrivo(server: string, limite = 80): Promise<Notifica[]> {
  const righe = await callKw<RigaNotifica[]>(server, 'mail.message', 'search_read', [], {
    domain: [['needaction', '=', true]],
    fields: CAMPI_NOTIFICA,
    order: 'id desc',
    limit: limite,
  })
  return righe.map(notificaDaRiga)
}

export async function quanteNotifiche(server: string): Promise<number> {
  return callKw<number>(server, 'mail.message', 'search_count', [[['needaction', '=', true]]])
}

export async function segnaNotificheLette(server: string, ids: Id[]): Promise<void> {
  if (ids.length) {
    await callKw(server, 'mail.message', 'set_message_done', [ids])
  }
}

// ---------------------------------------------------------------------------
// Attivita'
// ---------------------------------------------------------------------------

export type Attivita = {
  id: Id
  tipo: string
  riassunto: string
  nota: string
  scadenza: Date | null
  stato: 'overdue' | 'today' | 'planned'
  modello: string
  modelloNome: string
  recordId: Id
  recordNome: string
}

export async function attivita(server: string, uid: number): Promise<Attivita[]> {
  const righe = await callKw<
    {
      id: Id
      activity_type_id: M2o
      summary: string | false
      note: string | false
      date_deadline: string
      state: string
      res_model: string
      res_id: Id
      res_name: string | false
    }[]
  >(server, 'mail.activity', 'search_read', [], {
    domain: [['user_id', '=', uid]],
    fields: ['activity_type_id', 'summary', 'note', 'date_deadline', 'state', 'res_model', 'res_id', 'res_name'],
    order: 'date_deadline asc, id asc',
    limit: 300,
  })
  const modelli = [...new Set(righe.map((r) => r.res_model))]
  const nomi = modelli.length
    ? await callKw<{ model: string; name: string }[]>(server, 'ir.model', 'search_read', [], {
        domain: [['model', 'in', modelli]],
        fields: ['model', 'name'],
      }).catch(() => [])
    : []
  const nomeDi = new Map(nomi.map((n) => [n.model, n.name]))
  return righe.map((r) => ({
    id: r.id,
    tipo: r.activity_type_id ? r.activity_type_id[1] : t('lavoro.attivita.tipo'),
    riassunto: r.summary || '',
    nota: r.note || '',
    // La scadenza e' una data senza ora: mezzogiorno locale evita salti di giorno.
    scadenza: r.date_deadline ? new Date(`${r.date_deadline}T12:00:00`) : null,
    stato: r.state === 'overdue' ? 'overdue' : r.state === 'today' ? 'today' : 'planned',
    modello: r.res_model,
    modelloNome: nomeDi.get(r.res_model) || r.res_model,
    recordId: r.res_id,
    recordNome: r.res_name || '',
  }))
}

export async function completaAttivita(server: string, id: Id): Promise<void> {
  await callKw(server, 'mail.activity', 'action_feedback', [[id]], { feedback: false })
}

// ---------------------------------------------------------------------------
// Contatori per il menu (come i numeri sulle icone di Odoo)
// ---------------------------------------------------------------------------

export type Contatori = { messaggi: number; attivita: number }

export async function contatori(server: string, uid: number): Promise<Contatori> {
  const io = await mioPartner(server, uid)
  const oggi = new Date()
  const fineOggi = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}-${String(oggi.getDate()).padStart(2, '0')}`
  const [notifiche, miei, scadute] = await Promise.all([
    callKw<number>(server, 'mail.message', 'search_count', [[['needaction', '=', true]]]).catch(() => 0),
    // message_unread_counter e' calcolato, non si puo' filtrare: si somma qui.
    mieiCanali(server, io).catch(() => [] as Membro[]),
    callKw<number>(server, 'mail.activity', 'search_count', [[['user_id', '=', uid], ['date_deadline', '<=', fineOggi]]]).catch(
      () => 0,
    ),
  ])
  // Come Odoo 20: le notifiche, piu' una per ogni chat (a due o di gruppo) con qualcosa da leggere.
  const daLeggere = miei.filter((m) => (m.message_unread_counter || 0) > 0 && m.channel_id)
  const ids = daLeggere.map((m) => (m.channel_id ? m.channel_id[0] : 0))
  const tipi = ids.length
    ? await callKw<{ id: Id; channel_type: string }[]>(server, 'discuss.channel', 'read', [ids, ['channel_type']]).catch(() => [])
    : []
  const tipoDi = new Map(tipi.map((c) => [c.id, c.channel_type]))
  const chat = daLeggere.filter((m) => m.channel_id && contaPerPallino(tipoDi.get(m.channel_id[0]) || '', m)).length
  return {
    messaggi: notifiche + chat,
    attivita: scadute,
  }
}

/** Indirizzo di un record nell'Odoo web (vale su 17 e 19). */
export function percorsoRecord(modello: string, id: Id): string {
  return `/web#model=${encodeURIComponent(modello)}&id=${id}&view_type=form`
}

/** Il colore della pillola di un numero WhatsApp di Odoo: sempre lo stesso per lo stesso nome. */
const COLORI_ACCOUNT = ['#2563EB', '#D97706', '#7C3AED', '#DB2777', '#0891B2', '#059669', '#DC2626', '#4F46E5']
export function coloreAccount(nome: string): string {
  let h = 0
  for (const ch of nome) {
    h = (h * 31 + ch.charCodeAt(0)) >>> 0
  }
  return COLORI_ACCOUNT[h % COLORI_ACCOUNT.length]
}

export type AccountWhatsapp = { id: Id; nome: string }

/**
 * I numeri WhatsApp di Odoo collegati da cui si puo' scrivere, e quello
 * proposto (il «WhatsApp predefinito» delle impostazioni, come nel compositore di Odoo).
 */
export async function accountWhatsapp(server: string): Promise<{ account: AccountWhatsapp[]; predefinito: Id | null }> {
  const [righe, base] = await Promise.all([
    callKw<{ id: Id; display_name: string }[]>(server, 'owa.account', 'search_read', [], {
      domain: [['session_state', '=', 'connected']],
      fields: ['display_name'],
      order: 'id asc',
    }),
    callKw<{ wa_account_id?: Id | false }>(server, 'owa.composer', 'default_get', [['wa_account_id']]).catch(() => ({}) as { wa_account_id?: Id | false }),
  ])
  const account = righe.map((r) => ({ id: r.id, nome: r.display_name }))
  const p = base.wa_account_id || null
  return { account, predefinito: p && account.some((a) => a.id === p) ? p : account[0]?.id || null }
}

/**
 * Primo messaggio WhatsApp a un contatto o a un numero, dal numero scelto:
 * passa dal compositore di Odoo (owa.composer), che crea la conversazione (e
 * il contatto, per un numero nuovo) e manda il messaggio. Restituisce l'id
 * della conversazione, per aprirla.
 */
export async function nuovoWhatsapp(
  server: string,
  dati: { account: Id; partner?: { id: Id; telefono: string; cellulare: string }; numero?: string; testo: string },
): Promise<Id> {
  // Il compositore usa il «telefono» del contatto: con il solo cellulare si passa il numero.
  const valori: Record<string, unknown> = { wa_account_id: dati.account, body: dati.testo }
  let numero = dati.numero || ''
  if (dati.partner?.telefono) {
    valori.partner_ids = [[6, 0, [dati.partner.id]]]
    numero = dati.partner.telefono
  } else {
    numero = dati.partner?.cellulare || numero
    valori.phone_input = numero
  }
  const id = await callKw<Id>(server, 'owa.composer', 'create', [valori])
  await callKw(server, 'owa.composer', 'action_send', [[id]])
  // La conversazione appena creata (o quella che c'era gia') su quel numero WhatsApp.
  const cifre = numero.replace(/\D/g, '').slice(-8)
  const base = [['channel_type', '=', 'whatsapp'], ['owa_account_id', '=', dati.account]]
  const cerca = (dominio: unknown[]) =>
    callKw<{ id: Id }[]>(server, 'discuss.channel', 'search_read', [], { domain: dominio, fields: ['id'], order: 'id desc', limit: 1 })
  let trovati = dati.partner ? await cerca([...base, ['whatsapp_partner_id', '=', dati.partner.id]]) : []
  if (!trovati.length && cifre) {
    trovati = await cerca([...base, ['whatsapp_number', 'ilike', cifre]])
  }
  if (!trovati.length) {
    throw new Error(t('lavoro.whatsapp.nonAperta'))
  }
  return trovati[0].id
}
