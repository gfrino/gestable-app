/**
 * Le route del modulo VOIP AI per il telefono.
 *
 * Il telefono chiama solo in SIP su Asterisk (linea VoipTel, docs/MOBILE_SIP.md
 * di VOIP AI): account SIP, registrazione del telefono per le notifiche di
 * chiamata e «pronto» dopo una notifica. Contatti, registro, colleghi e
 * preferenze sono le stesse route del softphone dentro Odoo.
 */

import * as Application from 'expo-application'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import { Platform } from 'react-native'
import { t } from '../i18n'
import { callKw, ErroreOdoo, rpc } from '../odoo/client'
import type { ContoSip } from './sip'

export const PIATTAFORMA = Platform.OS === 'ios' ? 'ios' : 'android'

type Esito = { status: 'success' | 'error' | 'ok' | 'unknown'; message?: string }

function controlla<T extends Esito>(r: T): T {
  if (r.status !== 'success' && r.status !== 'ok') {
    throw new ErroreOdoo('server', r.message || t('telefono.operazioneNonRiuscita'))
  }
  return r
}

/**
 * Chi fornisce la linea dell'utente: l'operatore del suo numero diretto o, senza numero
 * diretto, quello del numero principale dell'azienda. Le chiamate passano sempre da Asterisk
 * (i numeri Twilio ci arrivano da un trunk SIP): cambia solo il marchio «Powered by».
 */
export type Operatore = 'voiptel' | 'twilio' | 'sunrise'

/** `carrier` di Odoo -> operatore dell'app; quello che non si conosce: VoipTel. */
export function operatoreDa(carrier: unknown): Operatore {
  return carrier === 'twilio' || carrier === 'sunrise' ? carrier : 'voiptel'
}

/**
 * L'account SIP dell'utente (null se il server non ha Asterisk o l'utente non ha il
 * softphone) e l'operatore della sua linea (`carrier`; i server che non lo dicono: VoipTel).
 */
export async function contoSip(server: string): Promise<{ conto: ContoSip | null; operatore: Operatore }> {
  const r = controlla(
    await rpc<Esito & { sip: ContoSip | false; carrier?: string }>(server, '/ai_telemarketing/mobile/sip'),
  )
  return { conto: r.sip || null, operatore: operatoreDa(r.carrier) }
}

export function etichettaTelefono(): string {
  return `${Device.modelName || (Platform.OS === 'ios' ? 'iPhone' : 'Android')} (GestABLE)`
}

/**
 * Questo telefono riceve le chiamate: Odoo lo sveglia con la notifica di chiamata
 * (PushKit su iPhone, Expo su Android). A ogni avvio e quando il token cambia.
 */
export async function registraTelefonoChiamate(
  server: string,
  dispositivo: string,
  token: { voip?: string; expo?: string },
): Promise<void> {
  const ambiente = (Constants.expoConfig?.extra as { apnsEnv?: string } | undefined)?.apnsEnv
  controlla(
    await rpc<Esito>(server, '/ai_telemarketing/mobile/call_device', {
      device_id: dispositivo,
      platform: PIATTAFORMA,
      label: etichettaTelefono(),
      app_version: Application.nativeApplicationVersion || '',
      ...(token.voip ? { voip_token: token.voip, apns_env: ambiente === 'sandbox' ? 'sandbox' : 'production' } : {}),
      ...(token.expo ? { expo_token: token.expo } : {}),
    }),
  )
}

/** All'uscita (o «non disponibile»): questo telefono non riceve piu' chiamate. */
export async function togliTelefonoChiamate(server: string, dispositivo: string): Promise<void> {
  await rpc<Esito>(server, '/ai_telemarketing/mobile/call_device/remove', { device_id: dispositivo })
}

/**
 * Il telefono svegliato dalla notifica e' registrato su Asterisk: il centralino
 * (che intanto fa squillare chi chiama, al massimo 12 secondi) puo' mandare la chiamata.
 */
export async function prontoPerChiamata(server: string, callId: string): Promise<void> {
  await rpc<Esito>(server, '/ai_telemarketing/mobile/call_ready', { call_id: callId })
}

export async function risposto(server: string, logId: string): Promise<void> {
  await rpc<Esito>(server, '/ai_telemarketing/voice/answered', { log_id: logId })
}

/**
 * Questa chiamata in arrivo squilla ancora, o un collega l'ha gia' presa?
 *
 * L'annullamento (notifica voipai_cancel o CANCEL SIP) puo' perdersi: allora
 * il telefono squillerebbe per una chiamata che non c'e' piu'. Nel dubbio
 * (rete, server vecchio) si risponde di si': uno squillo di troppo e' meglio
 * di una chiamata persa.
 */
export async function squillaAncora(server: string, logId: string): Promise<boolean> {
  try {
    const r = await rpc<Esito & { ringing?: boolean }>(server, '/ai_telemarketing/voice/incoming_check', {
      log_id: logId,
    })
    return !(r.status === 'success' && r.ringing === false)
  } catch {
    return true
  }
}

export type Contatto = {
  key: string
  id: number
  model: 'res.partner' | 'crm.lead' | 'res.users'
  name: string
  subtitle: string
  number: string
  label: string
}

export async function cercaContatti(server: string, testo: string): Promise<Contatto[]> {
  const r = controlla(
    await rpc<Esito & { results: Contatto[] }>(server, '/ai_telemarketing/voice/search_contacts', {
      query: testo,
      limit: 12,
    }),
  )
  return r.results || []
}

export type Collega = { id: number; name: string; extension: string; available: boolean }

export async function colleghi(server: string): Promise<Collega[]> {
  const r = controlla(await rpc<Esito & { agents: Collega[] }>(server, '/ai_telemarketing/voice/agents'))
  return r.agents || []
}

export type Preferenze = {
  record_calls: boolean
  inbound_ring: boolean
  extension: string
  direct_number: string
  /** La linea diretta squilla anche fuori dagli orari d'ufficio (VOIP AI 17.0.2.55). Assente sui server vecchi. */
  direct_always?: boolean
}

export async function preferenze(
  server: string,
  modifiche: Partial<Pick<Preferenze, 'inbound_ring' | 'record_calls' | 'direct_always'>> = {},
): Promise<Preferenze> {
  return controlla(await rpc<Esito & Preferenze>(server, '/ai_telemarketing/voice/preferences', modifiche))
}

export type VoceRegistro = {
  id: number
  create_date: string
  direction: 'inbound' | 'outbound'
  caller_number: string | false
  partner_id: [number, string] | false
  duration: number
  status: string
  handled_by: 'ai' | 'human'
  /** Il collega che ha fatto o ricevuto la chiamata (vuoto se l'ha gestita l'assistente AI). */
  agent_user_id?: [number, string] | false
}

/**
 * Le chiamate, le piu' recenti prima: quelle di questo operatore o, con
 * `tutte`, quelle che l'utente puo' vedere in Odoo (le regole di accesso del
 * server decidono; senza regole sono tutte quelle dell'azienda).
 */
export async function registroChiamate(server: string, uid: number, tutte = false): Promise<VoceRegistro[]> {
  return callKw<VoceRegistro[]>(server, 'ai.telemarketing.call.log', 'search_read', [
    tutte ? [] : [['agent_user_id', '=', uid]],
  ], {
    fields: ['create_date', 'direction', 'caller_number', 'partner_id', 'duration', 'status', 'handled_by', 'agent_user_id'],
    order: 'id desc',
    limit: 80,
  })
}

/** Chi c'e' dall'altra parte della chiamata, letto dai contatti di Odoo. */
export type SchedaContatto = {
  nome: string
  azienda: string
  /** Immagine come data URI, o '' se il contatto (e la sua azienda) non ne hanno. */
  foto: string
}

type RigaPartner = { id: number; name: string; parent_id: [number, string] | false; image_512: string | false }

const schede = new Map<string, Promise<SchedaContatto | null>>()

// Odoo da' agli utenti senza foto un disegno SVG generato: per l'app non e'
// una foto (e React Native non lo disegna). Si usano solo PNG, JPEG e WebP.
function datiFoto(b64: string | false): string {
  if (!b64) {
    return ''
  }
  const tipo = b64.startsWith('/9j/') ? 'jpeg' : b64.startsWith('iVBOR') ? 'png' : b64.startsWith('UklGR') ? 'webp' : ''
  return tipo ? `data:image/${tipo};base64,${b64}` : ''
}

/**
 * Contatto di Odoo con questo numero: nome, azienda e foto (quella della
 * persona, altrimenti quella dell'azienda). Cerca con `phone_mobile_search`,
 * che confronta i numeri normalizzati: «+41 76 571 49 82» salvato in Odoo
 * corrisponde a «+41765714982» del centralino. Una sola richiesta per numero
 * finche' l'app resta aperta; senza risultato o in caso di errore, null.
 */
export function schedaContatto(server: string, numero: string): Promise<SchedaContatto | null> {
  const cifre = numero.replace(/\D/g, '')
  if (cifre.length < 6) {
    return Promise.resolve(null)
  }
  const chiave = `${server}|${cifre}`
  let scheda = schede.get(chiave)
  if (!scheda) {
    scheda = (async () => {
      // 512 pixel: la foto si vede grande, la 128 sarebbe sgranata.
      const campi = ['name', 'parent_id', 'image_512']
      const [p] = await callKw<RigaPartner[]>(server, 'res.partner', 'search_read', [], {
        domain: [['phone_mobile_search', '=', numero]],
        fields: campi,
        limit: 1,
        order: 'is_company asc, id desc',
      })
      if (!p) {
        return null
      }
      let foto = datiFoto(p.image_512)
      if (!foto && p.parent_id) {
        const [azienda] = await callKw<RigaPartner[]>(server, 'res.partner', 'read', [[p.parent_id[0]], ['image_512']])
        foto = datiFoto(azienda?.image_512 || false)
      }
      return { nome: p.name, azienda: p.parent_id ? p.parent_id[1] : '', foto }
    })().catch(() => {
      schede.delete(chiave)
      return null
    })
    schede.set(chiave, scheda)
  }
  return scheda
}

/**
 * Il rapporto dell'app sulla chiamata appena finita (VOIP AI 2.59+): codici SIP,
 * stato ICE, contatori RTP. Senza callId Odoo lo lega all'ultima chiamata
 * dell'utente nelle ultime 2 ore.
 */
export async function diagnosticaChiamata(
  server: string,
  callId: string | null,
  dati: Record<string, unknown>,
): Promise<void> {
  const id = callId && /^\d+$/.test(callId) ? Number(callId) : undefined
  await rpc(server, '/ai_telemarketing/mobile/call_diag', { call_id: id, data: dati })
}
