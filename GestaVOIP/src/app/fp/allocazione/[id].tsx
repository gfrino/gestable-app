/**
 * Un'allocation (Set Aside): quanto e' disponibile, quanto e' stato allocato e
 * pagato in tutto, su quale conto vive, e i movimenti (allocazioni dei FP,
 * pagamenti delle fatture, correzioni). Un pagamento apre la sua fattura.
 */

import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../../i18n'
import { dettaglioAllocazione, MODELLO_ALLOCAZIONE, type DettaglioAllocazione } from '../../../odoo/fp'
import { apriInOdooWeb } from '../../../ui/apriRecord'
import { Caricamento } from '../../../ui/Caricamento'
import { data } from '../../../ui/formatoCrm'
import { IconaAllocazione } from '../../../ui/formatoFp'
import { importo } from '../../../ui/formatoVendite'
import { Pulsante } from '../../../ui/Pulsante'
import { Testata } from '../../../ui/Testata'
import { raggio, spazio, useColori } from '../../../ui/tema'
import { useApp } from '../../../voip/Contesto'

const TIPI = ['allocation', 'commitment', 'payment', 'adjustment', 'reversal']

export default function SchermataAllocazione() {
  const c = useColori()
  const router = useRouter()
  const { id: idTesto } = useLocalSearchParams<{ id: string }>()
  const id = Number(idTesto) || 0
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const [a, setA] = useState<DettaglioAllocazione | null>(null)
  const [problema, setProblema] = useState('')
  const [ricarica, setRicarica] = useState(false)

  const aggiorna = useCallback(async () => {
    if (!server || !id) {
      return
    }
    try {
      const d = await dettaglioAllocazione(server, id)
      if (d) {
        setA(d)
        setProblema('')
      } else {
        setProblema(t('fp.nonTrovato'))
      }
    } catch (e) {
      setProblema(e instanceof Error ? e.message : String(e))
    }
  }, [server, id])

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

  if (!a) {
    return (
      <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
        <Testata titolo={t('fp.disponibile')} />
        {problema ? <Text style={[s.problema, { color: c.rosso }]}>{problema}</Text> : <Caricamento style={{ marginTop: spazio.xxl }} />}
      </SafeAreaView>
    )
  }

  const v = a.valuta
  const scheda = [s.scheda, { backgroundColor: c.superficie, borderColor: c.bordo }]

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={a.nome} sottotitolo={a.conto || undefined} />
      <ScrollView contentContainerStyle={s.contenuto} refreshControl={<RefreshControl refreshing={ricarica} onRefresh={() => void tiraGiu()} />}>
        <View style={[...scheda, s.testa]}>
          <IconaAllocazione nome={a.icona} lato={52} />
          <Text style={[s.etichetta, { color: c.testo2 }]}>{t('fp.disponibile')}</Text>
          <Text style={[s.grande, { color: a.saldo <= 0 ? c.rosso : c.verde }]} numberOfLines={1} adjustsFontSizeToFit>
            {importo(a.saldo, v)}
          </Text>
          <View style={s.dueNumeri}>
            <View style={s.numero}>
              <Text style={[s.etichetta, { color: c.testo3 }]}>{t('fp.allocatoTotale')}</Text>
              <Text style={[s.valore, { color: c.testo }]}>{importo(a.allocato, v)}</Text>
            </View>
            <View style={s.numero}>
              <Text style={[s.etichetta, { color: c.testo3 }]}>{t('fp.pagatoTotale')}</Text>
              <Text style={[s.valore, { color: c.testo }]}>{importo(a.pagato, v)}</Text>
            </View>
          </View>
        </View>

        <Text style={[s.sezione, { color: c.testo2 }]}>{t('fp.movimenti')}</Text>
        <View style={scheda}>
          {a.movimenti.length ? (
            a.movimenti.map((m, i) => (
              <Pressable
                key={m.id}
                onPress={m.fattura ? () => router.push({ pathname: '/fatturazione/[id]', params: { id: String(m.fattura) } }) : undefined}
                disabled={!m.fattura}
                style={({ pressed }) => [s.riga, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.bordo }, pressed && { backgroundColor: c.superficie2 }]}
                accessibilityRole={m.fattura ? 'button' : 'text'}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[s.rigaTitolo, { color: c.testo }]} numberOfLines={2}>
                    {m.partner || m.descrizione}
                  </Text>
                  <Text style={[s.rigaTesto, { color: c.testo3 }]} numberOfLines={1}>
                    {[data(m.data), TIPI.includes(m.tipo) ? t(`fp.tipo.${m.tipo}`) : m.tipo, m.partner ? m.descrizione : ''].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={[s.importo, { color: m.importo < 0 ? c.rosso : c.verde }]} numberOfLines={1}>
                  {m.importo > 0 ? '+' : ''}
                  {importo(m.importo, v)}
                </Text>
              </Pressable>
            ))
          ) : (
            <Text style={[s.vuoto, { color: c.testo3 }]}>{t('fp.nessunMovimento')}</Text>
          )}
        </View>

        <Pulsante testo={t('fp.apriInOdoo')} variante="tenue" icona="arrow-forward-circle" onPress={() => apriInOdooWeb(router, MODELLO_ALLOCAZIONE, a.id)} />
      </ScrollView>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  problema: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.m },
  scheda: { borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  testa: { alignItems: 'center', padding: spazio.l, gap: 4 },
  etichetta: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: spazio.s },
  grande: { fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  dueNumeri: { flexDirection: 'row', alignSelf: 'stretch', marginTop: spazio.s },
  numero: { flex: 1, alignItems: 'center' },
  valore: { fontSize: 16, fontWeight: '700', marginTop: 2 },
  sezione: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: spazio.s },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.m, paddingVertical: spazio.s, minHeight: 56 },
  rigaTitolo: { fontSize: 15, fontWeight: '600' },
  rigaTesto: { fontSize: 13, marginTop: 1 },
  importo: { fontSize: 15, fontWeight: '700' },
  vuoto: { fontSize: 15, padding: spazio.l, textAlign: 'center' },
})
