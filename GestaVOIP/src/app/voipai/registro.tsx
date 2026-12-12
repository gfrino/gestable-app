/**
 * Registro chiamate di VOIP AI (tutta l'azienda, come nel browser): schede
 * Tutte / Ricevute / Effettuate / Perse, ricerca per numero o contatto. Ogni
 * riga dice chi, quando, quanto, e se ha risposto l'assistente AI; il tocco
 * apre la chiamata con riassunto e trascrizione.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { loc, t } from '../../i18n'
import { leggi, scrivi } from '../../odoo/archivio'
import { registro, type FiltroRegistro, type VoceRegistro } from '../../odoo/voipai'
import { Caricamento } from '../../ui/Caricamento'
import { StatoVuoto } from '../../ui/StatoVuoto'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { chiamataPersa, durata, iconaChiamata, Pillola } from '../../ui/voipai/Pezzi'
import { useApp } from '../../voip/Contesto'

const FILTRI: FiltroRegistro[] = ['tutte', 'ricevute', 'effettuate', 'perse']

/** Le date tornano dall'archivio come testo: si rifanno Date. */
function data(d: Date | string | null): Date | null {
  return d ? new Date(d) : null
}

function quando(d: Date | null): string {
  if (!d) {
    return ''
  }
  const oggi = new Date()
  const ieri = new Date()
  ieri.setDate(oggi.getDate() - 1)
  const ora = d.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === oggi.toDateString()) {
    return ora
  }
  if (d.toDateString() === ieri.toDateString()) {
    return `${t('voipai.ieri')} ${ora}`
  }
  return d.toLocaleDateString(loc(), { day: 'numeric', month: 'short' })
}

export default function SchermataRegistro() {
  const c = useColori()
  const router = useRouter()
  const param = useLocalSearchParams<{ filtro?: string }>()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0
  const [filtro, setFiltro] = useState<FiltroRegistro>(() => (FILTRI.includes(param.filtro as FiltroRegistro) ? (param.filtro as FiltroRegistro) : 'tutte'))
  const [cercato, setCercato] = useState('')
  const [testo, setTesto] = useState('')
  const [lista, setLista] = useState<VoceRegistro[] | null>(() => leggi<VoceRegistro[]>(server, uid, `voipai-registro-${filtro}`))
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)
  const richiesta = useRef(0)

  const aggiorna = useCallback(async () => {
    if (!server) {
      return
    }
    const n = ++richiesta.current
    try {
      const r = await registro(server, filtro, testo)
      if (n !== richiesta.current) {
        return
      }
      setLista(r)
      if (!testo) {
        scrivi(server, uid, `voipai-registro-${filtro}`, r)
      }
      setErrore('')
    } catch (e) {
      if (n === richiesta.current) {
        setErrore(e instanceof Error ? e.message : String(e))
      }
    }
  }, [server, uid, filtro, testo])

  useFocusEffect(
    useCallback(() => {
      void aggiorna()
    }, [aggiorna]),
  )

  useEffect(() => {
    const x = setTimeout(() => setTesto(cercato), 350)
    return () => clearTimeout(x)
  }, [cercato])

  function cambia(f: FiltroRegistro) {
    if (f === filtro) {
      return
    }
    setFiltro(f)
    setLista(leggi<VoceRegistro[]>(server, uid, `voipai-registro-${f}`))
  }

  async function tiraGiu() {
    setRicarica(true)
    await aggiorna()
    setRicarica(false)
  }

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={t('voipai.registro')} />

      <View style={[s.cerca, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
        <Ionicons name="search" size={18} color={c.testo3} />
        <TextInput
          value={cercato}
          onChangeText={setCercato}
          placeholder={t('voipai.registro.cerca')}
          placeholderTextColor={c.testo3}
          style={[s.campo, { color: c.testo }]}
          returnKeyType="search"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
      </View>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.schede}>
          {FILTRI.map((f) => {
            const attivo = f === filtro
            return (
              <Pressable
                key={f}
                onPress={() => cambia(f)}
                style={[s.scheda, { backgroundColor: attivo ? c.primario : c.superficie, borderColor: attivo ? c.primario : c.bordo }]}
                accessibilityRole="tab"
                accessibilityState={{ selected: attivo }}
              >
                <Text style={[s.schedaTesto, { color: attivo ? '#FFFFFF' : c.testo }]} numberOfLines={1}>
                  {t(`voipai.registro.${f}`)}
                </Text>
              </Pressable>
            )
          })}
        </ScrollView>
      </View>

      {errore && !lista ? (
        <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text>
      ) : !lista ? (
        <Caricamento style={{ marginTop: spazio.xxl }} />
      ) : (
        <FlatList
          data={lista}
          keyExtractor={(x) => String(x.id)}
          contentContainerStyle={{ paddingBottom: spazio.xxl }}
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={ricarica} onRefresh={tiraGiu} tintColor={c.primario} />}
          ListEmptyComponent={<StatoVuoto icona={testo ? 'search' : 'call'} titolo={testo ? t('voipai.registro.nessunRisultato') : t('voipai.registro.vuoto')} />}
          renderItem={({ item }) => {
            const icona = iconaChiamata(item, c)
            const persa = chiamataPersa(item)
            return (
              <Pressable
                onPress={() => router.push({ pathname: '/voipai/chiamata/[id]', params: { id: String(item.id) } })}
                style={({ pressed }) => [s.riga, { backgroundColor: pressed ? c.superficie2 : c.superficie, borderColor: c.bordo }]}
                accessibilityRole="button"
              >
                <View style={[s.icona, { backgroundColor: c.superficie2 }]}>
                  <Ionicons name={icona.nome} size={18} color={icona.colore} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[s.chi, { color: persa ? c.rosso : c.testo }]} numberOfLines={1}>
                    {item.contatto?.nome || item.numero || t('voipai.registro.sconosciuto')}
                  </Text>
                  <Text style={[s.dettaglio, { color: c.testo2 }]} numberOfLines={1}>
                    {[item.contatto ? item.numero : '', t(`voipai.stato.${item.stato}`), item.durata ? durata(item.durata) : '', item.operatore?.nome || '']
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <View style={s.destra}>
                  <Text style={[s.quando, { color: c.testo3 }]}>{quando(data(item.data))}</Text>
                  <View style={s.pillole}>
                    {item.lead ? <Pillola testo={t('voipai.registro.lead')} colore={c.verde} sfondo={c.verdeTenue} /> : null}
                    {item.ai ? <Pillola testo={t('voipai.registro.ai')} colore={c.primario} sfondo={c.primarioTenue} /> : null}
                  </View>
                </View>
              </Pressable>
            )
          }}
        />
      )}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  cerca: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, marginHorizontal: spazio.l, marginTop: spazio.xs, paddingHorizontal: spazio.m, borderRadius: raggio.m, borderWidth: StyleSheet.hairlineWidth },
  campo: { flex: 1, fontSize: 16, paddingVertical: 10 },
  schede: { gap: spazio.s, paddingHorizontal: spazio.l, paddingVertical: spazio.m },
  scheda: { paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  schedaTesto: { fontSize: 15, fontWeight: '600' },
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, marginHorizontal: spazio.l, marginBottom: spazio.s, padding: spazio.m, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth },
  icona: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  chi: { fontSize: 16, fontWeight: '600' },
  dettaglio: { fontSize: 13 },
  destra: { alignItems: 'flex-end', gap: 4 },
  quando: { fontSize: 13 },
  pillole: { flexDirection: 'row', gap: 4 },
})
