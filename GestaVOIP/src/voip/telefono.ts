/**
 * Il telefono: SIP su Asterisk (linea VoipTel), chiamate in entrata e in
 * uscita, e soprattutto cosa fare quando qualcosa va storto.
 *
 * Come arriva una chiamata (docs/MOBILE_SIP.md di VOIP AI):
 * 1. Odoo manda la notifica di chiamata (PushKit su iPhone, Expo su Android).
 * 2. Il telefono mostra subito la chiamata (CallKit / notifica a tutto schermo)
 *    e si registra su Asterisk, con l'header X-VoipAI-Device.
 * 3. Appena registrato dice «pronto» (call_ready): Asterisk manda l'INVITE con
 *    X-VoipAI-Log = call_id, e la chiamata gia' sullo schermo si aggancia a lui.
 *    Se l'utente ha gia' risposto, si risponde subito all'INVITE.
 * Con l'app aperta il telefono e' gia' registrato e l'INVITE arriva da solo.
 *
 * Squillo e schermata della chiamata in arrivo NON sono rifatti qui: su iPhone
 * li disegna CallKit, su Android la notifica di chiamata del sistema. Tutti i
 * tasti (rispondi, rifiuta, riaggancia, muto, attesa) passano dal sistema
 * (sistema.ts), cosi' app, schermo bloccato, auricolari e CarPlay restano d'accordo.
 *
 * Trasferimento cieco a un collega: REFER verso Asterisk (trasferisci). Il
 * registro della chiamata lo chiude Asterisk, non il telefono.
 */

import * as SecureStore from 'expo-secure-store'
import { AppState, Linking, Platform, type NativeEventSubscription } from 'react-native'
import { permissions } from 'react-native-webrtc'
import { t } from '../i18n'
import { ErroreOdoo } from '../odoo/client'
import { idDispositivo, type Sessione } from '../odoo/sessione'
import { segnalaErrore } from '../ui/crash'
import * as nativo from '../../modules/gestable-nativo'
import * as api from './api'
import * as diagnostica from './diagnostica'
import { tokenExpo } from './notificheChiamata'
import { MotoreSip, motivoSip, type ContoSip, type InvitoSip, type SessioneSip } from './sip'
import * as sistema from './sistema'
import type { UscitaAudio } from './sistema'

export type { UscitaAudio } from './sistema'

// Attese fra un tentativo e l'altro: crescono, ma non ci si arrende mai.
const ATTESE_MS = [2_000, 5_000, 15_000, 30_000, 60_000]
// Mentre squilla, ogni quanto si chiede a Odoo se un collega ha gia' risposto.
const CONTROLLO_SQUILLO_MS = 4_000
// Dalla notifica all'INVITE: Asterisk fa squillare chi chiama al massimo 12 s
// mentre aspetta i telefoni; oltre, la chiamata e' andata altrove.
const ATTESA_INVITO_MS = 45_000
// Registrazione dopo una notifica: oltre, Asterisk non aspetta piu'.
const ATTESA_REGISTRAZIONE_MS = 10_000
const MOSTRA_FINE_MS = 1_500

export type Registrazione = 'spento' | 'collegamento' | 'pronto' | 'senza-sip' | 'guasto'

export type Fase = 'composizione' | 'squillo' | 'in-arrivo' | 'collegamento' | 'connessa' | 'riconnessione' | 'finita'

export type Chiamata = {
  direzione: 'uscita' | 'entrata'
  numero: string
  nome: string
  /** Il registro della chiamata in Odoo (call_id della notifica, X-VoipAI-Log). */
  logId: string | null
  /** La chiamata per il sistema (CallKit / ConnectionService). */
  uuid: string
  fase: Fase
  inizio: number | null
  muto: boolean
  attesa: boolean
  /** Avvisi sulla linea in questo momento (rete debole). */
  avvisi: string[]
  /** Perche' la chiamata non e' riuscita, in parole semplici. */
  errore?: string
  /** Passata a questo collega (trasferimento): la chiamata qui finisce. */
  trasferitaA?: string
}

export type StatoTelefono = {
  registrazione: Registrazione
  /** Il perche' del guasto, gia' in parole semplici. */
  motivo: string
  /** Tentativo di registrazione fallito (0 = nessuno): il testo lo compone la UI nella lingua scelta. */
  tentativo: number
  /** Il server Odoo si sta riavviando (502/503/504): si riprova da soli, non e' un guasto vero. */
  occupato: boolean
  disponibile: boolean
  chiamata: Chiamata | null
  /** Uscite audio possibili durante la chiamata (telefono, vivavoce, Bluetooth). */
  audio: UscitaAudio[]
  /** Impostazione di questo telefono: le chiamate fatte dall'app escono dalla linea del cellulare, non da GestABLE. */
  lineaCellulare: boolean
  /** L'utente puo' chiamare verso l'esterno con GestABLE. */
  uscita: boolean
  /** Chi fornisce la linea dell'utente: decide il marchio «Powered by». */
  operatore: api.Operatore
  /** Android 14+: la chiamata in arrivo puo' accendere lo schermo (permesso «schermo intero»). */
  schermoIntero: boolean
}

type Ascoltatore = (stato: StatoTelefono) => void

const STATO_INIZIALE: StatoTelefono = {
  registrazione: 'spento',
  motivo: '',
  tentativo: 0,
  occupato: false,
  disponibile: true,
  chiamata: null,
  audio: [],
  lineaCellulare: false,
  uscita: true,
  schermoIntero: true,
  operatore: 'voiptel',
}

/** Notifica di chiamata (PushKit o Expo), come la manda Odoo. */
export type DatiNotifica = {
  type?: string
  call_id?: string
  caller?: string
  caller_name?: string
  expires?: number | string
}

/** La chiamata in corso, con quello che serve solo qui. */
type Corrente = {
  uuid: string
  callId: string | null
  direzione: 'uscita' | 'entrata'
  sessione: SessioneSip | null
  /** L'utente ha risposto (anche prima che arrivasse l'INVITE). */
  risposta: boolean
  chiusa: boolean
  attesaInvito: ReturnType<typeof setTimeout> | null
  controlloSquillo: ReturnType<typeof setInterval> | null
  /** Pausa o ripresa chiesta mentre JsSIP non poteva ancora mandare il re-INVITE. */
  riprovaAttesa?: ReturnType<typeof setTimeout> | null
  /** Codici e contatori dell'audio, mandati a Odoo a fine chiamata. */
  diag?: diagnostica.Diagnostica
}

const CHIAVE_LINEA = 'gestavoip.lineaCellulare'
// L'ultimo operatore letto: il marchio giusto anche prima che Odoo risponda.
const CHIAVE_OPERATORE = 'gestavoip.operatore'
const CHIAVE_DISPONIBILE = 'gestavoip.disponibile'
// Copia dell'account SIP: la password resta solo nel portachiavi del telefono.
// Serve quando una notifica sveglia il telefono e Odoo non risponde subito.
const CHIAVE_SIP = 'gestavoip.sip'

/** Un interno di un collega (poche cifre): in SIP non si chiama ancora. */
function eInterno(numero: string): boolean {
  return numero.replace(/\D/g, '').length < 6 && !numero.startsWith('+')
}

function scaduta(d: DatiNotifica): boolean {
  const s = Number(d.expires || 0)
  return s > 0 && s < Date.now() / 1000
}

export class Telefono {
  private sessione: Sessione | null = null
  private dispositivo = ''
  private stato: StatoTelefono = STATO_INIZIALE
  private ascoltatori = new Set<Ascoltatore>()
  private conto: ContoSip | null = null
  private motore: MotoreSip | null = null
  private corrente: Corrente | null = null
  /** Chiamate annullate o rifiutate prima dell'INVITE: l'INVITE in ritardo si rifiuta. */
  private chiuse = new Set<string>()
  /** Chiamate a cui dire «pronto» appena registrati. */
  private daAnnunciare = new Set<string>()
  /**
   * Fino a quando la registrazione su Asterisk resta accesa anche in secondo piano e senza
   * chiamata: dopo una notifica di chiamata (iPhone: anche se l'evento di CallKit col call_id
   * non arriva al JavaScript), cosi' l'INVITE trova il telefono. Prima si cancellava subito.
   */
  private svegliaFino = 0
  private timerSveglia: ReturnType<typeof setTimeout> | null = null
  /** Risposte arrivate dal sistema prima della chiamata (eventi in coda all'avvio). */
  private risposteInAnticipo = new Set<string>()
  private tokenInviato = ''
  private ascolto: (() => void)[] = []
  private appState: NativeEventSubscription | null = null
  private generazione = 0
  private avvio: Promise<void> | null = null
  /** Si risolve quando Odoo (o la copia salvata) ha detto l'account SIP, anche «nessuno». */
  private contoLetto: Promise<void> = new Promise(() => undefined)
  private contoArrivato: () => void = () => undefined
  suSessioneScaduta: (() => void) | null = null

  constructor() {
    this.nuovaAttesaConto()
    Promise.all([
      SecureStore.getItemAsync(CHIAVE_LINEA),
      SecureStore.getItemAsync(CHIAVE_DISPONIBILE),
      SecureStore.getItemAsync(CHIAVE_OPERATORE),
    ])
      .then(([linea, disponibile, operatore]) =>
        this.aggiorna({
          lineaCellulare: linea === '1',
          disponibile: disponibile !== '0',
          operatore: api.operatoreDa(operatore),
        }),
      )
      .catch(() => undefined)
  }

  private nuovaAttesaConto() {
    this.contoLetto = new Promise((fatto) => {
      this.contoArrivato = fatto
    })
  }

  /** Aspetta l'account SIP al massimo `ms` (avvio dalla notifica, prima chiamata). */
  private async attendiConto(ms: number) {
    if (this.conto) {
      return
    }
    await Promise.race([this.contoLetto, new Promise((r) => setTimeout(r, ms))])
  }

  impostaLineaCellulare(valore: boolean) {
    this.aggiorna({ lineaCellulare: valore })
    SecureStore.setItemAsync(CHIAVE_LINEA, valore ? '1' : '0').catch(() => {
      // resta per questa sessione
    })
  }

  /**
   * Chiamata partita da una schermata dell'app (tastierino, contatti, recenti, Odoo): con
   * l'impostazione «Chiama con il cellulare» la fa il telefono con la sua SIM, altrimenti GestABLE.
   * CarPlay, Siri e i Recenti di iOS passano da chiama(): restano su GestABLE.
   */
  async chiamaDaApp(numero: string, nome = '', res?: { model: string; id: number }) {
    if (this.stato.lineaCellulare && !eInterno(numero)) {
      const pulito = numero.replace(/[^\d+*#]/g, '')
      if (pulito) {
        await Linking.openURL(`tel:${pulito}`)
      }
      return
    }
    await this.chiama(numero, nome, res)
  }

  osserva(fn: Ascoltatore): () => void {
    this.ascoltatori.add(fn)
    fn(this.stato)
    return () => {
      this.ascoltatori.delete(fn)
    }
  }

  leggi(): StatoTelefono {
    return this.stato
  }

  private aggiorna(parziale: Partial<StatoTelefono>) {
    this.stato = { ...this.stato, ...parziale }
    this.ascoltatori.forEach((fn) => fn(this.stato))
  }

  private aggiornaChiamata(parziale: Partial<Chiamata> | null) {
    if (parziale === null) {
      this.aggiorna({ chiamata: null, audio: [] })
      return
    }
    if (!this.stato.chiamata) {
      return
    }
    this.aggiorna({ chiamata: { ...this.stato.chiamata, ...parziale } })
  }

  private inPrimoPiano(): boolean {
    return AppState.currentState === 'active'
  }

  // ------------------------------------------------------------------
  // Accensione
  // ------------------------------------------------------------------
  /**
   * Accende il telefono con la sessione. Si chiama dall'app, da CarPlay e dal
   * risveglio per una notifica (anche senza schermata): le chiamate in piu' non fanno nulla.
   */
  avvia(sessione: Sessione): Promise<void> {
    const stessa = this.sessione && this.sessione.server === sessione.server && this.sessione.utente.uid === sessione.utente.uid
    this.sessione = sessione
    if (stessa && this.avvio) {
      return this.avvio
    }
    this.avvio = this.accendi().catch((e) => {
      this.avvio = null
      segnalaErrore(e, 'avvio telefono')
    })
    return this.avvio
  }

  private async accendi() {
    this.dispositivo = await idDispositivo()
    this.ascoltaTutto()
    await sistema.preparaSistema()
    this.aggiorna({ schermoIntero: nativo.schermoInteroConsentito() })
    if (this.inPrimoPiano()) {
      // Il microfono si chiede con l'app davanti, non durante la prima chiamata.
      permissions.request({ name: 'microphone' }).catch(() => false)
    }
    // Non si aspetta: con Odoo che non risponde si riprova all'infinito.
    void this.collega('avvio')
  }

  private ascoltaTutto() {
    if (this.ascolto.length) {
      return
    }
    this.ascolto.push(
      sistema.ascoltaSistema({
        didDisplayIncomingCall: (d) => {
          const dati = d.payload as DatiNotifica | undefined
          // Su iPhone la chiamata della notifica la mostra il codice nativo
          // (ChiamateVoip.swift), anche ad app chiusa: qui arriva con i dati.
          if (dati?.type === 'voipai_call' && d.callUUID) {
            void this.suNotifica(dati, d.callUUID.toLowerCase())
          }
        },
        answerCall: ({ callUUID }) => this.suRisposta(callUUID.toLowerCase()),
        endCall: ({ callUUID }) => this.suChiusuraUtente(callUUID.toLowerCase()),
        didPerformSetMutedCallAction: ({ callUUID, muted }) => this.applicaMuto(callUUID.toLowerCase(), muted),
        didToggleHoldCallAction: ({ callUUID, hold }) => this.applicaAttesa(callUUID.toLowerCase(), hold),
        didPerformDTMFAction: ({ digits }) => this.toni(digits),
        didChangeAudioRoute: () => void this.leggiAudio(),
        showIncomingCallUi: ({ callUUID, handle, name }) => {
          // Android, modo self-managed: la schermata di chiamata in arrivo la mette l'app.
          nativo.mostraChiamataInArrivo(callUUID.toLowerCase(), name || handle, handle)
        },
        silenceIncomingCall: () => nativo.togliChiamataInArrivo(),
        createIncomingConnectionFailed: ({ callUUID }) => {
          // Android non ha potuto mostrare la chiamata (un'altra chiamata del telefono in corso).
          const c = this.corrente
          if (c && c.uuid === callUUID.toLowerCase()) {
            this.rifiutaSip(c, 486)
            this.chiudiCorrente(c, null)
          }
        },
        startCallFailed: ({ callUUID }) => {
          const c = this.corrente
          if (c && c.uuid === callUUID.toLowerCase()) {
            this.terminaSip(c)
            this.chiudiCorrente(c, null, motivoSip('Rejected'))
          }
        },
        didResetProvider: () => {
          // CallKit si e' riavviato: le chiamate che aveva non esistono piu'.
          const c = this.corrente
          if (c) {
            this.terminaSip(c)
            this.chiudiCorrente(c, null)
          }
        },
      }),
    )
    this.ascolto.push(
      nativo.ascolta('onTokenVoip', ({ token }) => void this.registraDispositivo(token)),
      nativo.ascolta('onChiamataChiusa', ({ uuid }) => this.suAnnullata(uuid.toLowerCase(), null)),
      nativo.ascolta('onRifiutaChiamata', ({ uuid }) => this.suChiusuraUtente(uuid.toLowerCase())),
    )
    this.appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        this.aggiorna({ schermoIntero: nativo.schermoInteroConsentito() })
        // Il telefono rimasto in tasca tutta la notte: la registrazione puo'
        // essere morta da ore. Al ritorno in primo piano si ricollega sempre.
        void this.collega('risveglio')
      } else if (s === 'background') {
        this.staccaSeLibero()
      }
    })
  }

  /**
   * Account SIP, registrazione del telefono per le notifiche e, con l'app
   * aperta o una chiamata in arrivo, registrazione su Asterisk.
   */
  private async collega(motivo: string) {
    if (!this.sessione) {
      return
    }
    const mia = ++this.generazione
    if (this.stato.registrazione !== 'pronto') {
      this.aggiorna({ registrazione: 'collegamento', motivo, occupato: false })
    }
    for (let tentativo = 0; mia === this.generazione; tentativo += 1) {
      try {
        const { conto, operatore } = await api.contoSip(this.sessione.server)
        if (mia !== this.generazione) {
          return
        }
        if (operatore !== this.stato.operatore) {
          this.aggiorna({ operatore })
          SecureStore.setItemAsync(CHIAVE_OPERATORE, operatore).catch(() => undefined)
        }
        await this.usaConto(conto)
        break
      } catch (e) {
        if (e instanceof ErroreOdoo && e.tipo === 'sessione') {
          // Qui insistere non serve: serve che l'operatore rientri.
          this.aggiorna({ registrazione: 'guasto', motivo: e.message, tentativo: 0 })
          this.suSessioneScaduta?.()
          return
        }
        // Odoo non risponde: con la copia salvata ci si registra lo stesso.
        if (!this.conto) {
          const salvato = await SecureStore.getItemAsync(CHIAVE_SIP).catch(() => null)
          if (salvato && mia === this.generazione) {
            try {
              await this.usaConto(JSON.parse(salvato) as ContoSip, false)
            } catch {
              // copia illeggibile: si aspetta Odoo
            }
          }
        }
        const occupato = e instanceof ErroreOdoo && e.tipo === 'occupato'
        if (this.stato.registrazione !== 'pronto') {
          const messaggio = e instanceof Error ? e.message : String(e)
          this.aggiorna({ registrazione: 'guasto', motivo: messaggio, tentativo: tentativo + 1, occupato })
        }
        await new Promise((r) => setTimeout(r, ATTESE_MS[Math.min(tentativo, ATTESE_MS.length - 1)]))
      }
    }
    if (mia === this.generazione && this.conto) {
      void this.registraDispositivo()
    }
  }

  private async usaConto(conto: ContoSip | null, salva = true) {
    if (!conto) {
      // Niente Asterisk o niente softphone per questo utente: l'app funziona,
      // ma non chiama e non riceve (il Tastierino lo spiega).
      this.staccaSip()
      this.conto = null
      this.contoArrivato()
      await SecureStore.deleteItemAsync(CHIAVE_SIP).catch(() => undefined)
      this.aggiorna({ registrazione: 'senza-sip', motivo: '', tentativo: 0, occupato: false, uscita: false })
      return
    }
    const cambiato =
      !this.conto ||
      this.conto.ws_url !== conto.ws_url ||
      this.conto.uri !== conto.uri ||
      this.conto.username !== conto.username ||
      this.conto.password !== conto.password
    this.conto = conto
    this.contoArrivato()
    this.aggiorna({ uscita: conto.outbound })
    if (salva) {
      await SecureStore.setItemAsync(CHIAVE_SIP, JSON.stringify(conto)).catch(() => undefined)
    }
    if (cambiato && !this.corrente) {
      this.staccaSip()
    }
    if (this.inPrimoPiano() || this.corrente || this.daAnnunciare.size || this.sveglio()) {
      this.accendiSip()
    } else if (!this.motore) {
      this.aggiorna({ registrazione: 'pronto', motivo: '', tentativo: 0, occupato: false })
    }
  }

  /** Il motore SIP, creato se serve, e la registrazione avviata. */
  private accendiSip(): MotoreSip | null {
    if (!this.conto) {
      return null
    }
    const ricevi = this.stato.disponibile
    if (this.motore && this.motore.ricevi !== ricevi && !this.corrente) {
      this.staccaSip()
    }
    if (!this.motore) {
      const motore: MotoreSip = new MotoreSip(this.conto, this.dispositivo, ricevi, {
        registrato: () => {
          if (this.motore !== motore) {
            return
          }
          this.aggiorna({ registrazione: 'pronto', motivo: '', tentativo: 0, occupato: false })
          this.annunciaPronti()
        },
        nonRegistrato: (motivo) => {
          if (this.motore === motore && motivo) {
            this.aggiorna({ registrazione: 'guasto', motivo, tentativo: 0 })
          }
        },
        invito: (inv) => {
          if (this.motore === motore) {
            void this.suInvito(inv)
          }
        },
      })
      this.motore = motore
    }
    this.motore.avvia()
    return this.motore
  }

  private staccaSip() {
    this.motore?.ferma()
    this.motore = null
  }

  /** In secondo piano senza chiamate ci si stacca: le chiamate svegliano il telefono con la notifica. */
  private staccaSeLibero() {
    if (!this.corrente && !this.daAnnunciare.size && this.motore && !this.sveglio()) {
      this.staccaSip()
    }
  }

  private sveglio(): boolean {
    return Date.now() < this.svegliaFino
  }

  /**
   * Una notifica di chiamata ha svegliato il telefono: registrazione accesa per il tempo
   * dell'INVITE, poi (in secondo piano e senza chiamata) ci si stacca di nuovo.
   */
  svegliatoDaNotifica() {
    this.svegliaFino = Date.now() + ATTESA_INVITO_MS
    if (this.timerSveglia) {
      clearTimeout(this.timerSveglia)
    }
    this.timerSveglia = setTimeout(() => {
      this.timerSveglia = null
      if (!this.inPrimoPiano()) {
        this.staccaSeLibero()
      }
    }, ATTESA_INVITO_MS + 1_000)
    if (this.conto) {
      this.accendiSip()
    }
  }

  /** Il token delle notifiche di chiamata va a Odoo, a ogni avvio e quando cambia. */
  private async registraDispositivo(nuovoVoip?: string) {
    if (!this.sessione || !this.conto || !this.stato.disponibile) {
      return
    }
    try {
      const token =
        Platform.OS === 'ios' ? { voip: nuovoVoip ?? nativo.tokenVoip() ?? '' } : { expo: (await tokenExpo(this.inPrimoPiano())) || '' }
      const valore = token.voip || token.expo || ''
      if (!valore || valore === this.tokenInviato) {
        return
      }
      await api.registraTelefonoChiamate(this.sessione.server, this.dispositivo, token)
      this.tokenInviato = valore
    } catch (e) {
      segnalaErrore(e, 'registrazione telefono per le chiamate')
    }
  }

  async impostaDisponibile(disponibile: boolean) {
    this.aggiorna({ disponibile })
    await SecureStore.setItemAsync(CHIAVE_DISPONIBILE, disponibile ? '1' : '0').catch(() => undefined)
    if (!this.sessione) {
      return
    }
    this.tokenInviato = ''
    if (!this.corrente) {
      // Da qui in poi si riceve (o no): la registrazione su Asterisk si rifa'.
      this.staccaSip()
      if (this.inPrimoPiano()) {
        this.accendiSip()
      }
    }
    if (disponibile) {
      await this.registraDispositivo()
    } else {
      await api.togliTelefonoChiamate(this.sessione.server, this.dispositivo)
    }
  }

  /** Esce: il telefono smette subito di squillare. */
  async ferma() {
    this.generazione += 1
    const c = this.corrente
    if (c) {
      this.terminaSip(c)
      this.chiudiCorrente(c, null)
    }
    this.staccaSip()
    if (this.sessione) {
      try {
        await api.togliTelefonoChiamate(this.sessione.server, this.dispositivo)
      } catch (e) {
        segnalaErrore(e, 'uscita')
      }
    }
    await SecureStore.deleteItemAsync(CHIAVE_SIP).catch(() => undefined)
    this.sessione = null
    this.conto = null
    this.nuovaAttesaConto()
    this.avvio = null
    this.tokenInviato = ''
    this.daAnnunciare.clear()
    this.aggiorna({ ...STATO_INIZIALE, lineaCellulare: this.stato.lineaCellulare, disponibile: this.stato.disponibile })
  }

  // ------------------------------------------------------------------
  // Chiamate in arrivo
  // ------------------------------------------------------------------
  /**
   * Notifica di chiamata. iPhone: dal codice nativo (con la UUID gia' mostrata da
   * CallKit). Android: dal task delle notifiche (compitoChiamata.ts), anche ad app chiusa.
   */
  async suNotifica(d: DatiNotifica, uuidMostrata?: string) {
    const callId = d.call_id ? String(d.call_id) : ''
    if (!callId) {
      return
    }
    if (d.type === 'voipai_cancel') {
      const uuid = uuidMostrata || (await sistema.uuidChiamata(callId))
      this.suAnnullata(uuid, callId)
      return
    }
    if (d.type !== 'voipai_call') {
      return
    }
    if (scaduta(d) || this.chiuse.has(callId)) {
      // Scaduta o gia' finita: su iPhone CallKit l'ha mostrata comunque (obbligo di PushKit),
      // si chiude subito invece di lasciarla squillare.
      if (Platform.OS === 'ios' && uuidMostrata && this.corrente?.uuid !== uuidMostrata) {
        sistema.chiusa(uuidMostrata, sistema.FINE.rispostoAltrove)
      }
      return
    }
    const uuid = uuidMostrata || (await sistema.uuidChiamata(callId))
    const c = this.corrente
    if (c && c.callId === callId) {
      // Notifica e INVITE della stessa chiamata: e' gia' qui.
      return
    }
    if (c) {
      // Gia' al telefono: la seconda chiamata va ai colleghi. Su iPhone CallKit l'ha mostrata: si toglie.
      if (Platform.OS === 'ios') {
        sistema.chiusa(uuid, sistema.FINE.fallita)
      }
      return
    }
    const nuova = this.nuovaEntrante(uuid, callId, String(d.caller || ''), String(d.caller_name || ''))
    if (Platform.OS === 'android') {
      await sistema.preparaSistema()
      sistema.mostraInArrivo(uuid, String(d.caller || ''), String(d.caller_name || ''))
    }
    // Registrarsi e dire «pronto»: Asterisk aspetta il telefono per mandare l'INVITE.
    this.svegliatoDaNotifica()
    this.daAnnunciare.add(callId)
    const motore = this.accendiSip()
    if (!motore && this.sessione) {
      // Account non ancora letto (avvio dalla notifica): arriva con collega().
      await this.attendiConto(ATTESA_REGISTRAZIONE_MS)
      this.accendiSip()
    }
    const pronto = await this.motore?.pronto(ATTESA_REGISTRAZIONE_MS)
    if (pronto) {
      this.annunciaPronti()
    } else if (this.corrente === nuova && !nuova.sessione) {
      segnalaErrore(new Error('registrazione SIP dopo la notifica non riuscita'), 'chiamata in arrivo')
    }
  }

  /** «Pronto» a Odoo per le chiamate notificate: anche se si era gia' registrati. */
  private annunciaPronti() {
    const server = this.sessione?.server
    if (!server) {
      return
    }
    for (const callId of this.daAnnunciare) {
      this.daAnnunciare.delete(callId)
      void this.annunciaPronto(server, callId)
    }
  }

  /**
   * call_ready, riprovato: appena svegliato il telefono la rete puo' non essere ancora pronta,
   * e senza «pronto» Asterisk non manda l'INVITE a questo telefono.
   */
  private async annunciaPronto(server: string, callId: string) {
    for (let tentativo = 0; tentativo < 6; tentativo += 1) {
      const c = this.corrente
      if (!c || c.callId !== callId || c.sessione || c.chiusa) {
        return
      }
      try {
        await api.prontoPerChiamata(server, callId)
        return
      } catch (e) {
        if (tentativo === 5) {
          segnalaErrore(e, 'call_ready')
          return
        }
        await new Promise((r) => setTimeout(r, 1_000))
      }
    }
  }

  private nuovaEntrante(uuid: string, callId: string | null, numero: string, nome: string): Corrente {
    const c: Corrente = {
      uuid,
      callId,
      direzione: 'entrata',
      sessione: null,
      risposta: false,
      chiusa: false,
      attesaInvito: null,
      controlloSquillo: null,
      diag: diagnostica.nuova(),
    }
    this.corrente = c
    this.aggiorna({
      chiamata: {
        direzione: 'entrata',
        numero,
        nome,
        logId: callId,
        uuid,
        fase: 'in-arrivo',
        inizio: null,
        muto: false,
        attesa: false,
        avvisi: [],
      },
    })
    if (callId) {
      c.attesaInvito = setTimeout(() => {
        if (this.corrente === c && !c.sessione) {
          // Nessun INVITE: Asterisk ha dato la chiamata a un altro o chi chiamava ha chiuso.
          this.chiudiCorrente(c, c.risposta ? sistema.FINE.fallita : sistema.FINE.senzaRisposta, c.risposta ? motivoSip('Request Timeout') : undefined)
        }
      }, ATTESA_INVITO_MS)
      this.avviaControlloSquillo(c)
    }
    if (this.risposteInAnticipo.delete(uuid)) {
      this.suRisposta(uuid)
    }
    return c
  }

  private async suInvito(inv: InvitoSip) {
    const callId = inv.logId
    const c = this.corrente
    if (callId && this.chiuse.has(callId)) {
      // Rifiutata o annullata prima che l'INVITE arrivasse.
      inv.sessione.terminate({ status_code: 486 })
      return
    }
    if (c && callId && c.callId === callId && !c.sessione) {
      c.sessione = inv.sessione
      if (c.attesaInvito) {
        clearTimeout(c.attesaInvito)
        c.attesaInvito = null
      }
      this.aggancia(c, inv.sessione)
      if (!this.stato.chiamata?.numero && inv.numero) {
        this.aggiornaChiamata({ numero: inv.numero, nome: this.stato.chiamata?.nome || inv.nome })
      }
      if (c.risposta) {
        this.rispondiSip(c)
      }
      return
    }
    if (c) {
      // Gia' al telefono.
      inv.sessione.terminate({ status_code: 486 })
      return
    }
    // Arrivata senza notifica (app aperta e gia' registrata).
    const uuid = callId ? await sistema.uuidChiamata(callId) : sistema.uuidNuova()
    if (this.corrente) {
      inv.sessione.terminate({ status_code: 486 })
      return
    }
    const nuova = this.nuovaEntrante(uuid, callId, inv.numero, inv.nome)
    nuova.sessione = inv.sessione
    if (nuova.attesaInvito) {
      clearTimeout(nuova.attesaInvito)
      nuova.attesaInvito = null
    }
    this.aggancia(nuova, inv.sessione)
    await sistema.preparaSistema()
    sistema.mostraInArrivo(uuid, inv.numero, inv.nome)
  }

  /**
   * Spegne lo squillo se un collega ha gia' risposto. L'annullamento (notifica
   * voipai_cancel o CANCEL SIP) puo' perdersi; Odoo invece sa chi ha risposto.
   */
  private avviaControlloSquillo(c: Corrente) {
    const controlla = async () => {
      const server = this.sessione?.server
      if (!server || !c.callId || this.corrente !== c || c.risposta) {
        this.fermaTimer(c)
        return
      }
      const ancora = await api.squillaAncora(server, c.callId)
      // La risposta puo' arrivare dopo che l'utente ha gia' risposto.
      if (ancora || this.corrente !== c || c.risposta) {
        return
      }
      this.rifiutaSip(c, 487)
      this.chiudiCorrente(c, sistema.FINE.rispostoAltrove)
    }
    c.controlloSquillo = setInterval(() => void controlla(), CONTROLLO_SQUILLO_MS)
  }

  private fermaTimer(c: Corrente) {
    if (c.controlloSquillo) {
      clearInterval(c.controlloSquillo)
      c.controlloSquillo = null
    }
    if (c.attesaInvito) {
      clearTimeout(c.attesaInvito)
      c.attesaInvito = null
    }
    if (c.riprovaAttesa) {
      clearTimeout(c.riprovaAttesa)
      c.riprovaAttesa = null
    }
  }

  /** Annullata dal centralino (notifica voipai_cancel o annullamento nativo su iPhone). */
  private suAnnullata(uuid: string, callId: string | null) {
    const c = this.corrente
    if (callId) {
      this.chiuse.add(callId)
    }
    if (!c || c.uuid !== uuid) {
      return
    }
    if (c.risposta) {
      // Ha gia' risposto su questo telefono: l'annullamento e' per gli altri.
      return
    }
    if (c.callId) {
      this.chiuse.add(c.callId)
    }
    this.rifiutaSip(c, 487)
    this.chiudiCorrente(c, sistema.FINE.rispostoAltrove)
  }

  /** L'utente ha risposto (CallKit, notifica Android, tasto dell'app). */
  private suRisposta(uuid: string) {
    const c = this.corrente
    if (!c || c.uuid !== uuid) {
      this.risposteInAnticipo.add(uuid)
      return
    }
    if (c.risposta || c.direzione !== 'entrata') {
      return
    }
    c.risposta = true
    this.fermaTimer(c)
    if (!c.sessione && c.callId) {
      // L'INVITE non e' ancora arrivato: si risponde appena arriva.
      c.attesaInvito = setTimeout(() => {
        if (this.corrente === c && !c.sessione) {
          this.chiudiCorrente(c, sistema.FINE.fallita, motivoSip('Request Timeout'))
        }
      }, ATTESA_INVITO_MS)
    }
    if (Platform.OS === 'android') {
      nativo.togliChiamataInArrivo()
      nativo.sopraBlocco(true)
    }
    this.aggiornaChiamata({ fase: 'collegamento' })
    if (c.sessione) {
      this.rispondiSip(c)
    }
  }

  private rispondiSip(c: Corrente) {
    if (!c.sessione || !this.motore || c.sessione.isEnded() || c.sessione.isEstablished()) {
      return
    }
    try {
      this.motore.rispondi(c.sessione)
    } catch (e) {
      segnalaErrore(e, 'risposta SIP')
      this.terminaSip(c)
      this.chiudiCorrente(c, sistema.FINE.fallita, motivoSip(undefined))
    }
  }

  /** Tasto «Rispondi» dell'app (o della notifica Android, che apre l'app). */
  rispondi(uuid?: string) {
    const c = this.corrente
    if (!c || (uuid && c.uuid !== uuid)) {
      return
    }
    sistema.rispondi(c.uuid)
    this.suRisposta(c.uuid)
  }

  /** Tasto «Rifiuta» dell'app. */
  rifiuta() {
    const c = this.corrente
    if (!c) {
      return
    }
    sistema.chiudi(c.uuid)
    this.suChiusuraUtente(c.uuid)
  }

  /** L'utente ha chiuso o rifiutato la chiamata dal sistema o dall'app. */
  private suChiusuraUtente(uuid: string) {
    const c = this.corrente
    if (!c || c.uuid !== uuid) {
      return
    }
    if (c.direzione === 'entrata' && !c.risposta) {
      if (c.callId) {
        this.chiuse.add(c.callId)
      }
      this.rifiutaSip(c, 603)
    } else {
      this.terminaSip(c)
    }
    this.chiudiCorrente(c, null)
  }

  // ------------------------------------------------------------------
  // Chiamate in uscita
  // ------------------------------------------------------------------
  /** `res`: la scheda di Odoo da cui parte la chiamata, per il registro. */
  async chiama(numero: string, nome = '', res?: { model: string; id: number }) {
    if (!this.sessione || this.corrente) {
      return
    }
    const pulito = numero.replace(/[^\d+*#]/g, '')
    if (!pulito) {
      return
    }
    if (this.stato.registrazione === 'senza-sip') {
      throw new Error(t('telefono.senzaSip'))
    }
    if (this.conto && !this.conto.outbound) {
      throw new Error(t('telefono.senzaUscita'))
    }
    if (eInterno(pulito)) {
      throw new Error(t('telefono.interniNo'))
    }
    const uuid = sistema.uuidNuova()
    const c: Corrente = {
      uuid,
      callId: null,
      direzione: 'uscita',
      sessione: null,
      risposta: true,
      chiusa: false,
      attesaInvito: null,
      controlloSquillo: null,
      diag: diagnostica.nuova(),
    }
    this.corrente = c
    this.aggiorna({
      chiamata: {
        direzione: 'uscita',
        numero: pulito,
        nome,
        logId: null,
        uuid,
        fase: 'composizione',
        inizio: null,
        muto: false,
        attesa: false,
        avvisi: [],
      },
    })
    try {
      await sistema.preparaSistema()
      sistema.avviaInUscita(uuid, pulito, nome)
      if (Platform.OS === 'android') {
        nativo.sopraBlocco(true)
      }
      await this.attendiConto(ATTESA_REGISTRAZIONE_MS)
      const motore = this.accendiSip()
      if (!motore || !(await motore.pronto(ATTESA_REGISTRAZIONE_MS))) {
        throw new Error(this.stato.motivo || t('telefono.sip.nonCollegato'))
      }
      if (this.corrente !== c) {
        return
      }
      c.sessione = motore.chiama(pulito, res)
      this.aggancia(c, c.sessione)
    } catch (e) {
      segnalaErrore(e, 'chiamata in uscita')
      if (this.corrente === c) {
        this.chiudiCorrente(c, sistema.FINE.fallita, e instanceof Error ? e.message : String(e))
      }
      throw e
    }
  }

  // ------------------------------------------------------------------
  // Chiamata in corso
  // ------------------------------------------------------------------
  private aggancia(c: Corrente, sessione: SessioneSip) {
    sessione.on('progress', () => {
      diagnostica.evento(c.diag, 'progress')
      if (this.corrente === c && c.direzione === 'uscita') {
        this.aggiornaChiamata({ fase: 'squillo' })
      }
    })
    sessione.on('confirmed', () => {
      if (this.corrente !== c) {
        return
      }
      this.fermaTimer(c)
      diagnostica.evento(c.diag, 'confirmed')
      diagnostica.avvia(c.diag, sessione.connection)
      this.aggiornaChiamata({ fase: 'connessa', inizio: this.stato.chiamata?.inizio || Date.now() })
      sistema.collegata(c.uuid, c.direzione === 'uscita')
      sistema.senzaAttesaDiSistema(c.uuid, this.stato.chiamata?.nome || '', this.stato.chiamata?.numero || '')
      if (Platform.OS === 'android') {
        // Il microfono resta acceso anche con lo schermo spento.
        nativo.microfonoInChiamata()
      }
      void this.leggiAudio()
      if (c.direzione === 'entrata' && c.callId && this.sessione) {
        api.risposto(this.sessione.server, c.callId).catch((e) => segnalaErrore(e, 'risposto'))
      }
      const pc = sessione.connection
      pc?.addEventListener?.('iceconnectionstatechange', () => {
        if (this.corrente !== c) {
          return
        }
        const s = pc.iceConnectionState
        diagnostica.evento(c.diag, `ice ${s}`)
        if (s === 'disconnected') {
          this.aggiornaChiamata({ fase: 'riconnessione', avvisi: ['rete'] })
        } else if (s === 'connected' || s === 'completed') {
          this.aggiornaChiamata({ fase: 'connessa', avvisi: [] })
        }
      })
    })
    sessione.on('ended', (e) => {
      diagnostica.evento(c.diag, `ended ${e?.originator || ''} ${e?.cause || ''}`.trim())
      this.suFineSip(c, null)
    })
    sessione.on('failed', (e) => {
      if (c.diag) {
        const codice = (e?.message as { status_code?: number } | undefined)?.status_code
        c.diag.codice = typeof codice === 'number' ? codice : c.diag.codice
        c.diag.motivo = e?.cause || c.diag.motivo
      }
      diagnostica.evento(c.diag, `failed ${e?.originator || ''} ${e?.cause || ''}`.trim())
      this.suFineSip(c, e.cause || null)
    })
  }

  private suFineSip(c: Corrente, causa: string | null) {
    if (this.corrente !== c) {
      return
    }
    const entrata = c.direzione === 'entrata'
    // Chiamata in arrivo chiusa prima di rispondere: chi chiamava ha riattaccato
    // o ha risposto un collega. Nessun errore da mostrare.
    if (entrata && !c.risposta) {
      if (c.callId) {
        this.chiuse.add(c.callId)
      }
      this.chiudiCorrente(c, causa === 'Canceled' ? sistema.FINE.chiusaDallAltro : sistema.FINE.rispostoAltrove)
      return
    }
    const normale = !causa || causa === 'Terminated' || causa === 'BYE' || causa === 'Canceled'
    this.chiudiCorrente(c, normale ? sistema.FINE.chiusaDallAltro : sistema.FINE.fallita, normale ? undefined : motivoSip(causa))
  }

  /**
   * Fine della chiamata qui: timer, sistema, schermata. `motivoSistema` null:
   * la chiusura viene gia' dal sistema (o da un tasto che l'ha gia' detto).
   */
  private chiudiCorrente(c: Corrente, motivoSistema: number | null, errore?: string) {
    if (c.chiusa) {
      return
    }
    c.chiusa = true
    // Una notifica che arriva dopo (doppia, in ritardo) non riapre una chiamata gia' finita.
    if (c.callId) {
      this.chiuse.add(c.callId)
    }
    this.fermaTimer(c)
    this.mandaDiagnostica(c, errore)
    if (this.corrente === c) {
      this.corrente = null
    }
    if (motivoSistema !== null) {
      sistema.chiusa(c.uuid, motivoSistema)
    }
    if (Platform.OS === 'android') {
      nativo.togliChiamataInArrivo()
      nativo.sopraBlocco(false)
    }
    const daMostrare = this.stato.chiamata?.uuid === c.uuid && (c.risposta || c.direzione === 'uscita')
    if (daMostrare) {
      this.aggiornaChiamata({ fase: 'finita', avvisi: [], errore })
      setTimeout(() => {
        if (this.stato.chiamata?.uuid === c.uuid) {
          this.aggiornaChiamata(null)
        }
        if (!this.inPrimoPiano()) {
          this.staccaSeLibero()
        }
      }, errore ? MOSTRA_FINE_MS * 2 : MOSTRA_FINE_MS)
    } else {
      if (this.stato.chiamata?.uuid === c.uuid) {
        this.aggiornaChiamata(null)
      }
      if (!this.inPrimoPiano()) {
        this.staccaSeLibero()
      }
    }
  }

  private rifiutaSip(c: Corrente, codice: number) {
    const s = c.sessione
    if (s && !s.isEnded()) {
      try {
        s.terminate({ status_code: codice })
      } catch {
        // gia' chiusa
      }
    }
  }

  private terminaSip(c: Corrente) {
    const s = c.sessione
    if (s && !s.isEnded()) {
      try {
        s.terminate()
      } catch {
        // gia' chiusa
      }
    }
  }

  async riaggancia() {
    const c = this.corrente
    if (!c) {
      this.aggiornaChiamata(null)
      return
    }
    if (c.direzione === 'entrata' && !c.risposta) {
      this.rifiuta()
      return
    }
    sistema.chiudi(c.uuid)
    this.terminaSip(c)
    this.chiudiCorrente(c, null)
  }

  private applicaMuto(uuid: string, si: boolean) {
    const c = this.corrente
    if (!c || c.uuid !== uuid || !c.sessione || this.stato.chiamata?.muto === si) {
      return
    }
    if (si) {
      c.sessione.mute({ audio: true })
    } else {
      c.sessione.unmute({ audio: true })
    }
    this.aggiornaChiamata({ muto: si })
  }

  /**
   * Pausa o ripresa sulla linea SIP. JsSIP rifiuta in silenzio (false) se un re-INVITE e'
   * ancora in corso, per esempio ripresa subito dopo la pausa: prima la schermata diceva
   * «ripresa» ma la chiamata restava in pausa sul centralino, muta. Ora si riprova finche'
   * JsSIP puo' (fino a 8 s); la schermata segue lo stato vero della sessione.
   */
  private applicaAttesa(uuid: string, si: boolean, tentativo = 0) {
    const c = this.corrente
    if (!c || c.uuid !== uuid || !c.sessione || c.chiusa) {
      return
    }
    if (c.riprovaAttesa) {
      clearTimeout(c.riprovaAttesa)
      c.riprovaAttesa = null
    }
    const sessione = c.sessione
    if (sessione.isOnHold().local === si) {
      this.aggiornaChiamata({ attesa: si })
      return
    }
    const fatto = si ? sessione.hold() : sessione.unhold()
    if (fatto) {
      diagnostica.evento(c.diag, si ? 'hold' : 'unhold')
      this.aggiornaChiamata({ attesa: si })
      return
    }
    if (tentativo < 26 && sessione.isEstablished()) {
      c.riprovaAttesa = setTimeout(() => this.applicaAttesa(uuid, si, tentativo + 1), 300)
      return
    }
    diagnostica.evento(c.diag, si ? 'hold failed' : 'unhold failed')
    segnalaErrore(new Error(si ? 'pausa non riuscita' : 'ripresa non riuscita'), 'attesa SIP')
    // Il tasto torna allo stato vero, cosi' si puo' ripremere.
    const vero = sessione.isOnHold().local
    this.aggiornaChiamata({ attesa: vero })
    if (Platform.OS !== 'ios') {
      sistema.attesa(c.uuid, vero)
    }
  }

  async muto() {
    const c = this.corrente
    if (!c || !this.stato.chiamata) {
      return
    }
    const si = !this.stato.chiamata.muto
    this.applicaMuto(c.uuid, si)
    sistema.muto(c.uuid, si)
  }

  /**
   * A fine chiamata il rapporto va a Odoo, sulla stessa chiamata del registro
   * (VOIP AI 2.59+). Solo per le chiamate che sono arrivate al SIP: uno squillo
   * mai preso non ha niente da dire. Un Odoo piu' vecchio risponde 404: niente.
   */
  private mandaDiagnostica(c: Corrente, errore?: string) {
    const d = c.diag
    const sessione = this.sessione
    if (!d || !sessione || !c.sessione) {
      return
    }
    diagnostica.ferma(d)
    c.diag = undefined
    const dati = diagnostica.rapporto(d, {
      direction: c.direzione,
      answered: c.risposta,
      error: errore ? true : undefined,
    })
    api.diagnosticaChiamata(sessione.server, c.callId, dati).catch(() => undefined)
  }

  async attesa() {
    const c = this.corrente
    if (!c || !this.stato.chiamata) {
      return
    }
    const si = !this.stato.chiamata.attesa
    this.applicaAttesa(c.uuid, si)
    // iPhone: non a CallKit, che spegnerebbe l'audio della chiamata (sistema.senzaAttesaDiSistema).
    if (Platform.OS !== 'ios') {
      sistema.attesa(c.uuid, si)
    }
  }

  /**
   * Passa la chiamata a un collega (trasferimento cieco). Asterisk fa squillare
   * lui e chiude questa chiamata; se non risponde, in entrata va all'assistente.
   * Errore se Asterisk non accetta: la chiamata resta qui.
   */
  async trasferisci(collega: { id: number; name: string }) {
    const c = this.corrente
    if (!c?.sessione || !this.motore || !c.sessione.isEstablished()) {
      throw new Error(t('telefono.trasferimentoNonRiuscito'))
    }
    diagnostica.evento(c.diag, `refer u${collega.id}`)
    await this.motore.trasferisci(c.sessione, collega.id)
    if (this.corrente === c) {
      this.aggiornaChiamata({ trasferitaA: collega.name })
    }
  }

  async toni(cifre: string) {
    const c = this.corrente
    if (!c?.sessione || !this.motore || !c.sessione.isEstablished()) {
      return
    }
    try {
      this.motore.toni(c.sessione, cifre)
    } catch (e) {
      segnalaErrore(e, 'toni DTMF')
    }
  }

  private async leggiAudio() {
    if (!this.corrente) {
      return
    }
    this.aggiorna({ audio: await sistema.usciteAudio() })
  }

  async scegliAudio(uscita: UscitaAudio) {
    const c = this.corrente
    if (!c) {
      return
    }
    await sistema.scegliUscita(c.uuid, uscita)
    await this.leggiAudio()
  }
}

export const telefono = new Telefono()
