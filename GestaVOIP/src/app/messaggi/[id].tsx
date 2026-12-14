/**
 * Una chat o un canale di Discuss: bolle, invio, segnata letta all'apertura.
 * Le spunte dei miei messaggi come WhatsApp (una grigia inviato, due grigie
 * arrivato, due verdi letto) e, nelle chat a due, il tasto per chiamare.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { loc, t } from '../../i18n'
import {
  altroNellaChat,
  inviaChat,
  letture,
  messaggiChat,
  numeroDelPartner,
  segnaLetta,
  type AllegatoChat,
  type Letture,
  type MessaggioChat,
} from '../../odoo/lavoro'
import { conTelefono } from '../../odoo/sessione'
import { chiamaNumero } from '../../ui/chiama'
import { AURORA, AURORA_CHIARA } from '../../ui/odooIniettato'
import { colleghi } from '../../voip/api'
import { segnalaErrore } from '../../ui/crash'
import { quandoArriva, segnaChatAperta } from '../../notifiche/push'
import { ErroreOdoo } from '../../odoo/client'
import { htmlDaTesto, oraBreve, testoDaHtml } from '../../odoo/testo'
import { useMenu } from '../../ui/MenuLaterale'
import { Testata } from '../../ui/Testata'
import { spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'
import { Caricamento } from '../../ui/Caricamento'
import { Foglio } from '../../ui/Foglio'

function giorno(d: Date | null): string {
  if (!d) {
    return ''
  }
  const oggi = new Date()
  const stesso = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (stesso(d, oggi)) {
    return t('lavoro.oggi')
  }
  const ieri = new Date(oggi.getTime() - 86_400_000)
  if (stesso(d, ieri)) {
    return t('lavoro.ieri')
  }
  return d.toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' })
}

export default function Conversazione() {
  const c = useColori()
  const { id, nome, tipo } = useLocalSearchParams<{ id: string; nome?: string; tipo?: string }>()
  const canale = Number(id)
  const { sessione } = useApp()
  const { aggiorna } = useMenu()
  const [messaggi, setMessaggi] = useState<MessaggioChat[] | null>(null)
  const [testo, setTesto] = useState('')
  const [invio, setInvio] = useState(false)
  const ultimoLetto = useRef(0)
  // Dopo il primo caricamento un aggiornamento fallito non apre avvisi: si
  // riprova da soli e, se manca la rete per piu' giri, lo dice una riga sopra il campo.
  const caricato = useRef(false)
  const guasti = useRef(0)
  const [senzaRete, setSenzaRete] = useState(false)
  const scuro = useColorScheme() === 'dark'
  const conSpunte = tipo === 'chat' || tipo === 'group'
  const [letto, setLetto] = useState<Letture>({ visto: 0, ricevuto: 0 })
  // Chat a due: chi chiamare (interno del collega o il suo numero).
  const [chiamata, setChiamata] = useState<{ numero: string; nome: string } | null>(null)
  const lista = useRef<FlatList<MessaggioChat>>(null)
  // L'allegato aperto a tutto schermo (foto, PDF, audio...).
  const [aperto, setAperto] = useState<AllegatoChat | null>(null)
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0

  const carica = useCallback(async () => {
    if (!server || !canale) {
      return
    }
    try {
      const [m, l] = await Promise.all([
        messaggiChat(server, uid, canale),
        conSpunte ? letture(server, uid, canale).catch(() => null) : Promise.resolve(null),
      ])
      setMessaggi(m)
      caricato.current = true
      guasti.current = 0
      setSenzaRete(false)
      if (l) {
        setLetto(l)
      }
      const ultimo = m[m.length - 1]?.id || 0
      if (ultimo && ultimo !== ultimoLetto.current) {
        ultimoLetto.current = ultimo
        segnaLetta(server, canale, ultimo)
          .then(aggiorna)
          .catch(() => undefined)
      }
    } catch (e) {
      segnalaErrore(new Error(dettaglio(e)), 'chat: aggiornamento')
      if (!caricato.current) {
        Alert.alert(t('lavoro.messaggi.titolo'), e instanceof Error ? e.message : String(e))
      } else if (++guasti.current >= 2) {
        setSenzaRete(true)
      }
    }
  }, [server, uid, canale, aggiorna, conSpunte])

  useEffect(() => {
    if (tipo !== 'chat' || !server || !canale || !sessione) {
      return
    }
    let valido = true
    void (async () => {
      const partner = await altroNellaChat(server, uid, canale).catch(() => null)
      if (!partner) {
        return
      }
      const { utente, numero } = await numeroDelPartner(server, partner)
      // Un collega con il telefono dell'ufficio si chiama sul suo interno.
      let interno = ''
      if (utente && conTelefono(sessione)) {
        interno = (await colleghi(server).catch(() => [])).find((x) => x.id === utente)?.extension || ''
      }
      if (valido && (interno || numero)) {
        setChiamata({ numero: interno || numero, nome: nome || '' })
      }
    })()
    return () => {
      valido = false
    }
  }, [tipo, server, uid, canale, sessione, nome])

  // Aperta: si aggiorna ogni 5 secondi (i nuovi messaggi arrivano cosi').
  // Con l'app in secondo piano non si interroga Odoo (iOS chiude le connessioni
  // e le richieste fallirebbero): al ritorno si aggiorna subito.
  useFocusEffect(
    useCallback(() => {
      void carica()
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') {
          void carica()
        }
      }, 5_000)
      // Chat aperta: niente banner per lei, e un messaggio nuovo si vede subito.
      const via = segnaChatAperta(canale)
      const arrivo = quandoArriva((d) => {
        if (d.model === 'discuss.channel' && d.res_id === canale) {
          void carica()
        }
      })
      const stato = AppState.addEventListener('change', (adesso) => {
        if (adesso === 'active') {
          guasti.current = 0
          void carica()
        }
      })
      return () => {
        clearInterval(timer)
        stato.remove()
        via()
        arrivo()
      }
    }, [carica, canale]),
  )

  async function invia() {
    const pulito = testo.trim()
    if (!pulito || invio) {
      return
    }
    setInvio(true)
    try {
      await inviaChat(server, canale, htmlDaTesto(pulito))
      setTesto('')
      await carica()
    } catch (e) {
      segnalaErrore(new Error(dettaglio(e)), 'chat: invio')
      Alert.alert(t('lavoro.chat.nonInviato'), e instanceof Error ? e.message : String(e))
    } finally {
      setInvio(false)
    }
  }

  const dati = messaggi ? [...messaggi].reverse() : []

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: scuro ? '#232846' : '#EEF2F8' }]} edges={['top', 'bottom', 'left', 'right']}>
      {/* La stessa sfumatura «Aurora» della scheda Odoo e della scheda GestABLE. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { experimental_backgroundImage: scuro ? AURORA : AURORA_CHIARA }]} />
      <Testata
        titolo={tipo === 'chat' ? nome || t('lavoro.chat.chat') : `# ${nome || t('lavoro.chat.canale')}`}
        destra={
          chiamata ? (
            <Pressable
              onPress={() => chiamaNumero(sessione, chiamata.numero, chiamata.nome)}
              hitSlop={10}
              style={({ pressed }) => [s.chiama, { backgroundColor: c.verdeTenue, opacity: pressed ? 0.7 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={t('schede.chiamaNome', { nome: chiamata.nome })}
            >
              <Ionicons name="call" size={20} color={c.verde} />
            </Pressable>
          ) : undefined
        }
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {!messaggi ? (
          <Caricamento style={{ marginTop: spazio.xxl }} />
        ) : (
          <FlatList
            ref={lista}
            data={dati}
            inverted
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={s.contenuto}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={[s.vuoto, { color: c.testo3 }]}>{t('lavoro.chat.vuota')}</Text>}
            renderItem={({ item, index }) => {
              // La lista e' rovesciata: il messaggio "prima" e' quello all'indice successivo.
              const prima = dati[index + 1]
              const nuovoGiorno = !prima || giorno(prima.data) !== giorno(item.data)
              const stessoAutore = prima && prima.autoreId === item.autoreId && !nuovoGiorno
              const corpo = testoDaHtml(item.testo)
              return (
                <View>
                  {nuovoGiorno ? (
                    <Text style={[s.giorno, { color: c.testo3 }]}>{giorno(item.data)}</Text>
                  ) : null}
                  <View style={[s.riga, item.mio ? s.rigaMia : s.rigaAltri, { marginTop: stessoAutore ? 6 : spazio.m }]}>
                    <View
                      style={[
                        s.bolla,
                        item.mio
                          ? { backgroundColor: c.primario, borderBottomRightRadius: 6 }
                          : { backgroundColor: c.superficie, borderBottomLeftRadius: 6, borderColor: c.bordo, borderWidth: StyleSheet.hairlineWidth },
                      ]}
                    >
                      {!item.mio && !stessoAutore && tipo !== 'chat' ? (
                        <Text style={[s.autore, { color: c.primario }]} numberOfLines={1}>
                          {item.autore}
                        </Text>
                      ) : null}
                      {corpo ? (
                        <Text style={[s.testo, { color: item.mio ? c.primarioTesto : c.testo }]}>{corpo}</Text>
                      ) : null}
                      {item.allegati.length ? (
                        <View style={s.allegati}>
                          {item.allegati.map((a) => (
                            <Allegato key={a.id} a={a} server={server} mio={item.mio} apri={() => setAperto(a)} />
                          ))}
                        </View>
                      ) : null}
                      <View style={s.piede}>
                        <Text style={[s.ora, { color: item.mio ? c.primarioTesto : c.testo3 }]}>
                          {item.data ? oraBreve(item.data) : null}
                        </Text>
                        {item.mio && conSpunte ? <Spunte id={item.id} letto={letto} chiaro={item.mio} /> : null}
                      </View>
                    </View>
                  </View>
                </View>
              )
            }}
          />
        )}

        {senzaRete ? (
          <View style={[s.senzaRete, { backgroundColor: c.superficie, borderColor: c.bordo }]} accessibilityLiveRegion="polite">
            <Ionicons name="cloud-offline-outline" size={16} color={c.testo2} />
            <Text style={[s.senzaReteTesto, { color: c.testo2 }]} numberOfLines={1}>
              {t('lavoro.chat.senzaRete')}
            </Text>
          </View>
        ) : null}
        <View style={[s.scrivi, { borderTopColor: c.bordo }]}>
          <TextInput
            style={[s.campo, { backgroundColor: c.superficie, borderColor: c.bordo, color: c.testo }]}
            value={testo}
            onChangeText={setTesto}
            placeholder={t('lavoro.chat.scrivi')}
            placeholderTextColor={c.testo3}
            multiline
            accessibilityLabel={t('lavoro.chat.messaggio')}
          />
          <Pressable
            onPress={invia}
            disabled={!testo.trim() || invio}
            style={({ pressed }) => [
              s.invia,
              { backgroundColor: testo.trim() ? c.primario : c.superficie2, opacity: pressed ? 0.8 : 1 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('lavoro.chat.invia')}
          >
            {invio ? (
              <ActivityIndicator size="small" color={c.primarioTesto} />
            ) : (
              <Ionicons name="arrow-up" size={22} color={testo.trim() ? c.primarioTesto : c.testo3} />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <Foglio aperto={aperto !== null} titolo={aperto ? nomeAllegato(aperto) : ''} chiudi={() => setAperto(null)} fatto={t('comune.chiudi')}>
        {aperto ? (
          <WebView
            source={{ uri: `${server}/web/content/${aperto.id}` }}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            startInLoadingState
            renderLoading={() => <Caricamento style={StyleSheet.absoluteFill} />}
            style={{ flex: 1, backgroundColor: c.sfondo }}
          />
        ) : null}
      </Foglio>
    </SafeAreaView>
  )
}

function nomeAllegato(a: AllegatoChat): string {
  if (a.nome) {
    return a.nome
  }
  return a.tipo.startsWith('audio/') ? t('lavoro.chat.audio') : t('lavoro.chat.allegato')
}

function iconaAllegato(tipo: string): keyof typeof Ionicons.glyphMap {
  if (tipo.startsWith('audio/')) {
    return 'mic'
  }
  if (tipo.startsWith('video/')) {
    return 'videocam'
  }
  if (tipo === 'application/pdf') {
    return 'document-text'
  }
  return 'document-attach'
}

/** Nella bolla: la foto in anteprima, gli altri file come una riga con icona e nome. Un tocco li apre. */
function Allegato({ a, server, mio, apri }: { a: AllegatoChat; server: string; mio: boolean; apri: () => void }) {
  const c = useColori()
  const nome = nomeAllegato(a)
  if (a.tipo.startsWith('image/')) {
    return (
      <Pressable onPress={apri} accessibilityRole="imagebutton" accessibilityLabel={nome}>
        <Image source={{ uri: `${server}/web/image/${a.id}?width=480` }} style={[s.foto, { backgroundColor: c.superficie2 }]} />
      </Pressable>
    )
  }
  const colore = mio ? c.primarioTesto : c.primario
  return (
    <Pressable
      onPress={apri}
      style={({ pressed }) => [s.file, { backgroundColor: mio ? 'rgba(255,255,255,0.18)' : c.superficie2, opacity: pressed ? 0.7 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={nome}
    >
      <Ionicons name={iconaAllegato(a.tipo)} size={20} color={colore} />
      <Text style={[s.fileNome, { color: mio ? c.primarioTesto : c.testo }]} numberOfLines={1}>
        {nome}
      </Text>
    </Pressable>
  )
}

/** Il motivo vero di un errore, per il registro: il messaggio all'utente resta semplice. */
function dettaglio(e: unknown): string {
  if (e instanceof ErroreOdoo) {
    return `${e.tipo}: ${e.causa || e.message}`
  }
  return e instanceof Error ? e.message : String(e)
}

/** Una spunta grigia: inviato; due grigie: arrivato; due verdi: letto (come WhatsApp). */
function Spunte({ id, letto, chiaro }: { id: number; letto: Letture; chiaro: boolean }) {
  const c = useColori()
  const visto = letto.visto >= id
  const arrivato = visto || letto.ricevuto >= id
  // Sulla bolla colorata il grigio e' il colore del testo attenuato, il verde e' acceso.
  const grigio = chiaro ? c.primarioTesto : c.testo3
  return (
    <Ionicons
      name={arrivato ? 'checkmark-done' : 'checkmark'}
      size={21}
      color={visto ? VERDE_LETTO : grigio}
      style={[s.spunte, !visto && { opacity: 0.75 }]}
      accessibilityLabel={visto ? t('lavoro.chat.letto') : arrivato ? t('lavoro.chat.ricevuto') : t('lavoro.chat.inviato')}
    />
  )
}

// Verde chiaro e acceso: si legge sia sulle bolle viola/blu sia in tema scuro.
const VERDE_LETTO = '#4CF08A'

const s = StyleSheet.create({
  pagina: { flex: 1 },
  contenuto: { paddingHorizontal: spazio.m, paddingVertical: spazio.m },
  vuoto: { textAlign: 'center', marginTop: spazio.xl, fontSize: 15 },
  giorno: { textAlign: 'center', fontSize: 12, fontWeight: '600', marginVertical: spazio.m, textTransform: 'capitalize' },
  riga: { flexDirection: 'row' },
  rigaMia: { justifyContent: 'flex-end' },
  rigaAltri: { justifyContent: 'flex-start' },
  bolla: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 7,
    borderRadius: 20,
    shadowColor: '#1B1F3B',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  autore: { fontSize: 13, fontWeight: '700', marginBottom: 2 },
  testo: { fontSize: 16, lineHeight: 21 },
  allegati: { gap: 6, marginTop: 2 },
  foto: { width: 220, height: 220, borderRadius: 14 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 40, borderRadius: 12, maxWidth: 260 },
  fileNome: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  piede: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 4, marginTop: 2, minHeight: 21 },
  ora: { fontSize: 12, opacity: 0.8 },
  spunte: { marginRight: -3, marginVertical: -2 },
  chiama: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  senzaRete: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, marginBottom: spazio.s },
  senzaReteTesto: { fontSize: 13, fontWeight: '600' },
  scrivi: { flexDirection: 'row', alignItems: 'flex-end', gap: spazio.s, padding: spazio.s, borderTopWidth: StyleSheet.hairlineWidth },
  campo: { flex: 1, minHeight: 42, maxHeight: 130, borderWidth: 1, borderRadius: 21, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 10, fontSize: 16 },
  invia: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
})
