/**
 * Pagamenti (Fatturazione → menu ≡ → Pagamenti): incassi dai clienti e
 * pagamenti ai fornitori, dal piu' recente, con la ricerca. L'ultimo filtro
 * scelto resta e l'ultima copia di ogni elenco si mostra subito.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t, tn } from '../../i18n'
import { leggi, scrivi } from '../../odoo/archivio'
import { FILTRI_PAGAMENTI, pagamenti, type FiltroPagamenti, type Pagamento } from '../../odoo/pagamenti'
import { Caricamento } from '../../ui/Caricamento'
import { data } from '../../ui/formatoCrm'
import { coloreStatoPagamento, importo, testoStatoPagamento } from '../../ui/formatoFatturazione'
import { StatoVuoto } from '../../ui/StatoVuoto'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

const CHIAVE_FILTRO = 'pagamenti-filtro'

export default function SchermataPagamenti() {
  const c = useColori()
  const router = useRouter()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0
  const [filtro, setFiltro] = useState<FiltroPagamenti>(() => {
    const f = leggi<FiltroPagamenti>(server, uid, CHIAVE_FILTRO)
    return f && FILTRI_PAGAMENTI.includes(f) ? f : 'tutti'
  })
  const [testo, setTesto] = useState('')
  const [cercato, setCercato] = useState('')
  const [lista, setLista] = useState<Pagamento[] | null>(() => leggi<Pagamento[]>(server, uid, `pagamenti-${filtro}`))
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)
  const richiesta = useRef(0)

  const aggiorna = useCallback(async () => {
    if (!server) {
      return
    }
    const n = ++richiesta.current
    try {
      const r = await pagamenti(server, filtro, testo)
      if (n !== richiesta.current) {
        return
      }
      setLista(r)
      if (!testo) {
        scrivi(server, uid, `pagamenti-${filtro}`, r)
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

  // La ricerca parte quando si smette di scrivere.
  useEffect(() => {
    const x = setTimeout(() => setTesto(cercato), 350)
    return () => clearTimeout(x)
  }, [cercato])

  function cambia(f: FiltroPagamenti) {
    if (f === filtro) {
      return
    }
    setFiltro(f)
    setLista(leggi<Pagamento[]>(server, uid, `pagamenti-${f}`))
    scrivi(server, uid, CHIAVE_FILTRO, f)
  }

  async function tiraGiu() {
    setRicarica(true)
    await aggiorna()
    setRicarica(false)
  }

  // Totale solo se tutti nella stessa valuta e nella stessa direzione.
  const valuta = lista?.find((o) => o.valuta)?.valuta || ''
  const unaValuta = !!lista && lista.every((o) => !o.valuta || o.valuta === valuta)
  const totale = filtro !== 'tutti' && unaValuta ? (lista || []).reduce((x, o) => x + o.importo, 0) : 0

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata
        titolo={t('fatturazione.pagamenti')}
        sottotitolo={lista ? [tn('fatturazione.pagamentiConta', lista.length), totale ? importo(totale, valuta) : ''].filter(Boolean).join(' · ') : undefined}
      />

      <View style={[s.cerca, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
        <Ionicons name="search" size={18} color={c.testo3} />
        <TextInput
          value={cercato}
          onChangeText={setCercato}
          placeholder={t('fatturazione.cercaPagamenti')}
          placeholderTextColor={c.testo3}
          style={[s.campo, { color: c.testo }]}
          returnKeyType="search"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
      </View>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.schede}>
          {FILTRI_PAGAMENTI.map((f) => {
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
                  {t(`fatturazione.filtroPagamenti.${f}`)}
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
          ListEmptyComponent={<StatoVuoto icona={testo ? 'search' : 'card-outline'} titolo={testo ? t('fatturazione.nessunRisultato') : t('fatturazione.vuotoPagamenti')} />}
          renderItem={({ item }) => {
            const colore = coloreStatoPagamento(item.stato, c)
            return (
              <Pressable
                onPress={() => router.push({ pathname: '/fatturazione/pagamento/[id]', params: { id: String(item.id) } })}
                style={({ pressed }) => [s.riga, { backgroundColor: pressed ? c.superficie2 : c.superficie, borderColor: c.bordo }]}
                accessibilityRole="button"
              >
                <View style={[s.freccia, { backgroundColor: item.entrata ? c.verdeTenue : c.superficie2 }]}>
                  <Ionicons name={item.entrata ? 'arrow-down' : 'arrow-up'} size={18} color={item.entrata ? c.verde : c.testo2} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={s.rigaTesta}>
                    <Text style={[s.partner, { color: c.testo }]} numberOfLines={1}>
                      {item.partner || item.conto || '—'}
                    </Text>
                    <Text style={[s.importo, { color: item.entrata ? c.verde : c.testo }]} numberOfLines={1}>
                      {`${item.entrata ? '+' : '−'}${importo(item.importo, item.valuta)}`}
                    </Text>
                  </View>
                  <Text style={[s.numero, { color: c.testo2 }]} numberOfLines={1}>
                    {[data(item.data), item.conto, item.causale].filter(Boolean).join(' · ')}
                  </Text>
                  <View style={s.rigaPiede}>
                    <View style={[s.pillola, { backgroundColor: colore.sfondo }]}>
                      <Text style={[s.pillolaTesto, { color: colore.testo }]} numberOfLines={1}>
                        {testoStatoPagamento(item.stato)}
                      </Text>
                    </View>
                    <Text style={[s.piccolo, { color: c.testo3 }]} numberOfLines={1}>
                      {item.nome}
                    </Text>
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
  scheda: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth },
  schedaTesto: { fontSize: 15, fontWeight: '600' },
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, marginHorizontal: spazio.l, marginBottom: spazio.s, padding: spazio.m, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth },
  freccia: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rigaTesta: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  partner: { flex: 1, fontSize: 16, fontWeight: '700' },
  importo: { fontSize: 16, fontWeight: '700' },
  numero: { fontSize: 14 },
  rigaPiede: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, marginTop: 2 },
  pillola: { paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: 'center' },
  pillolaTesto: { fontSize: 12, fontWeight: '700' },
  piccolo: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
})
