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
  Modal,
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
import { File, Paths } from 'expo-file-system'
import { Foglio } from '../../ui/Foglio'
import { loc, t } from '../../i18n'
import {
  altroNellaChat,
  coloreAccount,
  infoWhatsapp,
  inviaChat,
  letture,
  messaggiChat,
  nomeWhatsapp,
  numeroDelPartner,
  segnaLetta,
  statoWhatsapp,
  type InfoWhatsapp,
  type Letture,
  type AllegatoChat,
  type MessaggioChat,
  urlFileAllegato,
  urlImmagineAllegato,
} from '../../odoo/lavoro'
import { PillolaAccount, VERDE_WHATSAPP } from '../../ui/BadgeWhatsapp'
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
  // WhatsApp: si legge da Odoo (una notifica o un record possono aprire la chat con un altro tipo).
  const [wa, setWa] = useState<InfoWhatsapp | null>(null)
  const conSpunte = tipo === 'chat' || tipo === 'group' || !!wa
  const [letto, setLetto] = useState<Letture>({ visto: 0, ricevuto: 0 })
  const [nonPartiti, setNonPartiti] = useState<Set<number>>(new Set())
  // Chat a due: chi chiamare (interno del collega o il suo numero).
  const [chiamata, setChiamata] = useState<{ numero: string; nome: string } | null>(null)
  // Foto aperta a schermo intero, o file (PDF, vocale, video) aperto in un foglio.
  const [foto, setFoto] = useState<AllegatoChat | null>(null)
  const [file, setFile] = useState<AllegatoChat | null>(null)
  // Un video si scarica prima sul telefono: il lettore di iOS non usa la sessione di Odoo della WebView.
  const [locale, setLocale] = useState('')
  const lista = useRef<FlatList<MessaggioChat>>(null)
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0

  async function apriFile(a: AllegatoChat) {
    setLocale('')
    setFile(a)
    if (!a.tipo.startsWith('video/')) {
      return
    }
    try {
      setLocale(await scaricaVideo(server, a))
    } catch (e) {
      setFile(null)
      segnalaErrore(e, 'chat: video')
      Alert.alert(t('lavoro.chat.file'), t('lavoro.chat.videoNonApre'))
    }
  }

  const carica = useCallback(async () => {
    if (!server || !canale) {
      return
    }
    try {
      const m = await messaggiChat(server, uid, canale)
      let l: Letture | null = null
      if (wa) {
        const st = await statoWhatsapp(server, m.filter((x) => x.mio).map((x) => x.id))
        l = st
        setNonPartiti(st.errori)
      } else if (conSpunte) {
        l = await letture(server, uid, canale).catch(() => null)
      }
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
  }, [server, uid, canale, aggiorna, conSpunte, wa])

  useEffect(() => {
    if (!server || !canale) {
      return
    }
    let valido = true
    infoWhatsapp(server, canale)
      .then((info) => {
        if (!valido || !info) {
          return
        }
        setWa(info)
        if (info.numero) {
          setChiamata({ numero: info.numero, nome: nomeWhatsapp(nome || '') })
        }
      })
      .catch(() => undefined)
    return () => {
      valido = false
    }
  }, [server, canale, nome])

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
      await inviaChat(server, canale, htmlDaTesto(pulito), !!wa)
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
        titolo={
          wa || tipo === 'whatsapp'
            ? nomeWhatsapp(nome || t('lavoro.whatsapp.app'))
            : tipo === 'chat'
              ? nome || t('lavoro.chat.chat')
              : `# ${nome || t('lavoro.chat.canale')}`
        }
        sottotitolo={wa ? [t('lavoro.whatsapp.app'), wa.numero].filter(Boolean).join(' · ') : undefined}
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
      {wa?.account ? (
        <View style={s.account}>
          <PillolaAccount nome={wa.account} colore={coloreAccount(wa.account)} piena />
        </View>
      ) : null}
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
                      {!item.mio && !stessoAutore && tipo !== 'chat' && !(wa && !wa.gruppo) ? (
                        <Text style={[s.autore, { color: c.primario }]} numberOfLines={1}>
                          {item.autore}
                        </Text>
                      ) : null}
                      {corpo ? (
                        <Text style={[s.testo, { color: item.mio ? c.primarioTesto : c.testo }]}>{corpo}</Text>
                      ) : null}
                      {item.illeggibile ? (
                        <Text style={[s.allegato, { color: item.mio ? c.primarioTesto : c.testo2 }]}>
                          {t('lavoro.chat.illeggibile')}
                        </Text>
                      ) : null}
                      {item.allegati.map((a) =>
                        a.tipo.startsWith('image/') ? (
                          <Pressable
                            key={a.id}
                            onPress={() => setFoto(a)}
                            accessibilityRole="imagebutton"
                            accessibilityLabel={t('lavoro.chat.foto')}
                            style={s.fotoTocco}
                          >
                            <Image
                              source={{ uri: urlImmagineAllegato(server, a.id, 600) }}
                              style={[s.foto, { backgroundColor: item.mio ? 'rgba(255,255,255,0.18)' : c.superficie2 }]}
                              resizeMode="cover"
                            />
                          </Pressable>
                        ) : (
                          <Pressable
                            key={a.id}
                            onPress={() => void apriFile(a)}
                            accessibilityRole="button"
                            style={[s.file, { backgroundColor: item.mio ? 'rgba(255,255,255,0.18)' : c.superficie2 }]}
                          >
                            <Ionicons name={iconaFile(a.tipo)} size={20} color={item.mio ? c.primarioTesto : c.primario} />
                            <Text style={[s.fileNome, { color: item.mio ? c.primarioTesto : c.testo }]} numberOfLines={1}>
                              {a.nome || t('lavoro.chat.file')}
                            </Text>
                          </Pressable>
                        ),
                      )}
                      <View style={s.piede}>
                        <Text style={[s.ora, { color: item.mio ? c.primarioTesto : c.testo3 }]}>
                          {item.data ? oraBreve(item.data) : null}
                        </Text>
                        {item.mio && nonPartiti.has(item.id) ? (
                          <Ionicons
                            name="alert-circle"
                            size={17}
                            color={c.primarioTesto}
                            accessibilityLabel={t('lavoro.whatsapp.nonPartito')}
                          />
                        ) : item.mio && conSpunte ? (
                          <Spunte id={item.id} letto={letto} chiaro={item.mio} />
                        ) : null}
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
        {wa?.chiusa ? (
          <View style={[s.chiusa, { backgroundColor: c.superficie, borderTopColor: c.bordo }]}>
            <Ionicons name="time-outline" size={18} color={c.testo2} />
            <Text style={[s.chiusaTesto, { color: c.testo2 }]}>{t('lavoro.whatsapp.chiusa')}</Text>
          </View>
        ) : (
        <View style={[s.scrivi, { borderTopColor: c.bordo }]}>
          <TextInput
            style={[s.campo, { backgroundColor: c.superficie, borderColor: c.bordo, color: c.testo }]}
            value={testo}
            onChangeText={setTesto}
            placeholder={wa ? t('lavoro.whatsapp.scrivi') : t('lavoro.chat.scrivi')}
            placeholderTextColor={c.testo3}
            multiline
            accessibilityLabel={t('lavoro.chat.messaggio')}
          />
          <Pressable
            onPress={invia}
            disabled={!testo.trim() || invio}
            style={({ pressed }) => [
              s.invia,
              { backgroundColor: testo.trim() ? (wa ? VERDE_WHATSAPP : c.primario) : c.superficie2, opacity: pressed ? 0.8 : 1 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('lavoro.chat.invia')}
          >
            {invio ? (
              <ActivityIndicator size="small" color={c.primarioTesto} />
            ) : (
              <Ionicons name="arrow-up" size={22} color={testo.trim() ? (wa ? '#FFFFFF' : c.primarioTesto) : c.testo3} />
            )}
          </Pressable>
        </View>
        )}
      </KeyboardAvoidingView>
      <Modal visible={foto !== null} animationType="fade" onRequestClose={() => setFoto(null)} supportedOrientations={['portrait', 'landscape']}>
        <Pressable style={s.schermoNero} onPress={() => setFoto(null)} accessibilityLabel={t('comune.chiudi')}>
          {foto ? <Image source={{ uri: urlImmagineAllegato(server, foto.id, 1600) }} style={StyleSheet.absoluteFill} resizeMode="contain" /> : null}
          <View style={s.chiudiFoto}>
            <Ionicons name="close" size={26} color="#fff" />
          </View>
        </Pressable>
      </Modal>
      <Foglio aperto={file !== null} titolo={file?.nome || t('lavoro.chat.file')} chiudi={() => setFile(null)} fatto={t('comune.chiudi')}>
        {file && file.tipo.startsWith('video/') ? (
          locale ? (
            <WebView
              source={{ uri: locale }}
              originWhitelist={['*']}
              allowingReadAccessToURL={Paths.cache.uri}
              allowFileAccess
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              style={{ flex: 1, backgroundColor: '#000' }}
            />
          ) : (
            <Caricamento style={StyleSheet.absoluteFill} />
          )
        ) : file ? (
          // Il file si apre con la sessione di Odoo del telefono (cookie condivisi, come la scheda Odoo).
          <WebView
            source={{ uri: urlFileAllegato(server, file.id) }}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            allowsInlineMediaPlayback
            startInLoadingState
            renderLoading={() => <Caricamento style={StyleSheet.absoluteFill} />}
            style={{ flex: 1, backgroundColor: c.sfondo }}
          />
        ) : null}
      </Foglio>
    </SafeAreaView>
  )
}

/** Estensione del video: il lettore la vuole, e i video di WhatsApp arrivano senza («video_AC5B…»). */
function estensioneVideo(a: AllegatoChat): string {
  const dalNome = /\.(mp4|m4v|mov|3gp|3g2|webm)$/i.exec(a.nome)
  if (dalNome) return dalNome[1].toLowerCase()
  if (a.tipo.includes('3gpp2')) return '3g2'
  if (a.tipo.includes('3gpp')) return '3gp'
  if (a.tipo.includes('quicktime')) return 'mov'
  if (a.tipo.includes('webm')) return 'webm'
  return 'mp4'
}

/** Scarica il video con la sessione di Odoo e lo tiene in cache: torna l'indirizzo locale. */
async function scaricaVideo(server: string, a: AllegatoChat): Promise<string> {
  const f = new File(Paths.cache, `video-${a.id}.${estensioneVideo(a)}`)
  if (f.exists && (f.size || 0) > 0) {
    return f.uri
  }
  const r = await fetch(urlFileAllegato(server, a.id), { credentials: 'include' })
  if (!r.ok || (r.headers.get('content-type') || '').includes('text/html')) {
    throw new Error(`video ${a.id}: HTTP ${r.status} ${r.headers.get('content-type') || ''}`)
  }
  const dati = new Uint8Array(await r.arrayBuffer())
  if (f.exists) {
    f.delete()
  }
  f.create()
  f.write(dati)
  return f.uri
}

/** Icona di un file allegato secondo il tipo. */
function iconaFile(tipo: string): keyof typeof Ionicons.glyphMap {
  if (tipo.startsWith('audio/')) return 'mic'
  if (tipo.startsWith('video/')) return 'videocam'
  if (tipo === 'application/pdf') return 'document-text'
  return 'document-attach'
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
  allegato: { fontSize: 13, marginTop: 4, fontStyle: 'italic' },
  fotoTocco: { marginTop: 4 },
  foto: { width: 230, height: 230, borderRadius: 14 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 12, maxWidth: 240 },
  fileNome: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  schermoNero: { flex: 1, backgroundColor: '#000' },
  chiudiFoto: { position: 'absolute', top: 54, right: 18, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  piede: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 4, marginTop: 2, minHeight: 21 },
  ora: { fontSize: 12, opacity: 0.8 },
  spunte: { marginRight: -3, marginVertical: -2 },
  chiama: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  senzaRete: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, marginBottom: spazio.s },
  senzaReteTesto: { fontSize: 13, fontWeight: '600' },
  scrivi: { flexDirection: 'row', alignItems: 'flex-end', gap: spazio.s, padding: spazio.s, borderTopWidth: StyleSheet.hairlineWidth },
  campo: { flex: 1, minHeight: 42, maxHeight: 130, borderWidth: 1, borderRadius: 21, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 10, fontSize: 16 },
  account: { alignItems: 'center', paddingTop: spazio.s },
  chiusa: { flexDirection: 'row', alignItems: 'flex-start', gap: spazio.s, padding: spazio.m, borderTopWidth: StyleSheet.hairlineWidth },
  chiusaTesto: { flex: 1, fontSize: 14, lineHeight: 19 },
  invia: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
})
