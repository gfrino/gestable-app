/**
 * Foglio «Incassa con carta»: l'importo (tutto o l'acconto che chiede Odoo, o
 * un importo scritto), poi il cliente avvicina la carta, Apple Pay o Google Pay.
 *
 * - iPhone e Android: Tap to Pay, il telefono stesso legge la carta.
 * - iPad: un lettore Stripe Bluetooth (M2), Tap to Pay su iPad non esiste.
 * - Modalita' di prova (impostata in Odoo): lettore simulato, nessun soldo vero.
 *
 * Il pagamento lo registra il server dopo averlo riletto da Stripe; se la rete
 * cade proprio dopo il tocco, lo registra lui entro 10 minuti: l'app lo dice.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { requestNeededAndroidPermissions, useStripeTerminal, type Reader } from '@stripe/stripe-terminal-react-native'
import Constants from 'expo-constants'
import * as Haptics from 'expo-haptics'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native'
import { t } from '../../i18n'
import { annullaPagamento, confermaPagamento, creaPagamento, type Conferma, type StatoIncasso } from '../../odoo/incasso'
import { leggiImporto } from '../formatoCrm'
import { importo } from '../formatoVendite'
import { Foglio } from '../Foglio'
import { Pulsante } from '../Pulsante'
import { raggio, spazio, useColori } from '../tema'
import { leggiConnessione, preparaIncasso } from './ProviderIncasso'

type Fase = 'importo' | 'collega' | 'carta' | 'registra' | 'pagato' | 'errore'

type Props = {
  aperto: boolean
  chiudi: () => void
  /** Dopo un pagamento registrato: la scheda si ricarica. */
  pagato: () => void
  server: string
  ordine: number
  nomeOrdine: string
  stato: StatoIncasso
}

/** Tap to Pay su iPhone: solo nelle build con il permesso di Apple (entitlement). */
const TAP_TO_PAY_IOS =
  (Constants.expoConfig?.ios?.entitlements as Record<string, unknown> | undefined)?.['com.apple.developer.proximity-reader.payment.acceptance'] === true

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

function attendi(ms: number) {
  return new Promise((ok) => setTimeout(ok, ms))
}

export function Incasso({ aperto, chiudi, pagato, server, ordine, nomeOrdine, stato }: Props) {
  const c = useColori()
  const [fase, setFase] = useState<Fase>('importo')
  const [scelta, setScelta] = useState<'tutto' | 'acconto' | 'altro'>('tutto')
  const [altro, setAltro] = useState('')
  const [messaggio, setMessaggio] = useState('')
  const [carta, setCarta] = useState('')
  const [incassato, setIncassato] = useState(0)
  const intento = useRef('')
  const lettori = useRef<Reader.Type[]>([])
  // Collegamento al lettore partito in anticipo, mentre si sceglie l'importo.
  const preparato = useRef<Promise<void> | null>(null)
  // Lettore collegato e se in prova: un ref, perche' lo stato del hook in una funzione gia' partita e' vecchio.
  const collegato = useRef<{ simulato: boolean } | null>(null)

  const { initialize, isInitialized, discoverReaders, cancelDiscovering, connectReader, disconnectReader, connectedReader, retrievePaymentIntent, collectPaymentMethod, confirmPaymentIntent, cancelCollectPaymentMethod } =
    useStripeTerminal({
      onUpdateDiscoveredReaders: (r) => {
        lettori.current = r
      },
      onDidRequestReaderDisplayMessage: (m) => setMessaggio(testoLettore(m)),
      // Tap to Pay si scollega quando l'app va in background: al prossimo incasso ci si ricollega.
      onDidDisconnect: () => {
        collegato.current = null
      },
    })

  // iPhone senza Tap to Pay in questa versione dell'app: si dice subito, invece di cercare un lettore che non c'e'.
  const tapMancante = !stato.test_mode && Platform.OS === 'ios' && !Platform.isPad && !TAP_TO_PAY_IOS

  // Ogni volta che il foglio si apre si riparte dall'importo (stato derivato dalla prop, senza effetto).
  const [eraAperto, setEraAperto] = useState(aperto)
  if (aperto !== eraAperto) {
    setEraAperto(aperto)
    if (aperto) {
      // Diretto al Tap to Pay; la scelta dell'importo resta solo per chi la chiede dopo un errore.
      setFase(tapMancante ? 'importo' : 'collega')
      setScelta(stato.deposit > 0 && stato.amount_paid === 0 ? 'acconto' : 'tutto')
      setAltro('')
      setMessaggio('')
      setCarta('')
    }
  }

  const valuta = stato.currency
  const daIncassare = scelta === 'tutto' ? stato.due : scelta === 'acconto' ? stato.deposit : leggiImporto(altro)
  const importoValido = daIncassare > 0 && daIncassare <= stato.due + 0.005

  // Appena il foglio si apre ci si collega al lettore (la prima volta Tap to Pay si configura
  // e ci mette secondi): quando si preme «Incassa» e' gia' pronto. Un errore qui non si mostra,
  // si riprova al momento dell'incasso.
  const daPagare = stato.due > 0
  useEffect(() => {
    if (!daPagare || tapMancante) {
      return
    }
    const p = collega(false).catch(() => {
      preparato.current = null
    })
    preparato.current = p
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daPagare, tapMancante])

  // Il foglio si apre e parte subito l'incasso: nessuna schermata in mezzo.
  useEffect(() => {
    if (aperto && !tapMancante) {
      void incassa()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aperto])

  /** Telefono collegato al lettore giusto (Tap to Pay, lettore Bluetooth o simulato). */
  async function collega(mostra = true) {
    preparaIncasso(server, ordine)
    if (Platform.OS === 'android') {
      const { error } = await requestNeededAndroidPermissions({
        accessFineLocation: { title: t('incasso.posizioneTitolo'), message: t('incasso.posizioneTesto'), buttonPositive: t('incasso.continua') },
      })
      if (error) {
        throw new Error(t('incasso.posizioneNegata'))
      }
    }
    if (!isInitialized) {
      const { error } = await initialize()
      if (error && !/already/i.test(error.message)) {
        throw new Error(error.message)
      }
    }
    const conn = await leggiConnessione()
    const ipad = Platform.OS === 'ios' && Platform.isPad
    const simulato = conn.test_mode
    // iPad: solo lettore Bluetooth. iPhone vero: Tap to Pay. iPhone in prova: Tap to Pay
    // simulato, poi il lettore Bluetooth simulato (che su iOS e' un Chipper 2X, rifiutato
    // fuori dagli USA: si prova solo se il primo non va).
    const metodi: ('tapToPay' | 'bluetoothScan')[] = ipad ? ['bluetoothScan'] : simulato ? ['tapToPay', 'bluetoothScan'] : ['tapToPay']
    const attuale = collegato.current ?? (connectedReader ? { simulato: !!connectedReader.simulated } : null)
    if (attuale) {
      // Gia' collegato: va bene se e' lo stesso modo (prova o vero).
      if (attuale.simulato === simulato) {
        return
      }
      collegato.current = null
      await disconnectReader().catch(() => undefined)
    }
    let ultimoErrore = ''
    for (const metodo of metodi) {
      if (mostra) {
        setMessaggio(metodo === 'tapToPay' && !simulato ? t('incasso.preparo') : simulato ? t('incasso.preparoProva') : t('incasso.cercoLettore'))
      }
      lettori.current = []
      const ricerca = discoverReaders({ discoveryMethod: metodo, simulated: simulato } as Parameters<typeof discoverReaders>[0])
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
        await cancelDiscovering().catch(() => undefined)
        const { error } = await ricerca
        ultimoErrore = error?.message || (metodo === 'tapToPay' ? t('incasso.tapNonDisponibile') : t('incasso.nessunLettore'))
        continue
      }
      if (metodo === 'bluetoothScan') {
        await cancelDiscovering().catch(() => undefined)
      }
      const { error } = await connectReader({ discoveryMethod: metodo, reader: trovato, locationId: conn.location } as Parameters<typeof connectReader>[0])
      if (!error) {
        collegato.current = { simulato }
        return
      }
      ultimoErrore = error.message
    }
    throw new Error(ultimoErrore || t('incasso.nessunLettore'))
  }

  async function incassa() {
    if (!importoValido) {
      return
    }
    setMessaggio('')
    try {
      setFase('collega')
      // Il pagamento si crea su Odoo mentre si finisce di collegare il lettore.
      const pagamento = creaPagamento(server, ordine, daIncassare)
      pagamento.then((n) => (intento.current = n.id)).catch(() => undefined)
      const pronto = preparato.current
      preparato.current = null
      await (pronto ?? Promise.resolve())
      await collega() // subito se il collegamento anticipato e' riuscito; altrimenti ci riprova

      const nuovo = await pagamento
      intento.current = nuovo.id
      setFase('carta')
      setMessaggio(t('incasso.avvicina'))
      const letto = await retrievePaymentIntent(nuovo.client_secret)
      if (letto.error) {
        throw new Error(letto.error.message)
      }
      const raccolto = await collectPaymentMethod({ paymentIntent: letto.paymentIntent })
      if (raccolto.error) {
        throw new Error(raccolto.error.code === 'CANCELED' ? t('incasso.annullato') : conCodice(raccolto.error))
      }
      setFase('registra')
      const confermato = await confermaPagamento_(raccolto.paymentIntent)
      if (!confermato) {
        return
      }
    } catch (e) {
      if (intento.current) {
        void annullaPagamento(server, ordine, intento.current)
        intento.current = ''
      }
      setMessaggio(e instanceof Error ? e.message : String(e))
      setFase('errore')
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
    }
  }

  /** Stripe conferma il pagamento, poi Odoo lo registra. */
  async function confermaPagamento_(pi: Parameters<typeof confirmPaymentIntent>[0]['paymentIntent']): Promise<boolean> {
    const fatto = await confirmPaymentIntent({ paymentIntent: pi })
    if (fatto.error) {
      throw new Error(conCodice(fatto.error))
    }
    const id = intento.current
    intento.current = ''   // da qui in poi il pagamento e' fatto: mai piu' annullarlo
    // Il server rilegge da Stripe; se la rete cade riprova, poi ci pensa il server (cron ogni 10 minuti).
    let ultimo: Conferma | null = null
    for (let tentativo = 0; tentativo < 4; tentativo++) {
      try {
        ultimo = await confermaPagamento(server, ordine, id)
        if (ultimo.state !== 'pending') {
          break
        }
      } catch {
        // rete o server occupato: si riprova
      }
      await attendi(1500 * (tentativo + 1))
    }
    if (ultimo?.state === 'error') {
      throw new Error(ultimo.message)
    }
    setIncassato(daIncassare)
    setCarta(ultimo?.card || '')
    setMessaggio(ultimo?.state === 'paid' ? '' : t('incasso.registraDopo'))
    setFase('pagato')
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    pagato()
    return true
  }

  async function chiudiFoglio() {
    if (fase === 'carta') {
      await cancelCollectPaymentMethod().catch(() => undefined)
    }
    if (fase === 'collega') {
      await cancelDiscovering().catch(() => undefined)
    }
    if (intento.current) {
      void annullaPagamento(server, ordine, intento.current)
      intento.current = ''
    }
    chiudi()
  }

  async function condividiLink() {
    await Share.share({ message: t('incasso.linkMessaggio', { ordine: nomeOrdine, link: stato.payment_link }) })
  }

  return (
    <Foglio aperto={aperto} titolo={t('incasso.titolo')} chiudi={() => void chiudiFoglio()} fatto={fase === 'pagato' ? t('comune.fine') : t('incasso.chiudi')}>
      <ScrollView contentContainerStyle={s.contenuto} keyboardShouldPersistTaps="handled">
        {stato.test_mode ? (
          <View style={[s.prova, { backgroundColor: c.ambraTenue }]}>
            <Ionicons name="flask-outline" size={18} color={c.ambra} />
            <Text style={[s.provaTesto, { color: c.ambra }]}>{t('incasso.modoProva')}</Text>
          </View>
        ) : null}

        {fase === 'importo' ? (
          <>
            <View style={[s.scheda, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
              <Text style={[s.etichetta, { color: c.testo2 }]}>{t('incasso.daIncassare')}</Text>
              <Text style={[s.grande, { color: c.testo }]} numberOfLines={1} adjustsFontSizeToFit>
                {importo(importoValido ? daIncassare : 0, valuta)}
              </Text>
              <Text style={[s.piccolo, { color: c.testo3 }]} numberOfLines={1}>
                {nomeOrdine} · {t('incasso.totale')} {importo(stato.amount_total, valuta)}
                {stato.amount_paid > 0 ? ` · ${t('incasso.giaPagato')} ${importo(stato.amount_paid, valuta)}` : ''}
              </Text>
            </View>

            <View style={s.scelte}>
              <Chip attivo={scelta === 'tutto'} testo={t('incasso.tutto')} onPress={() => setScelta('tutto')} />
              {stato.deposit > 0 && stato.deposit < stato.due ? (
                <Chip attivo={scelta === 'acconto'} testo={t('incasso.acconto', { importo: importo(stato.deposit, valuta) })} onPress={() => setScelta('acconto')} />
              ) : null}
              <Chip attivo={scelta === 'altro'} testo={t('incasso.altro')} onPress={() => setScelta('altro')} />
            </View>
            {scelta === 'altro' ? (
              <TextInput
                value={altro}
                onChangeText={setAltro}
                keyboardType="decimal-pad"
                placeholder={importo(stato.due, valuta)}
                placeholderTextColor={c.testo3}
                autoFocus
                style={[s.campo, { color: c.testo, backgroundColor: c.superficie, borderColor: importoValido || !altro ? c.bordo : c.rosso }]}
                accessibilityLabel={t('incasso.altro')}
              />
            ) : null}

            {tapMancante ? (
              <View style={[s.prova, { backgroundColor: c.ambraTenue }]}>
                <Ionicons name="information-circle-outline" size={18} color={c.ambra} />
                <Text style={[s.provaTesto, { color: c.ambra }]}>{t('incasso.tapInArrivo')}</Text>
              </View>
            ) : (
              <>
                <Pulsante testo={t('incasso.incassa')} icona="card-outline" onPress={() => void incassa()} />
                <Text style={[s.nota, { color: c.testo3 }]}>
                  {Platform.OS === 'ios' && Platform.isPad && !stato.test_mode ? t('incasso.notaIpad') : t('incasso.nota')}
                </Text>
              </>
            )}
            {stato.payment_link ? (
              <Pulsante testo={t('incasso.link')} variante={tapMancante ? undefined : 'tenue'} icona="share-outline" onPress={() => void condividiLink()} />
            ) : null}
          </>
        ) : null}

        {fase === 'collega' || fase === 'carta' || fase === 'registra' ? (
          <View style={s.centro}>
            <View style={[s.cerchio, { backgroundColor: c.primarioTenue }]}>
              {fase === 'carta' ? <Ionicons name="wifi" size={56} color={c.primario} style={{ transform: [{ rotate: '90deg' }] }} /> : <ActivityIndicator size="large" color={c.primario} />}
            </View>
            <Text style={[s.grande, { color: c.testo }]} numberOfLines={1} adjustsFontSizeToFit>
              {importo(daIncassare, valuta)}
            </Text>
            <Text style={[s.messaggio, { color: c.testo2 }]}>
              {fase === 'registra' ? t('incasso.registro') : messaggio || t('incasso.preparo')}
            </Text>
          </View>
        ) : null}

        {fase === 'pagato' ? (
          <View style={s.centro}>
            <View style={[s.cerchio, { backgroundColor: c.verdeTenue }]}>
              <Ionicons name="checkmark" size={64} color={c.verde} />
            </View>
            <Text style={[s.titoloEsito, { color: c.verde }]}>{t('incasso.pagato')}</Text>
            <Text style={[s.grande, { color: c.testo }]} numberOfLines={1} adjustsFontSizeToFit>
              {importo(incassato, valuta)}
            </Text>
            {carta ? <Text style={[s.messaggio, { color: c.testo2 }]}>{carta}</Text> : null}
            <Text style={[s.messaggio, { color: c.testo2 }]}>{messaggio || t('incasso.registrato')}</Text>
            <Pulsante testo={t('comune.fine')} onPress={chiudi} />
          </View>
        ) : null}

        {fase === 'errore' ? (
          <View style={s.centro}>
            <View style={[s.cerchio, { backgroundColor: c.rossoTenue }]}>
              <Ionicons name="close" size={64} color={c.rosso} />
            </View>
            <Text style={[s.titoloEsito, { color: c.rosso }]}>{t('incasso.nonRiuscito')}</Text>
            <Text style={[s.messaggio, { color: c.testo2 }]}>{messaggio}</Text>
            <Pulsante testo={t('incasso.riprova')} onPress={() => void incassa()} />
            <Pulsante testo={t('incasso.cambiaImporto')} variante="tenue" onPress={() => setFase('importo')} />
          </View>
        ) : null}
      </ScrollView>
    </Foglio>
  )
}

function Chip({ attivo, testo, onPress }: { attivo: boolean; testo: string; onPress: () => void }) {
  const c = useColori()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: attivo }}
      style={[s.chip, { backgroundColor: attivo ? c.primario : c.superficie2 }]}
    >
      <Text style={[s.chipTesto, { color: attivo ? c.primarioTesto : c.testo }]} numberOfLines={1}>
        {testo}
      </Text>
    </Pressable>
  )
}

/** Messaggio di Stripe con il suo codice tra parentesi: serve per capire un rifiuto senza log. */
function conCodice(e: { message: string; code?: string; declineCode?: string | null }): string {
  const codici = [e.code, e.declineCode].filter((x) => x && !e.message.includes(String(x)))
  return codici.length ? `${e.message} (${codici.join(', ')})` : e.message
}

function testoLettore(m: Reader.DisplayMessage): string {
  switch (m) {
    case 'retryCard':
    case 'multipleContactlessCardsDetected':
      return t('incasso.riprovaCarta')
    case 'tryAnotherCard':
    case 'tryAnotherReadMethod':
      return t('incasso.altraCarta')
    case 'removeCard':
      return t('incasso.togliCarta')
    case 'checkMobileDevice':
      return t('incasso.guardaTelefono')
    default:
      return t('incasso.avvicina')
  }
}

const s = StyleSheet.create({
  contenuto: { padding: spazio.l, gap: spazio.m, paddingBottom: spazio.xxl },
  prova: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, padding: spazio.m, borderRadius: raggio.m },
  provaTesto: { fontSize: 14, fontWeight: '600', flex: 1 },
  scheda: { borderWidth: StyleSheet.hairlineWidth, borderRadius: raggio.l, padding: spazio.l, gap: 4, alignItems: 'center' },
  etichetta: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  grande: { fontSize: 40, fontWeight: '700', fontVariant: ['tabular-nums'] },
  piccolo: { fontSize: 13 },
  scelte: { flexDirection: 'row', flexWrap: 'wrap', gap: spazio.s },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: raggio.tondo, minHeight: 40, justifyContent: 'center' },
  chipTesto: { fontSize: 15, fontWeight: '600' },
  campo: { borderWidth: 1, borderRadius: raggio.m, paddingHorizontal: spazio.l, minHeight: 52, fontSize: 22, fontWeight: '600' },
  nota: { fontSize: 13, textAlign: 'center', lineHeight: 18 },
  centro: { alignItems: 'center', gap: spazio.m, paddingTop: spazio.xl },
  cerchio: { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center' },
  messaggio: { fontSize: 16, textAlign: 'center', lineHeight: 22 },
  titoloEsito: { fontSize: 22, fontWeight: '700' },
})
