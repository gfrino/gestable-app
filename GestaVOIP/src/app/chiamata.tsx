/**
 * La chiamata in corso: muto, tastierino, audio, attesa, trasferisci a un collega. In arrivo (Android,
 * o aperta dall'utente) anche Rispondi e Rifiuta.
 *
 * Si apre da sola quando una chiamata parte o viene accettata e si chiude
 * quando finisce (vedi (tabs)/_layout.tsx). Su Android la apre anche la
 * notifica della chiamata in arrivo: gestavoip://chiamata?uuid=…&azione=rispondi. In alto chi c'e' dall'altra parte,
 * con la foto del contatto in Odoo (o della sua azienda) se ce l'ha, altrimenti
 * le iniziali. Sempre scura, come la schermata di chiamata del telefono.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Alert, Animated, Easing, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '../i18n'
import { colleghi as caricaColleghi, schedaContatto, type Collega, type SchedaContatto } from '../voip/api'
import { useApp, useTelefono } from '../voip/Contesto'
import { telefono, type Fase, type UscitaAudio } from '../voip/telefono'
import { useDavanti } from '../ui/davanti'
import { MarchioOperatore } from '../ui/MarchioOperatore'
import { coloriChiamata, raggio, spazio, type Colori } from '../ui/tema'

// Chiavi dei testi, tradotti al momento di mostrarli (la lingua puo' cambiare).
const FASI: Record<Fase, string> = {
  composizione: 'telefono.fase.composizione',
  squillo: 'telefono.fase.squillo',
  'in-arrivo': 'telefono.fase.inArrivo',
  collegamento: 'telefono.fase.collegamento',
  connessa: '',
  riconnessione: 'telefono.fase.riconnessione',
  finita: 'telefono.fase.finita',
}

const TONI = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']

function cronometro(inizio: number | null): string {
  if (!inizio) {
    return ''
  }
  const s = Math.max(0, Math.floor((Date.now() - inizio) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function nomeAudio(d: UscitaAudio | undefined): string {
  if (!d) {
    return t('telefono.audio')
  }
  if (d.tipo === 'vivavoce') {
    return t('telefono.vivavoce')
  }
  if (d.tipo === 'telefono') {
    return t('telefono.auricolare')
  }
  return d.nome || (d.tipo === 'cuffie' ? t('telefono.cuffie') : t('telefono.bluetooth'))
}

type PropsTasto = {
  icona: keyof typeof Ionicons.glyphMap
  testo: string
  attivo?: boolean
  onPress: () => void
  disabilitato?: boolean
  c: Colori
}

function Tasto({ icona, testo, attivo, onPress, disabilitato, c }: PropsTasto) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabilitato}
      style={s.azione}
      accessibilityRole="button"
      accessibilityLabel={testo}
      accessibilityState={{ selected: attivo, disabled: disabilitato }}
    >
      <View
        style={[
          s.azioneCerchio,
          { backgroundColor: attivo ? c.testo : 'rgba(255,255,255,0.10)', opacity: disabilitato ? 0.35 : 1 },
        ]}
      >
        <Ionicons name={icona} size={28} color={attivo ? c.sfondo : c.testo} />
      </View>
      <Text style={[s.azioneTesto, { color: c.testo2 }]} numberOfLines={1}>
        {testo}
      </Text>
    </Pressable>
  )
}

/** Rispondi / Rifiuta: grandi, come sul telefono. */
function TastoGrande({ c, colore, icona, ruota, testo, onPress }: { c: Colori; colore: string; icona: 'call'; ruota?: boolean; testo: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={s.grande} accessibilityRole="button" accessibilityLabel={testo}>
      {({ pressed }) => (
        <>
          <View style={[s.riaggancia, { backgroundColor: colore, shadowColor: colore, opacity: pressed ? 0.85 : 1 }]}>
            <Ionicons name={icona} size={34} color="#FFFFFF" style={ruota ? { transform: [{ rotate: '135deg' }] } : undefined} />
          </View>
          <Text style={[s.azioneTesto, { color: c.testo2 }]} numberOfLines={1}>
            {testo}
          </Text>
        </>
      )}
    </Pressable>
  )
}

function iniziali(nome: string): string {
  const parole = nome.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean)
  if (!parole.length) {
    return ''
  }
  const prime = parole.length > 1 ? [parole[0], parole[parole.length - 1]] : [parole[0]]
  return prime.map((p) => p[0].toUpperCase()).join('')
}

const LATO_FOTO = 136
// Distanza fra il bordo alto (sotto la barra di stato) e il centro della foto.
const CENTRO_FOTO = 150
const ALONE = [900, 700, 520, 360, 240]

/** Foto (o iniziali) con due anelli che si allargano finche' la chiamata squilla. */
function Ritratto({ foto, nome, squilla, c }: { foto: string; nome: string; squilla: boolean; c: Colori }) {
  const [onda] = useState(() => new Animated.Value(0))

  useEffect(() => {
    if (!squilla) {
      onda.stopAnimation()
      onda.setValue(0)
      return
    }
    const giro = Animated.loop(
      Animated.timing(onda, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    )
    giro.start()
    return () => giro.stop()
  }, [squilla, onda])

  const anello = (ritardo: number) => {
    const v = onda.interpolate({ inputRange: [0, 1], outputRange: [ritardo, 1 + ritardo] })
    return {
      opacity: v.interpolate({ inputRange: [0, 0.2, 1, 2], outputRange: [0, 0.45, 0, 0], extrapolate: 'clamp' }),
      transform: [{ scale: v.interpolate({ inputRange: [0, 1, 2], outputRange: [1, 1.55, 1.55], extrapolate: 'clamp' }) }],
    }
  }
  const lettere = iniziali(nome)

  return (
    <View style={s.ritratto}>
      {squilla ? (
        <>
          <Animated.View pointerEvents="none" style={[s.anello, { borderColor: c.primario }, anello(0)]} />
          <Animated.View pointerEvents="none" style={[s.anello, { borderColor: c.primario }, anello(-0.5)]} />
        </>
      ) : null}
      {foto ? (
        <Image source={{ uri: foto }} style={s.foto} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[s.foto, s.fotoVuota, { backgroundColor: c.primarioTenue }]}>
          {lettere ? (
            <Text style={[s.lettere, { color: c.primario }]}>{lettere}</Text>
          ) : (
            <Ionicons name="person" size={60} color={c.primario} />
          )}
        </View>
      )}
    </View>
  )
}

/** Cosa dire a chi parla quando la linea ha un problema. */
function avvisoChiamata(avvisi: string[], errore: string | undefined): { icona: 'alert-circle-outline' | 'cellular-outline'; testo: string } | null {
  if (errore) {
    return { icona: 'alert-circle-outline', testo: errore }
  }
  if (avvisi.includes('rete')) {
    return { icona: 'cellular-outline', testo: t('telefono.avvisoRete') }
  }
  return null
}

export default function SchermataChiamata() {
  const c = coloriChiamata
  const margini = useSafeAreaInsets()
  const { sessione } = useApp()
  const { chiamata, audio } = useTelefono()
  const audioScelto = audio.find((d) => d.scelta)
  const { uuid, azione } = useLocalSearchParams<{ uuid?: string; azione?: string }>()

  // Android: «Rispondi» nella notifica della chiamata in arrivo apre questa schermata.
  useEffect(() => {
    if (azione === 'rispondi' && uuid) {
      telefono.rispondi(String(uuid).toLowerCase())
    }
  }, [azione, uuid])
  const [trovata, setTrovata] = useState<{ numero: string; scheda: SchedaContatto | null }>({ numero: '', scheda: null })
  const numeroChiamata = chiamata?.numero || ''
  // Vale solo la scheda del numero di questa chiamata.
  const scheda = trovata.numero === numeroChiamata ? trovata.scheda : null

  // Nome, azienda e foto da Odoo: arrivano poco dopo l'apertura, intanto si
  // vede quello che ha detto il centralino.
  useEffect(() => {
    if (!sessione || !numeroChiamata) {
      return
    }
    let viva = true
    schedaContatto(sessione.server, numeroChiamata).then((r) => viva && setTrovata({ numero: numeroChiamata, scheda: r }))
    return () => {
      viva = false
    }
  }, [sessione, numeroChiamata])
  const [, setBattito] = useState(0)
  const [tastierino, setTastierino] = useState(false)
  const [toni, setToni] = useState('')
  const [sceltaAudio, setSceltaAudio] = useState(false)
  // Trasferimento: la lista dei colleghi (null = si sta caricando) e a chi si sta passando.
  const [sceltaCollega, setSceltaCollega] = useState(false)
  const [lista, setLista] = useState<Collega[] | null>(null)
  const [passando, setPassando] = useState<number | null>(null)
  const router = useRouter()
  const davanti = useDavanti()

  useEffect(() => {
    const timer = setInterval(() => setBattito((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])

  // Nessuna chiamata (finita mentre l'app era dietro, o schermata aperta da un link vecchio):
  // non si resta su una pagina vuota. Un attimo di attesa: dalla notifica Android la
  // chiamata arriva poco dopo l'apertura.
  useEffect(() => {
    if (chiamata || !davanti) {
      return
    }
    const timer = setTimeout(() => {
      if (router.canGoBack()) {
        router.back()
      } else {
        router.replace('/')
      }
    }, 1500)
    return () => clearTimeout(timer)
  }, [chiamata, router, davanti])

  if (!chiamata) {
    return <View style={{ flex: 1, backgroundColor: c.sfondo }} />
  }

  const apriColleghi = () => {
    if (!sessione) {
      return
    }
    setLista(null)
    setSceltaCollega(true)
    caricaColleghi(sessione.server)
      // Prima chi e' raggiungibile, poi per interno.
      .then((r) => setLista([...r].sort((a, b) => Number(b.available) - Number(a.available) || a.extension.localeCompare(b.extension, undefined, { numeric: true }))))
      .catch(() => setLista([]))
  }

  const passaA = async (collega: Collega) => {
    setPassando(collega.id)
    try {
      await telefono.trasferisci(collega)
      setSceltaCollega(false)
    } catch (e) {
      Alert.alert(t('telefono.trasferimentoNonRiuscito'), e instanceof Error ? e.message : '')
    } finally {
      setPassando(null)
    }
  }

  const connessa = chiamata.fase === 'connessa'
  const squilla = ['composizione', 'squillo', 'in-arrivo'].includes(chiamata.fase)
  const inArrivo = chiamata.fase === 'in-arrivo'
  const stato = chiamata.trasferitaA
    ? t('telefono.passataA', { nome: chiamata.trasferitaA })
    : connessa ? cronometro(chiamata.inizio) : FASI[chiamata.fase] ? t(FASI[chiamata.fase]) : ''
  const nome = scheda?.nome || chiamata.nome || ''
  const avviso = avvisoChiamata(chiamata.avvisi, chiamata.errore)
  const colorePunto = chiamata.fase === 'riconnessione' ? c.ambra : connessa ? c.verde : c.testo3

  return (
    <View style={[s.pagina, { backgroundColor: c.sfondo }]}>
      {scheda?.foto ? (
        <>
          <Image source={{ uri: scheda.foto }} style={StyleSheet.absoluteFill} blurRadius={60} resizeMode="cover" />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,16,24,0.72)' }]} />
        </>
      ) : (
        // Luce viola che sfuma: cerchi concentrici sulla foto, ognuno appena
        // visibile, cosi' il bordo non si vede.
        ALONE.map((lato) => (
          <View
            key={lato}
            pointerEvents="none"
            style={[
              s.alone,
              { width: lato, height: lato, borderRadius: lato / 2, top: margini.top + CENTRO_FOTO - lato / 2, backgroundColor: c.primario },
            ]}
          />
        ))
      )}
      <View style={[s.contenuto, { paddingTop: margini.top, paddingBottom: margini.bottom, paddingLeft: margini.left, paddingRight: margini.right }]}>
      <View style={s.testa}>
        <View style={s.direzione}>
          <Ionicons
            name={chiamata.direzione === 'entrata' ? 'arrow-down' : 'arrow-up'}
            size={13}
            color={c.testo2}
            style={{ transform: [{ rotate: '45deg' }] }}
          />
          <Text style={[s.direzioneTesto, { color: c.testo2 }]} numberOfLines={1}>
            {chiamata.direzione === 'entrata' ? t('telefono.inArrivo') : t('telefono.inUscita')}
          </Text>
        </View>

        <Ritratto foto={scheda?.foto || ''} nome={nome} squilla={squilla} c={c} />

        <Text style={[s.nome, { color: c.testo }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>
          {nome || chiamata.numero || t('telefono.sconosciuto')}
        </Text>
        {scheda?.azienda ? (
          <Text style={[s.azienda, { color: c.testo2 }]} numberOfLines={1}>
            {scheda.azienda}
          </Text>
        ) : null}
        {nome ? (
          <Text style={[s.numero, { color: c.testo3 }]} numberOfLines={1}>
            {chiamata.numero}
          </Text>
        ) : null}

        <View style={[s.pillola, { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
          <View style={[s.punto, { backgroundColor: colorePunto }]} />
          <Text style={[s.stato, { color: chiamata.fase === 'riconnessione' ? c.ambra : c.testo }]}>
            {stato}
            {chiamata.attesa ? t('telefono.inAttesa') : ''}
          </Text>
        </View>
        {avviso ? (
          <View style={[s.avviso, { backgroundColor: 'rgba(245,166,35,0.16)' }]} accessibilityLiveRegion="polite">
            <Ionicons name={avviso.icona} size={16} color={chiamata.errore ? c.rosso : c.ambra} />
            <Text style={[s.avvisoTesto, { color: c.testo }]}>{avviso.testo}</Text>
          </View>
        ) : null}
      </View>

      {tastierino ? (
        <View style={s.toni}>
          <Text style={[s.toniTesto, { color: c.testo }]} numberOfLines={1}>
            {toni}
          </Text>
          <View style={s.toniGriglia}>
            {TONI.map((tono) => (
              <Pressable
                key={tono}
                onPress={() => {
                  setToni((v) => v + tono)
                  void telefono.toni(tono)
                }}
                style={({ pressed }) => [s.tono, { backgroundColor: pressed ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.08)' }]}
              >
                <Text style={[s.tonoTesto, { color: c.testo }]}>{tono}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : inArrivo ? (
        <View style={s.griglia} />
      ) : (
        <View style={s.griglia}>
          <Tasto c={c} icona="mic-off" testo={t('telefono.muto')} attivo={chiamata.muto} onPress={() => void telefono.muto()} disabilitato={!connessa} />
          <Tasto c={c} icona="keypad" testo={t('telefono.tastierino')} onPress={() => setTastierino(true)} disabilitato={!connessa} />
          <Tasto
            c={c}
            icona={audioScelto?.tipo === 'vivavoce' ? 'volume-high' : audioScelto?.tipo === 'bluetooth' ? 'bluetooth' : 'volume-medium'}
            testo={nomeAudio(audioScelto)}
            attivo={audioScelto?.tipo === 'vivavoce'}
            onPress={() => setSceltaAudio(true)}
            disabilitato={audio.length < 2}
          />
          <Tasto c={c} icona="pause" testo={t('telefono.attesa')} attivo={chiamata.attesa} onPress={() => void telefono.attesa()} disabilitato={!connessa} />
          <Tasto c={c} icona="arrow-redo" testo={t('telefono.trasferisci')} onPress={apriColleghi} disabilitato={!connessa || !!chiamata.trasferitaA} />
        </View>
      )}

      {inArrivo ? (
        <View style={s.piede}>
          <TastoGrande c={c} colore={c.rosso} icona="call" ruota testo={t('telefono.rifiuta')} onPress={() => telefono.rifiuta()} />
          <TastoGrande c={c} colore={c.verde} icona="call" testo={t('telefono.rispondi')} onPress={() => telefono.rispondi()} />
        </View>
      ) : (
      <View style={s.piede}>
        {tastierino ? (
          <Pressable onPress={() => setTastierino(false)} style={s.lato} hitSlop={12}>
            <Text style={{ color: c.primario, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>
              {t('telefono.nascondi')}
            </Text>
          </Pressable>
        ) : (
          <View style={s.lato} />
        )}
        <Pressable
          onPress={() => void telefono.riaggancia()}
          style={({ pressed }) => [s.riaggancia, { backgroundColor: c.rosso, opacity: pressed ? 0.85 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel={t('telefono.riaggancia')}
        >
          <Ionicons name="call" size={34} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
        </Pressable>
        <View style={s.lato} />
      </View>
      )}

      <View style={s.marchio}>
        <MarchioOperatore colore={c.testo3} altezza={18} />
      </View>
      </View>

      <Modal visible={sceltaAudio} transparent animationType="fade" onRequestClose={() => setSceltaAudio(false)}>
        <Pressable style={s.velo} onPress={() => setSceltaAudio(false)}>
          <View style={[s.foglio, { backgroundColor: c.superficie }]}>
            {audio.map((d) => (
              <Pressable
                key={`${d.tipo}:${d.nome}`}
                style={s.foglioVoce}
                onPress={() => {
                  setSceltaAudio(false)
                  void telefono.scegliAudio(d)
                }}
              >
                <Text style={[s.foglioTesto, { color: c.testo }]}>{nomeAudio(d)}</Text>
                {d.scelta ? <Ionicons name="checkmark" size={22} color={c.primario} /> : null}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>

      <Modal visible={sceltaCollega} transparent animationType="fade" onRequestClose={() => setSceltaCollega(false)}>
        <Pressable style={s.velo} onPress={() => passando === null && setSceltaCollega(false)}>
          <Pressable style={[s.foglio, { backgroundColor: c.superficie, maxHeight: '70%' }]} onPress={() => undefined}>
            <Text style={[s.foglioTitolo, { color: c.testo }]}>{t('telefono.passaA')}</Text>
            {lista === null ? (
              <ActivityIndicator color={c.primario} style={{ padding: spazio.xl }} />
            ) : lista.length === 0 ? (
              <Text style={[s.foglioTesto, { color: c.testo2, paddingHorizontal: spazio.xl, paddingVertical: spazio.l }]}>
                {t('telefono.nessunCollega')}
              </Text>
            ) : (
              <ScrollView>
                {lista.map((g) => (
                  <Pressable
                    key={g.id}
                    style={({ pressed }) => [s.foglioVoce, { opacity: passando !== null && passando !== g.id ? 0.4 : pressed ? 0.7 : 1 }]}
                    disabled={passando !== null}
                    onPress={() => void passaA(g)}
                    accessibilityRole="button"
                    accessibilityLabel={t('telefono.passaAcollega', { nome: g.name })}
                  >
                    <View style={[s.punto, { backgroundColor: g.available ? c.verde : c.testo3 }]} />
                    <Text style={[s.foglioTesto, { color: c.testo, flex: 1 }]} numberOfLines={1}>
                      {g.name}
                    </Text>
                    {g.extension ? <Text style={[s.foglioTesto, { color: c.testo3 }]}>{g.extension}</Text> : null}
                    {passando === g.id ? <ActivityIndicator color={c.primario} /> : null}
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>

    </View>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1, overflow: 'hidden' },
  contenuto: { flex: 1, paddingHorizontal: spazio.xl },
  // Luce viola dietro la foto quando la foto non c'e'.
  alone: { position: 'absolute', alignSelf: 'center', opacity: 0.045 },
  testa: { alignItems: 'center', paddingTop: spazio.xl, gap: spazio.xs },
  direzione: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: spazio.l },
  direzioneTesto: { fontSize: 13, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  ritratto: { width: LATO_FOTO, height: LATO_FOTO, alignItems: 'center', justifyContent: 'center', marginBottom: spazio.l },
  anello: { position: 'absolute', width: LATO_FOTO, height: LATO_FOTO, borderRadius: LATO_FOTO / 2, borderWidth: 2 },
  foto: { width: LATO_FOTO, height: LATO_FOTO, borderRadius: LATO_FOTO / 2, borderWidth: 3, borderColor: 'rgba(255,255,255,0.14)' },
  fotoVuota: { alignItems: 'center', justifyContent: 'center' },
  lettere: { fontSize: 50, fontWeight: '600', letterSpacing: 1 },
  nome: { fontSize: 30, fontWeight: '700', textAlign: 'center', letterSpacing: -0.3 },
  azienda: { fontSize: 17, fontWeight: '500' },
  numero: { fontSize: 15, fontVariant: ['tabular-nums'], marginTop: 2 },
  pillola: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, paddingHorizontal: spazio.l, paddingVertical: 7, borderRadius: raggio.tondo, marginTop: spazio.l },
  stato: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  griglia: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignContent: 'center', rowGap: spazio.xl, columnGap: spazio.l },
  azione: { width: '28%', alignItems: 'center', gap: spazio.s },
  azioneCerchio: { width: 74, height: 74, borderRadius: 37, alignItems: 'center', justifyContent: 'center' },
  azioneTesto: { fontSize: 13, fontWeight: '500' },
  toni: { flex: 1, justifyContent: 'center' },
  toniTesto: { fontSize: 28, textAlign: 'center', minHeight: 36, marginBottom: spazio.l },
  toniGriglia: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spazio.m },
  tono: { width: '30%', aspectRatio: 1.6, borderRadius: raggio.l, alignItems: 'center', justifyContent: 'center' },
  tonoTesto: { fontSize: 28, fontWeight: '500' },
  piede: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spazio.xl },
  marchio: { paddingBottom: spazio.m, alignItems: 'center' },
  grande: { alignItems: 'center', gap: spazio.s, width: 110 },
  lato: { width: 90, alignItems: 'center' },
  riaggancia: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF5C61',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
  },
  velo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  foglio: { borderTopLeftRadius: raggio.l, borderTopRightRadius: raggio.l, paddingVertical: spazio.m, paddingBottom: spazio.xxl },
  foglioTitolo: { fontSize: 17, fontWeight: '700', paddingHorizontal: spazio.xl, paddingVertical: spazio.m },
  foglioVoce: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.xl, paddingVertical: spazio.l },
  foglioTesto: { fontSize: 17 },
  punto: { width: 8, height: 8, borderRadius: 4 },
  avviso: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spazio.s,
    marginTop: spazio.m,
    marginHorizontal: spazio.xl,
    paddingHorizontal: spazio.m,
    paddingVertical: spazio.s,
    borderRadius: raggio.m,
    maxWidth: 420,
  },
  avvisoTesto: { flex: 1, fontSize: 14, lineHeight: 19 },
})
