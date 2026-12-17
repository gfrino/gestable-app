/**
 * Il collegamento SIP con Asterisk: JsSIP (la stessa versione del softphone di
 * Odoo, sip_engine.js di VOIP AI) sopra react-native-webrtc.
 *
 * Il telefono si collega a wss://<dominio di Odoo>/voipai/ws con l'account
 * dell'utente (u<id>, /ai_telemarketing/mobile/sip); l'audio va dal telefono
 * direttamente ad Asterisk (DTLS-SRTP, ICE), poi alla linea VoipTel.
 *
 * Qui c'e' solo il trasporto: chi squilla, CallKit/ConnectionService e lo stato
 * mostrato sono in telefono.ts.
 */

import * as Application from 'expo-application'
import { Platform } from 'react-native'
import { registerGlobals } from 'react-native-webrtc'
import { t } from '../i18n'

// JsSIP usa le API WebRTC del browser (RTCPeerConnection, getUserMedia): su
// React Native le da' react-native-webrtc. Va fatto prima di caricare JsSIP.
registerGlobals()

// eslint-disable-next-line @typescript-eslint/no-require-imports
const JsSIP = require('jssip') as typeof import('jssip')
type UA = import('jssip').UA
export type SessioneSip = import('jssip').RTCSession

JsSIP.debug.disable()

/** L'account SIP dell'utente, come lo da' Odoo (/ai_telemarketing/mobile/sip). */
export type ContoSip = {
  ws_url: string
  uri: string
  username: string
  password: string
  display_name: string
  /** Le chiamate in uscita di questo utente passano da Asterisk (linea VoipTel). */
  outbound: boolean
}

/** Una chiamata arrivata da Asterisk (INVITE). */
export type InvitoSip = {
  sessione: SessioneSip
  numero: string
  nome: string
  /** Header X-VoipAI-Log: il registro della chiamata in Odoo, lo stesso call_id della notifica. */
  logId: string | null
}

type Ascoltatori = {
  registrato: () => void
  nonRegistrato: (motivo: string) => void
  invito: (invito: InvitoSip) => void
}

// Nessun server STUN/TURN, come il softphone di Odoo: Asterisk ha l'indirizzo
// pubblico e impara quello del telefono dai controlli ICE.
const PC_CONFIG = { iceServers: [] }
const AUDIO = { audio: true, video: false }

/** Quanto si aspetta al massimo la raccolta dei candidati ICE prima di mandare l'SDP. */
const ATTESA_ICE_MS = 3000

/**
 * Asterisk non conosce il «trickle ICE»: i candidati devono essere gia' nell'SDP
 * dell'INVITE (o della risposta). Su Android, senza STUN, react-native-webrtc
 * finisce la raccolta in pochi millisecondi: l'evento «complete» puo' arrivare
 * prima che setLocalDescription() risponda, e quella risposta riscrive
 * localDescription con l'SDP senza candidati. JsSIP vede «complete» e manda
 * quell'SDP: Asterisk risponde senza ICE e il telefono chiude con 488 (nessun
 * audio). Qui si tengono i candidati arrivati, si aspetta la fine della
 * raccolta e, se l'SDP ne e' rimasto senza, li si rimette dentro.
 */
function preparaIce(pc: RTCPeerConnection) {
  const marcato = pc as RTCPeerConnection & { __gestableIce?: boolean }
  if (marcato.__gestableIce) {
    return
  }
  marcato.__gestableIce = true
  const candidati: string[] = []
  pc.addEventListener('icecandidate', (ev: RTCPeerConnectionIceEvent) => {
    const c = ev.candidate?.candidate
    if (c && !candidati.includes(c)) {
      candidati.push(c)
    }
  })
  const fineRaccolta = () =>
    new Promise<void>((resolve) => {
      if (pc.iceGatheringState === 'complete') {
        resolve()
        return
      }
      const timer = setTimeout(fatto, ATTESA_ICE_MS)
      function fatto() {
        clearTimeout(timer)
        pc.removeEventListener('icegatheringstatechange', cambio)
        resolve()
      }
      function cambio() {
        if (pc.iceGatheringState === 'complete') {
          fatto()
        }
      }
      pc.addEventListener('icegatheringstatechange', cambio)
    })
  const originale = pc.setLocalDescription.bind(pc)
  pc.setLocalDescription = (async (desc?: RTCSessionDescriptionInit) => {
    await originale(desc as RTCSessionDescriptionInit)
    await fineRaccolta()
    const attuale = pc.localDescription
    if (!attuale?.sdp || /^a=candidate:/m.test(attuale.sdp) || !candidati.length) {
      return
    }
    const fine = attuale.sdp.endsWith('\r\n') ? '' : '\r\n'
    const righe = candidati.map((c) => `${c.startsWith('a=') ? c : `a=${c}`}\r\n`).join('')
    const sdp = `${attuale.sdp}${fine}${righe}a=end-of-candidates\r\n`
    ;(pc as unknown as { localDescription: RTCSessionDescriptionInit }).localDescription =
      new RTCSessionDescription({ type: attuale.type, sdp })
  }) as typeof pc.setLocalDescription
}

/** Perche' una chiamata non e' partita o una registrazione e' fallita, in parole semplici. */
export function motivoSip(causa: string | null | undefined): string {
  const chiavi: Record<string, string> = {
    Busy: 'telefono.sip.occupato',
    Rejected: 'telefono.sip.rifiutata',
    Unavailable: 'telefono.sip.nonRaggiungibile',
    'Not Found': 'telefono.sip.inesistente',
    'Address Incomplete': 'telefono.sip.incompleto',
    'Incompatible SDP': 'telefono.sip.audioIncompatibile',
    'Authentication Error': 'telefono.sip.autenticazione',
    'Connection Error': 'telefono.sip.collegamento',
    'Request Timeout': 'telefono.sip.nonRisponde',
    'No Answer': 'telefono.sip.nessunaRisposta',
    'User Denied Media Access': 'telefono.sip.microfono',
  }
  const chiave = causa ? chiavi[causa] : undefined
  return chiave ? t(chiave as never) : t('telefono.sip.nonRiuscita', { causa: causa || '?' })
}

export class MotoreSip {
  private ua: UA | null = null
  private fermato = false

  /**
   * `ricevi` false («non disponibile»): ci si collega ad Asterisk solo per
   * chiamare, senza registrarsi, e il centralino non manda chiamate.
   */
  constructor(
    readonly conto: ContoSip,
    private readonly dispositivo: string,
    readonly ricevi: boolean,
    private readonly su: Ascoltatori,
  ) {}

  get host(): string {
    return this.conto.uri.split('@')[1] || ''
  }

  /** Pronto per chiamare (e, se `ricevi`, per ricevere). */
  registrato(): boolean {
    return this.ricevi ? !!this.ua?.isRegistered() : !!this.ua?.isConnected()
  }

  avvia() {
    if (this.ua) {
      if (this.ricevi && !this.ua.isRegistered()) {
        this.ua.register()
      }
      return
    }
    this.fermato = false
    const versione = Application.nativeApplicationVersion || ''
    const ua = new JsSIP.UA({
      sockets: [new JsSIP.WebSocketInterface(this.conto.ws_url)],
      uri: this.conto.uri,
      authorization_user: this.conto.username,
      password: this.conto.password,
      display_name: this.conto.display_name,
      register: this.ricevi,
      register_expires: 300,
      session_timers: false,
      user_agent: `GestABLE ${Platform.OS} ${versione}`.trim(),
      connection_recovery_min_interval: 2,
      connection_recovery_max_interval: 30,
    })
    // Asterisk sa quale telefono si e' appena svegliato per una notifica.
    ua.registrator().setExtraHeaders([`X-VoipAI-Device: ${this.dispositivo}`])
    ua.on('registered', () => this.su.registrato())
    ua.on('connected', () => {
      if (!this.ricevi) {
        this.su.registrato()
      }
    })
    ua.on('unregistered', () => {
      if (!this.fermato) {
        this.su.nonRegistrato('')
      }
    })
    ua.on('registrationFailed', (e) => this.su.nonRegistrato(motivoSip(e.cause)))
    ua.on('disconnected', () => {
      if (!this.fermato) {
        this.su.nonRegistrato(motivoSip('Connection Error'))
      }
    })
    ua.on('newRTCSession', (e) => {
      if (e.originator !== 'remote') {
        return
      }
      const chi = e.session.remote_identity
      const numero = chi?.uri?.user || ''
      const nome = chi?.display_name || ''
      this.su.invito({
        sessione: e.session,
        numero,
        nome: nome && nome !== numero ? nome : '',
        logId: e.request.getHeader('X-VoipAI-Log') || null,
      })
    })
    this.ua = ua
    ua.start()
  }

  /** Registrato entro `ms` millisecondi? Avvia la registrazione se serve. */
  async pronto(ms: number): Promise<boolean> {
    if (this.registrato()) {
      return true
    }
    this.avvia()
    const ua = this.ua
    if (!ua) {
      return false
    }
    const evento = this.ricevi ? 'registered' : 'connected'
    return new Promise((fatto) => {
      const fine = (esito: boolean) => {
        clearTimeout(timer)
        ua.off(evento, si)
        fatto(esito)
      }
      const si = () => fine(true)
      const timer = setTimeout(() => fine(this.registrato()), ms)
      ua.on(evento, si)
    })
  }

  /** Chiamata in uscita: `res` e' la scheda di Odoo da cui parte («crm.lead,12»). */
  chiama(numero: string, res?: { model: string; id: number }): SessioneSip {
    if (!this.ua || !this.registrato()) {
      throw new Error(t('telefono.sip.nonCollegato'))
    }
    const extraHeaders = res ? [`X-VoipAI-Res: ${res.model},${res.id}`] : []
    return this.ua.call(`sip:${numero}@${this.host}`, {
      mediaConstraints: AUDIO,
      extraHeaders,
      pcConfig: PC_CONFIG,
      // Le definizioni di JsSIP descrivono male eventHandlers: e' { evento: funzione }.
      eventHandlers: {
        peerconnection: (e: { peerconnection: RTCPeerConnection }) => preparaIce(e.peerconnection),
      } as never,
    })
  }

  rispondi(sessione: SessioneSip) {
    if (sessione.connection) {
      preparaIce(sessione.connection)
    } else {
      sessione.once('peerconnection', (e: { peerconnection: RTCPeerConnection }) => preparaIce(e.peerconnection))
    }
    sessione.answer({ mediaConstraints: AUDIO, pcConfig: PC_CONFIG })
  }

  /**
   * Toni DTMF (menu vocali). Nel flusso audio (RFC 2833) come il softphone di
   * Odoo quando WebRTC lo permette; altrimenti con SIP INFO, che Asterisk accetta.
   */
  toni(sessione: SessioneSip, cifre: string) {
    const nelFlusso = !!sessione.connection?.getSenders?.().some((s) => !!(s as { dtmf?: unknown }).dtmf)
    const via = JsSIP.C.DTMF_TRANSPORT
    sessione.sendDTMF(cifre, { transportType: nelFlusso ? via.RFC2833 : via.INFO })
  }

  /**
   * Trasferimento cieco a un collega: REFER verso «xfer<utente>». Asterisk porta
   * chi e' dall'altra parte da lui (VOIP AI 17.0.2.63+) e chiude questa chiamata.
   * Si risolve quando Asterisk accetta (202), altrimenti errore.
   */
  trasferisci(sessione: SessioneSip, utente: number): Promise<void> {
    return new Promise((fatto, errore) => {
      let finito = false
      const fine = (e?: Error) => {
        if (finito) {
          return
        }
        finito = true
        clearTimeout(timer)
        if (e) {
          errore(e)
        } else {
          fatto()
        }
      }
      const timer = setTimeout(() => fine(new Error(motivoSip('Request Timeout'))), 10_000)
      sessione.refer(`sip:xfer${utente}@${this.host}`, {
        // Le definizioni di JsSIP descrivono male eventHandlers: e' { evento: funzione }.
        eventHandlers: {
          requestSucceeded: () => fine(),
          requestFailed: (e: { cause?: string }) => fine(new Error(motivoSip(e?.cause))),
          failed: (e: { cause?: string }) => fine(new Error(motivoSip(e?.cause))),
        } as never,
      })
    })
  }

  /** Toglie la registrazione e chiude il collegamento (stop() di JsSIP manda prima l'UNREGISTER). */
  ferma() {
    this.fermato = true
    try {
      this.ua?.stop()
    } catch {
      // gia' fermo
    }
    this.ua = null
  }
}
