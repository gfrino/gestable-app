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
import { useStripeTerminal, type Reader } from '@stripe/stripe-terminal-react-native'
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
import { collegaLettore, IPHONE, TAP_TO_PAY_IOS, useTapToPay } from './TapToPay'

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
  const [esito, setEsito] = useState<{ ok: boolean; importo: number; carta: string; quando: Date } | null>(null)
  const intento = useRef('')
  // Collegamento al lettore partito in anticipo (all'apertura del foglio o gia' all'avvio dell'app).
  const preparato = useRef<Promise<void> | null>(null)
  const tap = useTapToPay()

  const { cancelDiscovering, retrievePaymentIntent, collectPaymentMethod, confirmPaymentIntent, cancelCollectPaymentMethod } = useStripeTerminal({
    onDidRequestReaderDisplayMessage: (m) => setMessaggio(testoLettore(m)),
  })

  // iPhone senza Tap to Pay in questa versione dell'app: si dice subito, invece di cercare un lettore che non c'e'.
  const tapMancante = !stato.test_mode && IPHONE && !TAP_TO_PAY_IOS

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
      setEsito(null)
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

  /** Telefono collegato al lettore giusto: un solo collegamento per tutta l'app (TapToPay.tsx). */
  function collega(mostra = true) {
    return collegaLettore({ server, ordine, avvisa: mostra ? setMessaggio : undefined })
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
      setEsito({ ok: false, importo: daIncassare, carta: '', quando: new Date() })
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
    // La prima registrazione in Odoo (transazione, ordine, contabilita') puo' durare piu' del
    // timeout di una chiamata: si richiede per un minuto, finche' Odoo risponde «pagato».
    let ultimo: Conferma | null = null
    const fine = Date.now() + 60_000
    while (Date.now() < fine) {
      try {
        ultimo = await confermaPagamento(server, ordine, id)
        if (ultimo.state !== 'pending') {
          break
        }
      } catch {
        // rete lenta o Odoo ancora occupato con la prima registrazione: si riprova
      }
      await attendi(2000)
    }
    if (ultimo?.state === 'error') {
      throw new Error(ultimo.message)
    }
    setIncassato(daIncassare)
    setCarta(ultimo?.card || '')
    setEsito({ ok: true, importo: daIncassare, carta: ultimo?.card || '', quando: new Date() })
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

  /** Ricevuta per il cliente (email, SMS, WhatsApp…), sia per un pagamento riuscito sia per uno rifiutato. */
  async function inviaRicevuta() {
    if (!esito) {
      return
    }
    const righe = [
      t(esito.ok ? 'tap.ricevutaOk' : 'tap.ricevutaNo'),
      tap.info?.merchant || '',
      `${t('tap.ricevutaOrdine')}: ${nomeOrdine}`,
      `${t('tap.ricevutaImporto')}: ${importo(esito.importo, valuta)}`,
      esito.carta ? `${t('tap.ricevutaCarta')}: ${esito.carta}` : '',
      `${t('tap.ricevutaData')}: ${esito.quando.toLocaleString()}`,
      esito.ok ? '' : t('tap.ricevutaNessunAddebito'),
      stato.test_mode ? t('incasso.modoProva') : '',
    ].filter(Boolean)
    await Share.share({ title: t('tap.ricevuta'), message: righe.join('\n') })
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
            {fase === 'collega' && tap.fase === 'aggiorno' ? <BarraConfigurazione progresso={tap.progresso} /> : null}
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
            <Pulsante testo={t('tap.inviaRicevuta')} icona="receipt-outline" onPress={() => void inviaRicevuta()} />
            <Pulsante testo={t('comune.fine')} variante="tenue" onPress={chiudi} />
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
            {stato.payment_link ? <Pulsante testo={t('incasso.link')} variante="tenue" icona="share-outline" onPress={() => void condividiLink()} /> : null}
            <Pulsante testo={t('tap.inviaRicevuta')} variante="tenue" icona="receipt-outline" onPress={() => void inviaRicevuta()} />
            <Pulsante testo={t('incasso.cambiaImporto')} variante="tenue" onPress={() => setFase('importo')} />
          </View>
        ) : null}
      </ScrollView>
    </Foglio>
  )
}

/** Configurazione di Tap to Pay (la prima volta su un telefono): quanto manca. */
export function BarraConfigurazione({ progresso }: { progresso: number }) {
  const c = useColori()
  return (
    <View style={{ alignSelf: 'stretch', gap: 6 }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: progresso }}>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.superficie2, overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(4, progresso)}%`, height: 8, borderRadius: 4, backgroundColor: c.primario }} />
      </View>
      <Text style={{ color: c.testo3, fontSize: 13, textAlign: 'center' }}>{t('tap.configuro', { percento: String(progresso) })}</Text>
    </View>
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
