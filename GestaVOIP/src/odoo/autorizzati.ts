/**
 * Server Odoo autorizzati a usare GestaVOIP.
 *
 * La lista la tiene ticinoWEB nel suo Odoo (modulo tw_app_allowlist, menu
 * «App GestABLE › Server autorizzati») e la pubblica firmata con Ed25519.
 * Qui c'e' solo la chiave pubblica: la firma garantisce che la lista viene da
 * li' e non e' stata cambiata per strada.
 *
 * L'ultima lista valida resta nel portachiavi: se ticinoweb.online non
 * risponde si usa quella, fino alla scadenza scritta dentro (30 giorni).
 */

import { ed25519 } from '@noble/curves/ed25519'
import * as SecureStore from 'expo-secure-store'
import { t, tn } from '../i18n'

const URL_LISTA = 'https://ticinoweb.online/tw_app/allowlist'
const URL_PROVA = 'https://ticinoweb.online/tw_app/gestable/trial'
const CHIAVE_PUBBLICA = 'KJ4KGo4Gyb+817IWRbirytpVoYoiT4/JaPwPjTtHUZo='
const APP = 'gestavoip'
const CACHE = 'gestavoip.server_autorizzati'
const TIMEOUT_MS = 8_000

type Documento = { payload: string; signature: string }
/** until: ultimo giorno valido (AAAA-MM-GG) per prove e abbonamenti; trial: e' una prova gratuita. */
type Voce = { origin: string; apps: string[]; until?: string; trial?: boolean }
type Lista = { v: number; issued: number; expires: number; servers: Voce[] }

/** La licenza di un server, per l'avviso della prova che sta per finire. */
export type Licenza = { prova: boolean; fino: string | null }

/** Esito della richiesta di prova: ok, gia' attivo, prova gia' usata, scaduto, indirizzo non valido, non e' un Odoo. */
export type EsitoProva = 'ok' | 'active' | 'trial_used' | 'expired' | 'invalid' | 'not_odoo' | 'busy' | 'rete'

export type Esito = 'autorizzato' | 'non-autorizzato' | 'non-verificabile'

function byte(base64: string): Uint8Array {
  const testo = atob(base64)
  const out = new Uint8Array(testo.length)
  for (let i = 0; i < testo.length; i += 1) {
    out[i] = testo.charCodeAt(i)
  }
  return out
}

/** L'origine come la scrive la lista: schema e host minuscoli, senza porta standard. */
export function origineDi(indirizzo: string): string {
  const m = /^(https?):\/\/([^/?#:]+)(?::(\d+))?/i.exec(indirizzo.trim())
  if (!m) {
    return ''
  }
  const schema = m[1].toLowerCase()
  const host = m[2].toLowerCase().replace(/\.$/, '')
  const porta = m[3] && !((schema === 'https' && m[3] === '443') || (schema === 'http' && m[3] === '80')) ? `:${m[3]}` : ''
  return `${schema}://${host}${porta}`
}

/** La lista, solo se la firma e' giusta e non e' scaduta. */
function leggi(doc: Documento | null): Lista | null {
  if (!doc?.payload || !doc.signature) {
    return null
  }
  try {
    const dati = byte(doc.payload)
    if (!ed25519.verify(byte(doc.signature), dati, byte(CHIAVE_PUBBLICA))) {
      return null
    }
    // UTF-8 senza TextDecoder, che il motore JavaScript del telefono puo' non avere.
    const testo = decodeURIComponent(Array.from(dati, (b) => `%${b.toString(16).padStart(2, '0')}`).join(''))
    const lista = JSON.parse(testo) as Lista
    if (lista.v !== 1 || !Array.isArray(lista.servers) || lista.expires * 1000 < Date.now()) {
      return null
    }
    return lista
  } catch {
    return null
  }
}

async function scarica(): Promise<Documento | null> {
  const controllo = new AbortController()
  const timer = setTimeout(() => controllo.abort(), TIMEOUT_MS)
  try {
    const r = await fetch(URL_LISTA, { signal: controllo.signal, headers: { Accept: 'application/json' } })
    return r.ok ? ((await r.json()) as Documento) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function listaValida(): Promise<Lista | null> {
  const nuovo = await scarica()
  const fresca = leggi(nuovo)
  if (fresca && nuovo) {
    await SecureStore.setItemAsync(CACHE, JSON.stringify(nuovo)).catch(() => undefined)
    return fresca
  }
  // ticinoweb.online non risponde (o risposta non valida): l'ultima buona.
  try {
    return leggi(JSON.parse((await SecureStore.getItemAsync(CACHE)) || 'null') as Documento | null)
  } catch {
    return null
  }
}

/** Oggi in AAAA-MM-GG, nel fuso del telefono. */
function oggi(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** La voce valida di questo server: c'e', ha l'app e non e' oltre la data della licenza. */
function voceDi(lista: Lista, origine: string): Voce | undefined {
  return lista.servers.find((s) => s.origin === origine && s.apps.includes(APP) && (!s.until || s.until >= oggi()))
}

/**
 * Questo server puo' usare GestaVOIP?
 *
 * «non-verificabile» solo se non c'e' ne' una lista scaricabile ne' una
 * valida in memoria (primo avvio senza internet, o piu' di 30 giorni senza
 * raggiungere ticinoweb.online).
 */
export async function verificaServer(server: string): Promise<Esito> {
  const origine = origineDi(server)
  // Nelle build di sviluppo i server di prova sul Mac (Docker) passano.
  if (__DEV__ && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origine)) {
    return 'autorizzato'
  }
  const lista = await listaValida()
  if (!lista) {
    return 'non-verificabile'
  }
  return voceDi(lista, origine) ? 'autorizzato' : 'non-autorizzato'
}

/** Prova o abbonamento e fino a quando, dall'ultima lista valida (senza scaricarla di nuovo). */
export async function licenzaServer(server: string): Promise<Licenza | null> {
  try {
    const lista = leggi(JSON.parse((await SecureStore.getItemAsync(CACHE)) || 'null') as Documento | null)
    const voce = lista ? voceDi(lista, origineDi(server)) : undefined
    return voce ? { prova: !!voce.trial, fino: voce.until ?? null } : null
  } catch {
    return null
  }
}

/** Apre la prova gratuita di 30 giorni per questo Odoo (una volta sola per indirizzo). */
export async function chiediProva(server: string, email: string, lingua: string): Promise<EsitoProva> {
  const controllo = new AbortController()
  const timer = setTimeout(() => controllo.abort(), 20_000)
  try {
    const r = await fetch(URL_PROVA, {
      method: 'POST',
      signal: controllo.signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ odoo: origineDi(server), email: email.trim(), lang: lingua }),
    })
    const dati = (await r.json()) as { status?: EsitoProva }
    return dati.status ?? 'rete'
  } catch {
    return 'rete'
  } finally {
    clearTimeout(timer)
  }
}

const CHIAVE_AVVISO = 'gestavoip.avviso_prova'

/**
 * Il testo dell'avviso della prova che finisce (ultimi 7 giorni), al massimo una volta al giorno.
 * Niente prezzi ne' link d'acquisto nell'app: il cliente li riceve per email.
 */
export async function avvisoProva(server: string): Promise<string | null> {
  const licenza = await licenzaServer(server)
  if (!licenza?.prova || !licenza.fino) {
    return null
  }
  const giorni = Math.round((Date.parse(`${licenza.fino}T00:00:00`) - Date.parse(`${oggi()}T00:00:00`)) / 86_400_000)
  if (giorni > 7 || giorni < 0) {
    return null
  }
  if ((await SecureStore.getItemAsync(CHIAVE_AVVISO).catch(() => null)) === oggi()) {
    return null
  }
  await SecureStore.setItemAsync(CHIAVE_AVVISO, oggi()).catch(() => undefined)
  return giorni === 0 ? t('accesso.provaFinisceOggi') : tn('accesso.provaFinisce', giorni)
}

/** Messaggi per l'utente, nella lingua dell'app al momento della chiamata. */
export function messaggioNonAutorizzato(): string {
  return t('accesso.nonAutorizzato')
}

export function messaggioNonVerificabile(): string {
  return t('accesso.nonVerificabile')
}
