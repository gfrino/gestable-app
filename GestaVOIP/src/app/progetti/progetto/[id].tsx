/**
 * Un progetto: le sue attivita' divise per fase, come le colonne del kanban di
 * Odoo; schede Aperte / Le mie / Chiuse, ricerca, stella dei preferiti e il +
 * per una nuova attivita' in questo progetto.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t, tn } from '../../../i18n'
import {
  cambiaPreferito,
  conteggi,
  elencoAttivita,
  fasi as caricaFasi,
  LIMITE,
  MODELLO_PROGETTO,
  progetto as caricaProgetto,
  type Attivita,
  type Conteggi,
  type Fase,
  type Filtro,
  type Progetto,
} from '../../../odoo/progetti'
import { apriInOdooWeb } from '../../../ui/apriRecord'
import { Caricamento } from '../../../ui/Caricamento'
import { Cerca, Schede, type Scheda } from '../../../ui/progetti/Barre'
import { RigaAttivita } from '../../../ui/progetti/RigaAttivita'
import { Pulsante } from '../../../ui/Pulsante'
import { StatoVuoto } from '../../../ui/StatoVuoto'
import { Testata } from '../../../ui/Testata'
import { spazio, useColori } from '../../../ui/tema'
import { useApp } from '../../../voip/Contesto'

type Vista = Extract<Filtro, 'aperte' | 'mie' | 'chiuse'>
type Sezione = { chiave: string; titolo: string; data: Attivita[] }

/** Le attivita' nell'ordine delle fasi di Odoo; quelle in altre fasi (o senza) in fondo. */
function perFase(lista: Attivita[], fasi: Fase[]): Sezione[] {
  const sezioni: Sezione[] = fasi.map((f) => ({ chiave: String(f.id), titolo: f.nome, data: [] }))
  for (const a of lista) {
    const chiave = String(a.faseId || 0)
    let x = sezioni.find((y) => y.chiave === chiave)
    if (!x) {
      x = { chiave, titolo: a.fase || t('progetti.senzaFase'), data: [] }
      sezioni.push(x)
    }
    x.data.push(a)
  }
  return sezioni.filter((x) => x.data.length)
}

export default function SchermataProgetto() {
  const c = useColori()
  const router = useRouter()
  const { id: idTesto } = useLocalSearchParams<{ id: string }>()
  const id = Number(idTesto)
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0
  const [pr, setPr] = useState<Progetto | null>(null)
  const [vista, setVista] = useState<Vista>('aperte')
  const [testo, setTesto] = useState('')
  const [cercato, setCercato] = useState('')
  const [lista, setLista] = useState<Attivita[] | null>(null)
  const [fasi, setFasi] = useState<Fase[]>([])
  const [numeri, setNumeri] = useState<Conteggi | null>(null)
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)
  const richiesta = useRef(0)

  const aggiorna = useCallback(async () => {
    if (!server || !id) {
      return
    }
    const n = ++richiesta.current
    try {
      const [p, r, f, conti] = await Promise.all([
        caricaProgetto(server, id),
        elencoAttivita(server, uid, vista, testo, id),
        caricaFasi(server, id).catch(() => [] as Fase[]),
        testo ? null : conteggi(server, uid, id).catch(() => null),
      ])
      if (n !== richiesta.current) {
        return
      }
      setPr(p)
      setLista(r)
      setFasi(f)
      if (conti) {
        setNumeri(conti)
      }
      setErrore(p ? '' : t('progetti.nonTrovata'))
    } catch (e) {
      if (n === richiesta.current) {
        setErrore(e instanceof Error ? e.message : String(e))
      }
    }
  }, [server, uid, id, vista, testo])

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

  function cambia(v: Vista) {
    if (v !== vista) {
      setVista(v)
      setLista(null)
    }
  }

  async function tiraGiu() {
    setRicarica(true)
    await aggiorna()
    setRicarica(false)
  }

  async function preferito() {
    if (!pr) {
      return
    }
    setPr({ ...pr, preferito: !pr.preferito })
    try {
      await cambiaPreferito(server, pr.id, !pr.preferito)
    } catch (e) {
      setPr(pr)
      Alert.alert(t('progetti.nonSalvata'), e instanceof Error ? e.message : String(e))
    }
  }

  const schede: Scheda<Vista>[] = [
    { chiave: 'aperte', nome: t('progetti.filtroProgetto.aperte'), numero: numeri?.aperte },
    { chiave: 'mie', nome: t('progetti.filtro.mie'), numero: numeri?.mie },
    { chiave: 'chiuse', nome: t('progetti.filtro.chiuse') },
  ]
  const quante = lista?.length || 0

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata
        titolo={pr?.nome || t('progetti.progetto')}
        sottotitolo={
          lista ? [pr?.cliente, quante >= LIMITE ? t('progetti.contaTante', { n: quante }) : tn('progetti.conta', quante)].filter(Boolean).join(' · ') : undefined
        }
        destra={
          pr ? (
            <View style={s.tasti}>
              <Pressable
                onPress={() => void preferito()}
                hitSlop={6}
                style={s.tasto}
                accessibilityRole="button"
                accessibilityLabel={pr.preferito ? t('progetti.togliPreferito') : t('progetti.aggiungiPreferito')}
              >
                <Ionicons name={pr.preferito ? 'star' : 'star-outline'} size={24} color={pr.preferito ? '#D9A400' : c.testo2} />
              </Pressable>
              <Pressable
                onPress={() => router.push({ pathname: '/progetti/nuova', params: { progetto: String(pr.id), progettoNome: pr.nome } })}
                hitSlop={6}
                style={s.tasto}
                accessibilityRole="button"
                accessibilityLabel={t('progetti.nuova')}
              >
                <Ionicons name="add-circle" size={30} color={c.primario} />
              </Pressable>
            </View>
          ) : undefined
        }
      />
      <Cerca valore={cercato} cambia={setCercato} esempio={t('calendario.cerca')} />
      <Schede schede={schede} attiva={vista} scegli={cambia} />

      {errore && !(pr && lista) ? (
        <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text>
      ) : !lista ? (
        <Caricamento style={{ marginTop: spazio.xxl }} />
      ) : (
        <SectionList
          sections={perFase(lista, fasi)}
          keyExtractor={(x) => String(x.id)}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingBottom: spazio.xxl }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={ricarica} onRefresh={tiraGiu} tintColor={c.primario} />}
          ListEmptyComponent={<StatoVuoto icona="checkbox-outline" titolo={t('progetti.vuoto')} testo={testo ? undefined : t('progetti.vuotoTesto')} />}
          ListFooterComponent={
            <View style={s.fondo}>
              <Pulsante testo={t('progetti.apriInOdoo')} variante="tenue" icona="arrow-forward-circle" onPress={() => apriInOdooWeb(router, MODELLO_PROGETTO, id)} />
            </View>
          }
          renderSectionHeader={({ section }) => (
            <View style={s.sezione}>
              <Text style={[s.sezioneTitolo, { color: c.testo }]} numberOfLines={1}>
                {section.titolo}
              </Text>
              <Text style={[s.sezioneNumero, { color: c.testo3 }]}>{section.data.length}</Text>
            </View>
          )}
          renderItem={({ item }) => <RigaAttivita attivita={item} server={server} nelProgetto />}
        />
      )}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  tasti: { flexDirection: 'row' },
  tasto: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  sezione: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, paddingHorizontal: spazio.l, paddingVertical: spazio.s },
  sezioneTitolo: { fontSize: 15, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, flexShrink: 1 },
  sezioneNumero: { fontSize: 14, fontWeight: '600' },
  fondo: { paddingHorizontal: spazio.l, paddingTop: spazio.s },
})
