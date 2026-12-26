/**
 * Gli appuntamenti di un contatto, aperti dalla sua scheda: i prossimi e i
 * passati, con il + per uno nuovo in cui e' gia' invitato.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, SectionList, StyleSheet, Text } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import { eventiContatto, oraBreve, type Evento } from '../../odoo/calendario'
import { Caricamento } from '../../ui/Caricamento'
import { data, giornoIso } from '../../ui/formatoCrm'
import { Pulsante } from '../../ui/Pulsante'
import { StatoVuoto } from '../../ui/StatoVuoto'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

export default function AppuntamentiContatto() {
  const c = useColori()
  const router = useRouter()
  const { contatto, contattoNome } = useLocalSearchParams<{ contatto: string; contattoNome?: string }>()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const [liste, setListe] = useState<{ prossimi: Evento[]; passati: Evento[] } | null>(null)
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)

  const aggiorna = useCallback(async () => {
    try {
      setListe(await eventiContatto(server, Number(contatto)))
      setErrore('')
    } catch (e) {
      setErrore(e instanceof Error ? e.message : String(e))
    }
  }, [server, contatto])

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

  const nuovo = () => router.push({ pathname: '/calendario/nuovo', params: { contatto, contattoNome: contattoNome || '' } })
  const sezioni = liste
    ? [
        { titolo: t('schede.prossimi'), data: liste.prossimi },
        { titolo: t('schede.passati'), data: liste.passati },
      ].filter((x) => x.data.length)
    : []

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata
        titolo={contattoNome ? t('schede.perCliente', { nome: contattoNome }) : t('schede.appuntamenti')}
        sottotitolo={contattoNome ? t('schede.appuntamenti') : undefined}
        destra={
          <Pressable
            onPress={nuovo}
            hitSlop={10}
            style={({ pressed }) => [s.tasto, { backgroundColor: pressed ? c.primarioTenue : 'transparent' }]}
            accessibilityRole="button"
            accessibilityLabel={t('calendario.nuovo')}
          >
            <Ionicons name="add-circle" size={30} color={c.primario} />
          </Pressable>
        }
      />
      {errore && !liste ? (
        <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text>
      ) : !liste ? (
        <Caricamento style={{ marginTop: spazio.xxl }} />
      ) : (
        <SectionList
          sections={sezioni}
          keyExtractor={(x) => String(x.id)}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingBottom: spazio.xxl }}
          refreshControl={<RefreshControl refreshing={ricarica} onRefresh={tiraGiu} tintColor={c.primario} />}
          ListEmptyComponent={
            <StatoVuoto icona="calendar-outline" titolo={t('calendario.nessunAppuntamento')}>
              <Pulsante testo={t('calendario.nuovo')} onPress={nuovo} />
            </StatoVuoto>
          }
          renderSectionHeader={({ section }) => <Text style={[s.sezione, { color: c.testo2 }]}>{section.titolo}</Text>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push({ pathname: '/calendario/[id]', params: { id: String(item.id) } })}
              style={({ pressed }) => [s.riga, { backgroundColor: pressed ? c.superficie2 : c.superficie, borderColor: c.bordo }]}
              accessibilityRole="button"
            >
              <Text style={[s.titolo, { color: c.testo }]} numberOfLines={2}>
                {item.titolo}
              </Text>
              <Text style={[s.sotto, { color: c.testo2 }]} numberOfLines={1}>
                {[
                  data(item.tuttoIlGiorno ? item.dal : giornoIso(item.inizio)),
                  item.tuttoIlGiorno ? t('calendario.tuttoIlGiorno') : `${oraBreve(item.inizio)} – ${oraBreve(item.fine)}`,
                  item.luogo,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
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
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  sezione: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, paddingHorizontal: spazio.l, paddingTop: spazio.l, paddingBottom: spazio.s },
  riga: { marginHorizontal: spazio.l, marginBottom: spazio.s, padding: spazio.m, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, gap: 4 },
  titolo: { fontSize: 16, fontWeight: '600', lineHeight: 21 },
  sotto: { fontSize: 14 },
})
