/** Tutti i Financial Planning, dal piu' recente: periodo, stato, entrate o quanto resta da allocare. */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t, tn } from '../../i18n'
import { leggi, scrivi } from '../../odoo/archivio'
import { pianificazioni, type Cruscotto, type Fp } from '../../odoo/fp'
import { Caricamento } from '../../ui/Caricamento'
import { data } from '../../ui/formatoCrm'
import { PillolaStato } from '../../ui/formatoFp'
import { importo } from '../../ui/formatoVendite'
import { Testata } from '../../ui/Testata'
import { spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

const CHIAVE = 'fp-elenco'

export default function SchermataElencoFp() {
  const c = useColori()
  const router = useRouter()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0
  const [lista, setLista] = useState<Fp[] | null>(() => leggi<Fp[]>(server, uid, CHIAVE))
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)
  // La valuta del cruscotto (la stessa dell'azienda), se gia' letta.
  const valuta = leggi<Cruscotto>(server, uid, 'fp-cruscotto')?.valuta || ''

  const aggiorna = useCallback(async () => {
    if (!server) {
      return
    }
    try {
      const r = await pianificazioni(server)
      setLista(r)
      scrivi(server, uid, CHIAVE, r)
      setErrore('')
    } catch (e) {
      setErrore(e instanceof Error ? e.message : String(e))
    }
  }, [server, uid])

  useFocusEffect(
    useCallback(() => {
      void aggiorna()
    }, [aggiorna]),
  )

  async function tiraGiu() {
    setRicarica(true)
    await aggiorna()
    setRicarica(false)
  }

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={t('fp.elenco')} sottotitolo={lista ? tn('fp.conta', lista.length) : undefined} />
      {errore ? <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text> : null}
      {!lista ? (
        <Caricamento style={{ marginTop: spazio.xxl }} />
      ) : (
        <FlatList
          data={lista}
          keyExtractor={(x) => String(x.id)}
          refreshControl={<RefreshControl refreshing={ricarica} onRefresh={() => void tiraGiu()} />}
          ItemSeparatorComponent={() => <View style={[s.sep, { backgroundColor: c.bordo }]} />}
          renderItem={({ item: p }) => (
            <Pressable
              onPress={() => router.push({ pathname: '/fp/[id]', params: { id: String(p.id) } })}
              style={({ pressed }) => [s.riga, pressed && { backgroundColor: c.superficie2 }]}
              accessibilityRole="button"
            >
              <View style={{ flex: 1 }}>
                <Text style={[s.titolo, { color: c.testo }]} numberOfLines={1}>
                  {p.al ? `${data(p.dal)} – ${data(p.al)}` : data(p.dal)}
                </Text>
                <Text style={[s.testo, { color: Math.abs(p.daAllocare) > 0.005 ? c.ambra : c.testo2 }]} numberOfLines={1}>
                  {Math.abs(p.daAllocare) > 0.005 ? `${t('fp.daAllocare')} ${importo(p.daAllocare, valuta)}` : `${t('fp.entrate')} ${importo(p.entrate, valuta)}`}
                </Text>
              </View>
              <PillolaStato stato={p.stato} />
              <Ionicons name="chevron-forward" size={18} color={c.testo3} />
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  errore: { fontSize: 14, paddingHorizontal: spazio.l, paddingBottom: spazio.s },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.l, paddingVertical: spazio.m, minHeight: 64 },
  titolo: { fontSize: 16, fontWeight: '600' },
  testo: { fontSize: 14, marginTop: 2 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: spazio.l },
})
