/**
 * Numeri di telefono di VOIP AI: il principale in cima, poi le linee dirette
 * con il collaboratore e l'operatore (VoipTel o Twilio). Schede Attivi /
 * Archiviati, + per un numero nuovo, tocco per aprirlo e cambiarlo.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t, tn } from '../../i18n'
import { leggi, scrivi } from '../../odoo/archivio'
import { numeri as caricaNumeri, puoModificareNumeri, type Numero } from '../../odoo/voipai'
import { Caricamento } from '../../ui/Caricamento'
import { Pulsante } from '../../ui/Pulsante'
import { StatoVuoto } from '../../ui/StatoVuoto'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { MarchioNumero, Pillola } from '../../ui/voipai/Pezzi'
import { useApp } from '../../voip/Contesto'

export default function SchermataNumeri() {
  const c = useColori()
  const router = useRouter()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0
  const [archiviati, setArchiviati] = useState(false)
  const [lista, setLista] = useState<Numero[] | null>(() => leggi<Numero[]>(server, uid, 'voipai-numeri'))
  const [puo, setPuo] = useState(false)
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)

  const aggiorna = useCallback(async () => {
    if (!server) {
      return
    }
    try {
      const [r, p] = await Promise.all([caricaNumeri(server, archiviati), puoModificareNumeri(server)])
      setLista(r)
      setPuo(p)
      if (!archiviati) {
        scrivi(server, uid, 'voipai-numeri', r)
      }
      setErrore('')
    } catch (e) {
      setErrore(e instanceof Error ? e.message : String(e))
    }
  }, [server, uid, archiviati])

  useFocusEffect(
    useCallback(() => {
      void aggiorna()
    }, [aggiorna]),
  )

  function cambia(a: boolean) {
    if (a === archiviati) {
      return
    }
    setArchiviati(a)
    setLista(a ? null : leggi<Numero[]>(server, uid, 'voipai-numeri'))
  }

  async function tiraGiu() {
    setRicarica(true)
    await aggiorna()
    setRicarica(false)
  }

  const nuovo = () => router.push('/voipai/numero')

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata
        titolo={t('voipai.numeri')}
        sottotitolo={lista ? tn('voipai.numeri.conta', lista.length) : undefined}
        destra={
          puo ? (
            <Pressable onPress={nuovo} hitSlop={10} style={s.tasto} accessibilityRole="button" accessibilityLabel={t('voipai.numeri.nuovo')}>
              <Ionicons name="add-circle" size={30} color={c.primario} />
            </Pressable>
          ) : null
        }
      />

      <View style={s.schede}>
        {[false, true].map((a) => {
          const attivo = a === archiviati
          return (
            <Pressable
              key={String(a)}
              onPress={() => cambia(a)}
              style={[s.scheda, { backgroundColor: attivo ? c.primario : c.superficie, borderColor: attivo ? c.primario : c.bordo }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: attivo }}
            >
              <Text style={[s.schedaTesto, { color: attivo ? '#FFFFFF' : c.testo }]} numberOfLines={1}>
                {a ? t('voipai.numeri.archiviati') : t('voipai.numeri.attivi')}
              </Text>
            </Pressable>
          )
        })}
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
          refreshControl={<RefreshControl refreshing={ricarica} onRefresh={tiraGiu} tintColor={c.primario} />}
          ListEmptyComponent={
            archiviati ? (
              <StatoVuoto icona="archive" titolo={t('voipai.numeri.vuotoArchiviati')} />
            ) : (
              <StatoVuoto icona="call" titolo={t('voipai.numeri.vuoto')} testo={t('voipai.numeri.vuotoTesto')}>
                {puo ? <Pulsante testo={t('voipai.numeri.nuovo')} onPress={nuovo} /> : null}
              </StatoVuoto>
            )
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push({ pathname: '/voipai/numero', params: { id: String(item.id) } })}
              style={({ pressed }) => [s.riga, { backgroundColor: pressed ? c.superficie2 : c.superficie, borderColor: c.bordo }]}
              accessibilityRole="button"
            >
              <View style={s.rigaTesta}>
                <Text style={[s.numero, { color: c.testo }]} numberOfLines={1}>
                  {item.numero}
                </Text>
                {item.principale ? <Pillola testo={t('voipai.numeri.principale')} colore={c.primario} sfondo={c.primarioTenue} /> : null}
              </View>
              <Text style={[s.nome, { color: c.testo2 }]} numberOfLines={1}>
                {item.nome}
              </Text>
              <View style={s.rigaPiede}>
                <Ionicons name={item.collaboratore ? 'person' : 'business'} size={14} color={c.testo3} />
                <Text style={[s.chi, { color: c.testo2 }]} numberOfLines={1}>
                  {item.collaboratore?.nome || t('voipai.numeri.condiviso')}
                </Text>
                <MarchioNumero operatore={item.operatore} altezza={14} />
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  tasto: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  schede: { flexDirection: 'row', gap: spazio.s, paddingHorizontal: spazio.l, paddingVertical: spazio.m },
  scheda: { paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  schedaTesto: { fontSize: 15, fontWeight: '600' },
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  riga: { marginHorizontal: spazio.l, marginBottom: spazio.s, padding: spazio.m, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, gap: 4 },
  rigaTesta: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  numero: { flex: 1, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  nome: { fontSize: 14 },
  rigaPiede: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  chi: { flex: 1, fontSize: 14 },
})
