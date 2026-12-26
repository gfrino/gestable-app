/**
 * Tap to Pay on iPhone (e su Android) per tutta l'app, secondo i requisiti di Apple:
 * - il telefono si prepara all'avvio dell'app e ogni volta che torna in primo piano
 *   (la prima configurazione dura secondi o minuti: l'avanzamento si vede);
 * - un solo collegamento al lettore alla volta, condiviso con il foglio di incasso;
 * - i termini di Apple li accetta solo un amministratore (lo dice Odoo); agli altri
 *   l'app spiega di chiederlo a lui;
 * - una volta sola: la presentazione a tutto schermo e una notifica.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import * as SecureStore from 'expo-secure-store'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AppState, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { requestNeededAndroidPermissions, useStripeTerminal, type Reader } from '@stripe/stripe-terminal-react-native'
import { t } from '../../i18n'
import { infoTerminale, type InfoTerminale } from '../../odoo/incasso'
import { useApp } from '../../voip/Contesto'
import { Pulsante } from '../Pulsante'
import { raggio, spazio, useColori } from '../tema'
import { leggiConnessione, preparaIncasso } from './ProviderIncasso'
import { SimboloTapToPay } from './PulsanteTapToPay'

/** Tap to Pay su iPhone: solo nelle build con il permesso di Apple (entitlement). */
export const TAP_TO_PAY_IOS =
  (Constants.expoConfig?.ios?.entitlements as Record<string, unknown> | undefined)?.['com.apple.developer.proximity-reader.payment.acceptance'] === true

export const IPHONE = Platform.OS === 'ios' && !Platform.isPad

export type FaseLettore = 'spento' | 'preparo' | 'aggiorno' | 'pronto' | 'errore'

type Stato = {
  info: InfoTerminale | null
  fase: FaseLettore
  /** 0-100 durante la configurazione di Tap to Pay. */
  progresso: number
  errore: string
  /** Lettore collegato e se e' quello di prova. */
  collegato: { simulato: boolean } | null
}

let stato: Stato = { info: null, fase: 'spento', progresso: 0, errore: '', collegato: null }
const ascoltatori = new Set<() => void>()

function imposta(p: Partial<Stato>) {
  stato = { ...stato, ...p }
  ascoltatori.forEach((f) => f())
}

export function useTapToPay(): Stato {
  return useSyncExternalStore(
    (f) => {
      ascoltatori.add(f)
      return () => ascoltatori.delete(f)
    },
    () => stato,
  )
}

/** Tap to Pay si puo' usare su questo telefono con questa build (o in prova, col lettore simulato). */
export function tapDisponibile(info: InfoTerminale | null): boolean {
  if (!info?.enabled) {
    return false
  }
  if (Platform.OS === 'android') {
    return true
  }
  return IPHONE && (TAP_TO_PAY_IOS || info.test_mode)
}

export type OpzioniCollega = {
  server: string
  ordine?: number
  /** Messaggi di avanzamento per il foglio di incasso. */
  avvisa?: (testo: string) => void
}

type Collegatore = (o: OpzioniCollega) => Promise<void>
let collegatore: Collegatore | null = null
let inCorso: Promise<void> | null = null

/**
 * Collega il telefono al lettore giusto (Tap to Pay, lettore Bluetooth o simulato).
 * Una sola volta per tutte le schermate: chi arriva mentre e' gia' in corso aspetta quello.
 */
export function collegaLettore(o: OpzioniCollega): Promise<void> {
  if (!collegatore) {
    return Promise.reject(new Error(t('incasso.nessunLettore')))
  }
  if (!inCorso) {
    const p = collegatore(o)
    inCorso = p
    p.finally(() => {
      if (inCorso === p) {
        inCorso = null
      }
    }).catch(() => undefined)
    return p
  }
  // Se il collegamento in corso (es. quello dell'avvio) non va, si riprova con questo.
  return inCorso.catch(() => undefined).then(() => (collegatore ? collegatore(o) : undefined))
}

function attendi(ms: number) {
  return new Promise((ok) => setTimeout(ok, ms))
}

/**
 * Il lettore da usare tra quelli trovati. Lo Stripe M2 prima (venduto anche in
 * Svizzera e in Europa), poi il WisePad 3: il simulatore di Stripe elenca per primo
 * il Chipper 2X, che fuori dagli USA viene rifiutato al collegamento.
 */
function sceltaLettore(lista: Reader.Type[]): Reader.Type | undefined {
  const ordine: string[] = ['tapToPay', 'stripeM2', 'wisePad3', 'wisePad3s']
  for (const tipo of ordine) {
    const r = lista.find((x) => x.deviceType === tipo)
    if (r) {
      return r
    }
  }
  return lista.find((x) => x.deviceType !== 'chipper2X' && x.deviceType !== 'chipper1X') ?? lista[0]
}

/** Messaggio chiaro per gli errori che Apple chiede di spiegare. */
export function testoErroreLettore(messaggio: string, codice: string | undefined, info: InfoTerminale | null): string {
  const tutto = `${codice || ''} ${messaggio}`
  if (/os.?version|ios version|update.*ios/i.test(tutto)) {
    return t('tap.aggiornaIos')
  }
  if (/terms|TOS|account.?link/i.test(tutto) && info && !info.can_accept_terms) {
    return t('tap.chiediAdmin')
  }
  if (/passcode/i.test(tutto)) {
    return t('tap.codiceSblocco')
  }
  return messaggio
}

const CHIAVE_PRESENTATA = 'gestable.taptopay.presentato'
const CHIAVE_NOTIFICA = 'gestable.taptopay.notificato'

/**
 * Sempre montato (dentro ProviderIncasso e ProviderApp): tiene il collegamento al
 * lettore, prepara Tap to Pay all'avvio e al ritorno in primo piano, mostra una volta
 * la presentazione e manda una volta la notifica.
 */
export function PreparaTapToPay() {
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const lettori = useRef<Reader.Type[]>([])
  const [presenta, setPresenta] = useState(false)

  const { initialize, isInitialized, discoverReaders, cancelDiscovering, connectReader, disconnectReader, connectedReader } = useStripeTerminal({
    onUpdateDiscoveredReaders: (r) => {
      lettori.current = r
    },
    onDidStartInstallingUpdate: () => imposta({ fase: 'aggiorno', progresso: 0 }),
    onDidReportReaderSoftwareUpdateProgress: (p) => imposta({ fase: 'aggiorno', progresso: Math.round(Number(p) * 100) }),
    onDidFinishInstallingUpdate: () => imposta({ progresso: 100 }),
    onDidDisconnect: () => imposta({ collegato: null, fase: 'spento' }),
  })

  // Le funzioni del hook cambiano a ogni render: il collegatore legge sempre le ultime.
  const ultime = useRef({ initialize, isInitialized, discoverReaders, cancelDiscovering, connectReader, disconnectReader, connectedReader })
  useEffect(() => {
    ultime.current = { initialize, isInitialized, discoverReaders, cancelDiscovering, connectReader, disconnectReader, connectedReader }
  })

  useEffect(() => {
    collegatore = async ({ server: srv, ordine, avvisa }) => {
      const h = ultime.current
      preparaIncasso(srv, ordine ?? 0)
      if (Platform.OS === 'android') {
        const { error } = await requestNeededAndroidPermissions({
          accessFineLocation: { title: t('incasso.posizioneTitolo'), message: t('incasso.posizioneTesto'), buttonPositive: t('incasso.continua') },
        })
        if (error) {
          throw new Error(t('incasso.posizioneNegata'))
        }
      }
      if (!h.isInitialized) {
        const { error } = await h.initialize()
        if (error && !/already/i.test(error.message)) {
          throw new Error(error.message)
        }
      }
      const conn = await leggiConnessione()
      const info: InfoTerminale = stato.info ?? {
        enabled: true,
        test_mode: conn.test_mode,
        can_accept_terms: !!conn.can_accept_terms,
        merchant: conn.merchant || '',
      }
      const ipad = Platform.OS === 'ios' && Platform.isPad
      const simulato = conn.test_mode
      const attuale = stato.collegato ?? (h.connectedReader ? { simulato: !!h.connectedReader.simulated } : null)
      if (attuale) {
        if (attuale.simulato === simulato) {
          imposta({ fase: 'pronto', errore: '' })
          return
        }
        imposta({ collegato: null })
        await h.disconnectReader().catch(() => undefined)
      }
      // iPad: solo lettore Bluetooth. iPhone/Android: Tap to Pay. In prova: Tap to Pay
      // simulato, poi il lettore Bluetooth simulato (che su iOS e' un Chipper 2X, rifiutato
      // fuori dagli USA: si prova solo se il primo non va).
      const metodi: ('tapToPay' | 'bluetoothScan')[] = ipad ? ['bluetoothScan'] : simulato ? ['tapToPay', 'bluetoothScan'] : ['tapToPay']
      imposta({ fase: 'preparo', errore: '' })
      let ultimoErrore = ''
      let ultimoCodice: string | undefined
      for (const metodo of metodi) {
        avvisa?.(metodo === 'tapToPay' && !simulato ? t('incasso.preparo') : simulato ? t('incasso.preparoProva') : t('incasso.cercoLettore'))
        lettori.current = []
        const ricerca = h.discoverReaders({ discoveryMethod: metodo, simulated: simulato } as Parameters<typeof discoverReaders>[0])
        let trovato: Reader.Type | undefined
        for (let i = 0; i < 150 && !trovato; i++) {
          await attendi(200)
          if (lettori.current.length) {
            if (metodo === 'bluetoothScan') {
              await attendi(800) // la lista dei lettori Bluetooth puo' arrivare a pezzi
            }
            trovato = sceltaLettore(lettori.current)
          }
        }
        if (!trovato) {
          await ultime.current.cancelDiscovering().catch(() => undefined)
          const { error } = await ricerca
          ultimoErrore = error?.message || (metodo === 'tapToPay' ? t('incasso.tapNonDisponibile') : t('incasso.nessunLettore'))
          ultimoCodice = error?.code
          continue
        }
        if (metodo === 'bluetoothScan') {
          await ultime.current.cancelDiscovering().catch(() => undefined)
        }
        const { error } = await ultime.current.connectReader({
          discoveryMethod: metodo,
          reader: trovato,
          locationId: conn.location,
          // Termini di Apple: solo un amministratore li accetta per l'azienda.
          tosAcceptancePermitted: info.can_accept_terms,
          merchantDisplayName: info.merchant || undefined,
          autoReconnectOnUnexpectedDisconnect: true,
        } as Parameters<typeof connectReader>[0])
        if (!error) {
          imposta({ collegato: { simulato }, fase: 'pronto', errore: '', progresso: 100 })
          return
        }
        ultimoErrore = error.message
        ultimoCodice = error.code
      }
      const testo = testoErroreLettore(ultimoErrore || t('incasso.nessunLettore'), ultimoCodice, info)
      imposta({ fase: 'errore', errore: testo })
      throw new Error(testo)
    }
    return () => {
      collegatore = null
    }
  }, [])

  // All'avvio e a ogni ritorno in primo piano: info dal server e, se si puo', Tap to Pay pronto.
  useEffect(() => {
    if (!server) {
      imposta({ info: null })
      return
    }
    let vivo = true
    async function prepara() {
      const info = await infoTerminale(server)
      if (!vivo) {
        return
      }
      imposta({ info })
      if (!tapDisponibile(info) || Platform.OS === 'android') {
        return // su Android la posizione si chiede solo al primo incasso
      }
      void collegaLettore({ server }).catch(() => undefined)
      void presentaUnaVolta()
    }
    async function presentaUnaVolta() {
      if (!(await SecureStore.getItemAsync(CHIAVE_PRESENTATA))) {
        setPresenta(true)
      }
      if (!(await SecureStore.getItemAsync(CHIAVE_NOTIFICA))) {
        const { status } = await Notifications.getPermissionsAsync()
        if (status === 'granted') {
          await SecureStore.setItemAsync(CHIAVE_NOTIFICA, '1')
          await Notifications.scheduleNotificationAsync({
            content: { title: t('tap.notificaTitolo'), body: t('tap.notificaTesto'), data: { url: '/tap-to-pay' } },
            trigger: null,
          })
        }
      }
    }
    void prepara()
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void prepara()
      }
    })
    return () => {
      vivo = false
      sub.remove()
    }
  }, [server])

  function chiudiPresentazione(apri: boolean) {
    setPresenta(false)
    void SecureStore.setItemAsync(CHIAVE_PRESENTATA, '1')
    if (apri) {
      router.push('/tap-to-pay')
    }
  }

  return <Presentazione aperta={presenta} chiudi={chiudiPresentazione} />
}

/** Presentazione a tutto schermo, una volta sola per telefono. */
function Presentazione({ aperta, chiudi }: { aperta: boolean; chiudi: (apri: boolean) => void }) {
  const c = useColori()
  return (
    <Modal visible={aperta} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => chiudi(false)}>
      <View style={[s.pagina, { backgroundColor: c.sfondo }]}>
        <View style={s.centro}>
          <View style={[s.cerchio, { backgroundColor: c.superficie }]}>
            <SimboloTapToPay size={72} color={c.testo} />
          </View>
          <Text style={[s.titolo, { color: c.testo }]}>{t('tap.presentaTitolo')}</Text>
          <Text style={[s.testo, { color: c.testo2 }]}>{t('tap.presentaTesto')}</Text>
          <View style={s.punti}>
            {(['tap.presentaPunto1', 'tap.presentaPunto2', 'tap.presentaPunto3'] as const).map((k) => (
              <View key={k} style={s.punto}>
                <Ionicons name="checkmark-circle" size={22} color={c.verde} />
                <Text style={[s.testoPunto, { color: c.testo }]}>{t(k)}</Text>
              </View>
            ))}
          </View>
        </View>
        <Pulsante testo={t('tap.attiva')} onPress={() => chiudi(true)} />
        <Pressable onPress={() => chiudi(false)} accessibilityRole="button" style={s.dopo}>
          <Text style={[s.testoDopo, { color: c.testo2 }]}>{t('tap.piuTardi')}</Text>
        </Pressable>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1, padding: spazio.xl, paddingTop: 80, paddingBottom: 48 },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spazio.m },
  cerchio: { width: 140, height: 140, borderRadius: 70, alignItems: 'center', justifyContent: 'center' },
  titolo: { fontSize: 28, fontWeight: '700', textAlign: 'center' },
  testo: { fontSize: 17, textAlign: 'center', lineHeight: 24 },
  punti: { alignSelf: 'stretch', gap: spazio.s, marginTop: spazio.m, padding: spazio.m, borderRadius: raggio.l },
  punto: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  testoPunto: { fontSize: 16, flex: 1 },
  dopo: { alignItems: 'center', paddingVertical: spazio.m },
  testoDopo: { fontSize: 16, fontWeight: '600' },
})
