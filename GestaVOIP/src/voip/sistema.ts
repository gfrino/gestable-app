/**
 * Le chiamate come le vede il sistema: CallKit su iPhone, ConnectionService su
 * Android (react-native-callkeep, modo «self-managed»).
 *
 * Squillo e schermata della chiamata in arrivo li fa il sistema (iPhone) o la
 * notifica a tutto schermo del modulo gestable-nativo (Android): l'app non ne
 * disegna un'altra sopra. Anche le chiamate in uscita passano da qui, cosi' il
 * sistema da' l'audio all'app, mostra la chiamata sullo schermo bloccato e la
 * mette nei Recenti.
 *
 * Ogni chiamata in arrivo ha una UUID ricavata dal suo call_id (il registro in
 * Odoo): notifica e INVITE SIP della stessa chiamata hanno la stessa UUID e il
 * sistema non mostra mai due chiamate. La stessa formula e' in
 * plugins/chiamate-voip-ios.js (ChiamateVoip.uuid).
 */

import * as Crypto from 'expo-crypto'
import { Platform } from 'react-native'
import RNCallKeep, { type AudioRoute, type EventsPayload, type Events } from 'react-native-callkeep'
import { RTCAudioSession } from 'react-native-webrtc'
import { t } from '../i18n'
import { segnalaErrore } from '../ui/crash'

/** UUID della chiamata dal call_id: SHA-256 di «voipai:<call_id>», versione 5. */
export async function uuidChiamata(callId: string): Promise<string> {
  const h = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `voipai:${callId}`)
  const b = h.slice(0, 32).split('')
  b[12] = '5'
  b[16] = ((parseInt(b[16], 16) & 0x3) | 0x8).toString(16)
  const x = b.join('').toLowerCase()
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`
}

export function uuidNuova(): string {
  return Crypto.randomUUID().toLowerCase()
}

let pronto: Promise<void> | null = null

/**
 * Impostazioni di CallKit su iPhone: le stesse di ChiamateVoip.swift, piu' audioSession.
 * CallKeep, quando una chiamata parte o si risponde, imposta la sessione audio di iOS con
 * queste impostazioni; senza «mode» usa Default, che non e' fatta per la voce in chiamata
 * (chi ascoltava sentiva la voce «strozzata»). VoiceChat e' la modalita' per il VoIP:
 * elaborazione della voce di Apple, microfono giusto e scelta «Modalita' microfono».
 */
const IOS = {
  appName: 'GestABLE',
  supportsVideo: false,
  maximumCallGroups: '1',
  maximumCallsPerCallGroup: '1',
  includesCallsInRecents: true,
  handleType: 'number',
  audioSession: { mode: 'AVAudioSessionModeVoiceChat' },
}

/** Una volta per avvio, prima di mostrare o avviare chiamate (anche dal task in background). */
export function preparaSistema(): Promise<void> {
  if (!pronto) {
    // Su iPhone il setup l'ha gia' fatto il codice nativo (ChiamateVoip.swift) e CallKeep ignora
    // questo; setSettings invece riscrive le impostazioni salvate, che CallKeep rilegge a ogni
    // chiamata (sessione audio).
    if (Platform.OS === 'ios') {
      RNCallKeep.setSettings({ ios: IOS } as never)
    }
    pronto = RNCallKeep.setup({
      ios: IOS,
      android: {
        alertTitle: t('telefono.permessoTitolo'),
        alertDescription: t('telefono.permessoTesto'),
        cancelButton: t('comune.annulla'),
        okButton: t('telefono.ok'),
        additionalPermissions: [],
        selfManaged: true,
        foregroundService: {
          channelId: 'chiamata_in_corso',
          channelName: t('telefono.canaleInCorso'),
          notificationTitle: t('telefono.notificaInCorso'),
          notificationIcon: 'ic_launcher',
          // Solo «phoneCall» mentre squilla: il microfono lo aggiunge il modulo
          // gestable-nativo dopo la risposta (Android lo vieta dal secondo piano).
          foregroundServiceType: 4,
        },
      },
    })
      .then(() => {
        if (Platform.OS === 'android') {
          RNCallKeep.setAvailable(true)
        }
      })
      .catch((e) => {
        pronto = null
        segnalaErrore(e, 'CallKeep setup')
      })
  }
  return pronto
}

export function mostraInArrivo(uuid: string, numero: string, nome: string) {
  RNCallKeep.displayIncomingCall(uuid, numero || '?', nome || numero, 'number', false)
}

export function avviaInUscita(uuid: string, numero: string, nome: string) {
  RNCallKeep.startCall(uuid, numero, nome || numero, 'number', false)
}

/** La chiamata e' collegata (audio in corso). */
export function collegata(uuid: string, uscita: boolean) {
  if (Platform.OS === 'ios') {
    if (uscita) {
      RNCallKeep.reportConnectedOutgoingCallWithUUID(uuid)
    }
  } else {
    RNCallKeep.setCurrentCallActive(uuid)
  }
}

export const FINE = { fallita: 1, chiusaDallAltro: 2, senzaRisposta: 3, rispostoAltrove: 4 } as const

/** Chiusa dall'altra parte o dal centralino: il sistema la toglie senza chiedere nulla. */
export function chiusa(uuid: string, motivo: number) {
  RNCallKeep.reportEndCallWithUUID(uuid, motivo)
}

/** Chiusa da qui (tasto dell'app): il sistema la chiude e manda endCall. */
export function chiudi(uuid: string) {
  RNCallKeep.endCall(uuid)
}

export function rispondi(uuid: string) {
  RNCallKeep.answerIncomingCall(uuid)
}

export function muto(uuid: string, si: boolean) {
  RNCallKeep.setMutedCall(uuid, si)
}

export function attesa(uuid: string, si: boolean) {
  RNCallKeep.setOnHold(uuid, si)
}

/**
 * iPhone: la pausa e' solo dell'app (SIP), non di CallKit. Con la chiamata in pausa
 * su CallKit iOS spegne l'audio della chiamata e alla ripresa WebRTC non lo riaccende:
 * l'iPhone non mandava piu' voce (traccia di Asterisk del 12.12.2026, linea Twilio).
 * Senza il tasto di pausa sulla schermata di iOS l'audio resta acceso per tutta la chiamata.
 */
export function senzaAttesaDiSistema(uuid: string, nome: string, numero: string) {
  if (Platform.OS === 'ios') {
    RNCallKeep.updateDisplay(uuid, nome || numero, numero, { ios: { supportsHolding: false } })
  }
}

// ---------------------------------------------------------------- audio

export type UscitaAudio = { nome: string; tipo: 'vivavoce' | 'telefono' | 'bluetooth' | 'cuffie'; scelta: boolean }

function tipoAudio(r: AudioRoute): UscitaAudio['tipo'] {
  const x = `${r.type} ${r.name}`.toLowerCase()
  if (x.includes('speaker')) {
    return 'vivavoce'
  }
  if (x.includes('bluetooth')) {
    return 'bluetooth'
  }
  if (x.includes('headset') || x.includes('headphone') || x.includes('usb')) {
    return 'cuffie'
  }
  return 'telefono'
}

export async function usciteAudio(): Promise<UscitaAudio[]> {
  try {
    const r = await RNCallKeep.getAudioRoutes()
    return (r || []).map((x) => ({ nome: x.name, tipo: tipoAudio(x), scelta: !!x.selected }))
  } catch {
    return []
  }
}

export async function scegliUscita(uuid: string, u: UscitaAudio) {
  await RNCallKeep.setAudioRoute(uuid, u.nome)
}

// ---------------------------------------------------------------- eventi

export type Gestori = {
  [E in Events]?: (dati: EventsPayload[E]) => void
}

/**
 * Ascolta gli eventi del sistema. Gli eventi arrivati prima che il JavaScript
 * partisse (risposta da CallKit con l'app chiusa) si consegnano subito, in ordine.
 */
export function ascoltaSistema(gestori: Gestori): () => void {
  const sub = (Object.keys(gestori) as Events[]).map((nome) =>
    RNCallKeep.addEventListener(nome, ((dati: unknown) => (gestori[nome] as ((d: unknown) => void) | undefined)?.(dati)) as never),
  )
  if (Platform.OS === 'ios') {
    // CallKit attiva l'audio solo quando la chiamata e' davvero sua: WebRTC deve saperlo.
    sub.push(RNCallKeep.addEventListener('didActivateAudioSession', () => RTCAudioSession.audioSessionDidActivate()))
    sub.push(RNCallKeep.addEventListener('didDeactivateAudioSession', () => RTCAudioSession.audioSessionDidDeactivate()))
  }
  // Gli eventi in attesa arrivano due volte (getInitialEvents e didLoadWithEvents): uno solo conta.
  const consegnati = new Set<string>()
  const consegna = (eventi: { name: string; data: unknown }[] | undefined) => {
    for (const e of eventi || []) {
      const chiave = `${e.name}:${JSON.stringify(e.data ?? null)}`
      if (consegnati.has(chiave)) {
        continue
      }
      consegnati.add(chiave)
      const nome = (Object.keys(NOMI) as Events[]).find((k) => NOMI[k] === e.name)
      if (!nome) {
        continue
      }
      if (Platform.OS === 'ios' && nome === 'didActivateAudioSession') {
        RTCAudioSession.audioSessionDidActivate()
      }
      ;(gestori[nome] as ((d: unknown) => void) | undefined)?.(e.data)
    }
  }
  sub.push(RNCallKeep.addEventListener('didLoadWithEvents', ((eventi: unknown) => consegna(eventi as never)) as never))
  RNCallKeep.getInitialEvents()
    .then((eventi) => {
      RNCallKeep.clearInitialEvents()
      consegna(eventi as never)
    })
    .catch(() => undefined)
  return () => sub.forEach((s) => s.remove())
}

const NOMI: Record<Events, string> = {
  didReceiveStartCallAction: 'RNCallKeepDidReceiveStartCallAction',
  answerCall: 'RNCallKeepPerformAnswerCallAction',
  endCall: 'RNCallKeepPerformEndCallAction',
  didActivateAudioSession: 'RNCallKeepDidActivateAudioSession',
  didDeactivateAudioSession: 'RNCallKeepDidDeactivateAudioSession',
  didDisplayIncomingCall: 'RNCallKeepDidDisplayIncomingCall',
  didPerformSetMutedCallAction: 'RNCallKeepDidPerformSetMutedCallAction',
  didToggleHoldCallAction: 'RNCallKeepDidToggleHoldAction',
  didChangeAudioRoute: 'RNCallKeepDidChangeAudioRoute',
  didPerformDTMFAction: 'RNCallKeepDidPerformDTMFAction',
  showIncomingCallUi: 'RNCallKeepShowIncomingCallUi',
  silenceIncomingCall: 'RNCallKeepOnSilenceIncomingCall',
  createIncomingConnectionFailed: 'RNCallKeepOnIncomingConnectionFailed',
  startCallFailed: 'RNCallKeepStartCallFailed',
  checkReachability: 'RNCallKeepCheckReachability',
  didResetProvider: 'RNCallKeepProviderReset',
  didLoadWithEvents: 'RNCallKeepDidLoadWithEvents',
  onHasActiveCall: 'RNCallKeepHasActiveCall',
}
