/**
 * Notifiche push dei messaggi di Odoo (modulo tw_gestable_mobile sul server).
 *
 * iPhone e Android. Su Android lo stesso token Expo porta anche le notifiche di
 * chiamata (src/voip/compitoChiamata.ts): quelle sono solo dati e le gestisce il
 * task; queste hanno titolo e testo e le mostra il sistema, sul canale «default».
 *
 * Il server sceglie a chi mandare (gli stessi che Odoo avvisa nel browser);
 * l'app registra il telefono dopo l'accesso, lo toglie all'uscita, apre la chat
 * toccando la notifica e non mostra il banner della chat che e' gia' aperta.
 */

import { requireOptionalNativeModule } from 'expo'
import * as Application from 'expo-application'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { ErroreOdoo, rpc } from '../odoo/client'
import { segnalaErrore } from '../ui/crash'

type ModuloNotifiche = typeof import('expo-notifications')

/**
 * Caricato solo se il modulo nativo c'e': le app 1.2 e precedenti non lo hanno;
 * un import statico le farebbe chiudere all'avvio. Senza, niente notifiche.
 */
function caricaNotifiche(): ModuloNotifiche | null {
  if (!requireOptionalNativeModule('ExpoPushTokenManager') || !requireOptionalNativeModule('ExpoNotificationsEmitter')) {
    return null
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as ModuloNotifiche
  } catch {
    return null
  }
}

const N: ModuloNotifiche | null = caricaNotifiche()

const CHIAVE_TOKEN = 'gestable.push.token'
const CHIAVE_CHIESTO = 'gestable.push.chiesto'
const ATTESA_TOKEN = 20_000

export type Permesso = 'concesso' | 'negato' | 'da-chiedere' | 'non-disponibile'

/** Cosa contiene una notifica di un messaggio (vedi tw_gestable_mobile, _gestable_push_content). */
export type DatiNotifica = {
  model?: string
  res_id?: number
  message_id?: number
  channel_type?: string
  name?: string
  /** Notifica locale dell'app (es. Tap to Pay): la schermata da aprire. */
  url?: string
  /** «gestable_read»: notifica silenziosa, una chat letta altrove (vedi lette.ts). */
  type?: string
}

export function pushDisponibile(): boolean {
  return !!N
}

export async function permesso(): Promise<Permesso> {
  if (!N) {
    return 'non-disponibile'
  }
  const p = await N.getPermissionsAsync()
  if (p.granted) {
    return 'concesso'
  }
  return p.canAskAgain ? 'da-chiedere' : 'negato'
}

export async function chiediPermesso(): Promise<boolean> {
  if (!N) {
    return false
  }
  await segnaChiesto()
  await canaleAndroid()
  const p = await N.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } })
  return p.granted
}

/**
 * Android: il canale «default», quello che Expo usa quando il server non ne indica
 * uno. Creato qui con importanza alta, cosi' la notifica compare in alto con il
 * suono; se lo creasse Expo sarebbe a importanza normale (solo nella tendina).
 */
async function canaleAndroid(): Promise<void> {
  if (!N || Platform.OS !== 'android') {
    return
  }
  await N.setNotificationChannelAsync('default', {
    name: 'Notifiche',
    importance: N.AndroidImportance.HIGH,
    sound: 'default',
    vibrationPattern: [0, 250, 250, 250],
  }).catch((e: unknown) => segnalaErrore(e, 'notifiche: canale Android'))
}

/** L'invito e' stato visto (anche con «Non ora»): non torna, si attiva da Impostazioni. */
export async function segnaChiesto(): Promise<void> {
  await SecureStore.setItemAsync(CHIAVE_CHIESTO, '1').catch(() => undefined)
}

/** Vero se l'invito alle notifiche e' gia' stato mostrato (non si insiste). */
export async function giaChiesto(): Promise<boolean> {
  return (await SecureStore.getItemAsync(CHIAVE_CHIESTO).catch(() => null)) === '1'
}

/** Il server ha il modulo GestABLE (le notifiche si possono mandare)? */
export async function serverConNotifiche(server: string): Promise<boolean> {
  try {
    await rpc(server, '/gestable/features')
    return true
  } catch (e) {
    if (e instanceof ErroreOdoo && e.tipo === 'modulo') {
      return false
    }
    throw e
  }
}

/** Registra questo telefono sull'utente collegato. Da chiamare a ogni avvio: tiene vivo l'«ultimo segnale». */
export async function registraTelefono(server: string): Promise<boolean> {
  if (!N || (await permesso()) !== 'concesso') {
    return false
  }
  await canaleAndroid()
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId
  // A volte il sistema non consegna il codice (rete, simulatore): non si aspetta per sempre.
  const token = (
    await Promise.race([
      N.getExpoPushTokenAsync(projectId ? { projectId } : undefined),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('push token: nessuna risposta dal sistema')), ATTESA_TOKEN)),
    ])
  ).data
  const r = await rpc<{ status: string; message?: string }>(server, '/gestable/device/register', {
    token,
    platform: Platform.OS,
    label: Device.modelName || Device.deviceName || '',
    app_version: Application.nativeApplicationVersion || '',
    // Questa app toglie le notifiche delle chat lette al computer (lette.ts).
    read_sync: true,
  })
  if (r.status !== 'success') {
    throw new Error(r.message || 'register')
  }
  await SecureStore.setItemAsync(CHIAVE_TOKEN, token).catch(() => undefined)
  return true
}

/** All'uscita: il telefono smette di ricevere i messaggi di quell'utente. */
export async function togliTelefono(server: string): Promise<void> {
  const token = await SecureStore.getItemAsync(CHIAVE_TOKEN).catch(() => null)
  if (!token) {
    return
  }
  try {
    await rpc(server, '/gestable/device/unregister', { token })
  } catch (e) {
    // Server senza modulo o irraggiungibile: Odoo lo spegne da solo dopo 60 giorni.
    if (!(e instanceof ErroreOdoo && e.tipo === 'modulo')) {
      segnalaErrore(e, 'notifiche: uscita')
    }
  }
  await SecureStore.deleteItemAsync(CHIAVE_TOKEN).catch(() => undefined)
}

// ---------------------------------------------------------------- in primo piano

let chatAperta = 0
const ascoltatori = new Set<(dati: DatiNotifica) => void>()

/** La schermata della chat dice quale chat e' aperta: per quella niente banner. */
export function segnaChatAperta(canale: number): () => void {
  chatAperta = canale
  return () => {
    if (chatAperta === canale) {
      chatAperta = 0
    }
  }
}

/** Avvisa la schermata aperta quando arriva un messaggio (per aggiornarsi subito). */
export function quandoArriva(fn: (dati: DatiNotifica) => void): () => void {
  ascoltatori.add(fn)
  return () => {
    ascoltatori.delete(fn)
  }
}

/** Una notizia per le schermate aperte (es. chat letta altrove). */
export function avvisaAscoltatori(d: DatiNotifica): void {
  ascoltatori.forEach((fn) => fn(d))
}

function dati(n: { request: { content: { data?: unknown } } }): DatiNotifica {
  return (n.request.content.data || {}) as DatiNotifica
}

if (N) {
  N.setNotificationHandler({
    handleNotification: async (n) => {
      const d = dati(n)
      if (d.type === 'gestable_read') {
        // Silenziosa: ci pensa il task.
        return { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }
      }
      avvisaAscoltatori(d)
      const stessaChat = d.model === 'discuss.channel' && !!d.res_id && d.res_id === chatAperta
      return { shouldShowBanner: !stessaChat, shouldShowList: !stessaChat, shouldPlaySound: !stessaChat, shouldSetBadge: false }
    },
  })
}

/**
 * Tocco sulla notifica: chiama `apri` con i dati (anche per la notifica che ha
 * aperto l'app da chiusa). Restituisce la funzione per smettere di ascoltare.
 */
export function suTocco(apri: (dati: DatiNotifica) => void): () => void {
  if (!N) {
    return () => undefined
  }
  const ultima = N.getLastNotificationResponse()
  if (ultima) {
    N.clearLastNotificationResponse()
    apri(dati(ultima.notification))
  }
  const sub = N.addNotificationResponseReceivedListener((r) => {
    N.clearLastNotificationResponse()
    apri(dati(r.notification))
  })
  return () => sub.remove()
}
