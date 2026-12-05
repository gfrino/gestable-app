/**
 * Modifica di una timbratura (hr.attendance): giorno e ora di entrata e di
 * uscita, oppure «ancora al lavoro», ed eliminazione. Solo per chi ne ha il
 * permesso in Odoo (lo decide Odoo, record per record); gli altri vedono i
 * valori senza poterli cambiare. Odoo controlla sovrapposizioni e ordine e
 * il suo messaggio si mostra cosi' com'e'.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { lingua, t } from '../../i18n'
import {
  eliminaTimbratura,
  leggiTimbratura,
  permessiTimbratura,
  salvaTimbratura,
  urlFotoDipendente,
  type PermessiTimbratura,
  type Timbratura,
} from '../../odoo/presenze'
import { Avatar } from '../../ui/Avatar'
import { Caricamento } from '../../ui/Caricamento'
import { SceltaGiorno, SceltaOra } from '../../ui/calendario/Selettori'
import { Pulsante } from '../../ui/Pulsante'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

type Aperto = 'giornoEntrata' | 'oraEntrata' | 'giornoUscita' | 'oraUscita' | null

function locale(): string {
  return lingua() === 'it' ? 'it-CH' : 'en-GB'
}

function giorno(d: Date): string {
  return d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

function ora(d: Date): string {
  return d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
}

function durata(ms: number): string {
  const minutiTot = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(minutiTot / 60)
  const m = minutiTot % 60
  if (!h) return t('presenze.minuti', { minuti: m })
  if (!m) return t('presenze.ore', { ore: h })
  return t('presenze.oreMinuti', { ore: h, minuti: m })
}

/** Uscita proposta quando si aggiunge: adesso se l'entrata e' recente, altrimenti 8 ore dopo l'entrata. */
function uscitaProposta(entrata: Date): Date {
  const adesso = new Date()
  const ottoOre = new Date(entrata.getTime() + 8 * 3_600_000)
  const d = adesso.getTime() - entrata.getTime() < 16 * 3_600_000 && adesso > entrata ? adesso : ottoOre
  d.setSeconds(0, 0)
  return d
}

export default function ModificaPresenza() {
  const c = useColori()
  const router = useRouter()
  const { id: idTesto } = useLocalSearchParams<{ id: string }>()
  const id = Number(idTesto) || 0
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const [x, setX] = useState<Timbratura | null>(null)
  const [permessi, setPermessi] = useState<PermessiTimbratura | null>(null)
  const [entrata, setEntrata] = useState<Date>(new Date())
  const [uscita, setUscita] = useState<Date | null>(null)
  const [problema, setProblema] = useState('')
  const [aperto, setAperto] = useState<Aperto>(null)
  const [occupato, setOccupato] = useState<'salva' | 'elimina' | null>(null)

  const carica = useCallback(async () => {
    if (!server || !id) return
    try {
      const [r, p] = await Promise.all([leggiTimbratura(server, id), permessiTimbratura(server, id)])
      if (!r) {
        setProblema(t('presenze.nonTrovata'))
        return
      }
      setX(r)
      setPermessi(p)
      setEntrata(r.entrata)
      setUscita(r.uscita)
      setProblema('')
    } catch (e) {
      setProblema(e instanceof Error ? e.message : String(e))
    }
  }, [server, id])

  // Si legge entrando (le scelte di giorno e ora sono fogli, non schermate: non ricaricano).
  useFocusEffect(
    useCallback(() => {
      void carica()
    }, [carica]),
  )

  if (!x || !permessi) {
    return (
      <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
        <Testata titolo={t('presenze.modifica')} />
        {problema ? <Text style={[s.problema, { color: c.rosso }]}>{problema}</Text> : <Caricamento style={{ marginTop: spazio.xxl }} />}
      </SafeAreaView>
    )
  }

  const puo = permessi.modifica
  const cambiato = entrata.getTime() !== x.entrata.getTime() || (uscita?.getTime() ?? null) !== (x.uscita?.getTime() ?? null)
  const fine = uscita || new Date()
  const ordineSbagliato = !!uscita && uscita <= entrata

  async function salva() {
    if (ordineSbagliato) {
      Alert.alert(t('presenze.nonSalvata'), t('presenze.uscitaPrimaEntrata'))
      return
    }
    setOccupato('salva')
    try {
      await salvaTimbratura(server, id, entrata, uscita)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      router.back()
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      Alert.alert(t('presenze.nonSalvata'), e instanceof Error ? e.message : String(e))
    } finally {
      setOccupato(null)
    }
  }

  function chiediElimina() {
    if (!x) return
    Alert.alert(t('presenze.eliminaDomanda'), t('presenze.eliminaTesto', { dipendente: x.dipendente, giorno: giorno(x.entrata) }), [
      { text: t('comune.annulla'), style: 'cancel' },
      {
        text: t('comune.elimina'),
        style: 'destructive',
        onPress: async () => {
          setOccupato('elimina')
          try {
            await eliminaTimbratura(server, id)
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
            router.back()
          } catch (e) {
            Alert.alert(t('presenze.nonEliminata'), e instanceof Error ? e.message : String(e))
          } finally {
            setOccupato(null)
          }
        },
      },
    ])
  }

  /** Due tasti: il giorno e l'ora (solo testo se non si puo' modificare). */
  const valore = (d: Date, aperturaGiorno: Aperto, aperturaOra: Aperto, etichettaGiorno: string, etichettaOra: string) => (
    <View style={s.coppia}>
      <Pressable
        onPress={() => setAperto(aperturaGiorno)}
        disabled={!puo}
        style={[s.tasto, s.tastoGiorno, { backgroundColor: c.superficie2, opacity: puo ? 1 : 0.7 }]}
        accessibilityRole="button"
        accessibilityLabel={`${etichettaGiorno} ${giorno(d)}`}
      >
        <Text style={[s.tastoTesto, { color: c.testo }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {giorno(d)}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => setAperto(aperturaOra)}
        disabled={!puo}
        style={[s.tasto, { backgroundColor: c.superficie2, opacity: puo ? 1 : 0.7 }]}
        accessibilityRole="button"
        accessibilityLabel={`${etichettaOra} ${ora(d)}`}
      >
        <Text style={[s.tastoTesto, s.orario, { color: c.testo }]} numberOfLines={1}>
          {ora(d)}
        </Text>
      </Pressable>
    </View>
  )

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={t('presenze.modifica')} />
      <ScrollView contentContainerStyle={s.contenuto} keyboardShouldPersistTaps="handled">
        {/* Chi e quanto */}
        <View style={[s.scheda, s.chi, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
          <Avatar url={x.dipendenteId ? urlFotoDipendente(server, x.dipendenteId) : undefined} nome={x.dipendente} lato={48} />
          <View style={{ flex: 1 }}>
            <Text style={[s.nome, { color: c.testo }]} numberOfLines={1}>
              {x.dipendente}
            </Text>
            <Text style={[s.sotto, { color: ordineSbagliato ? c.rosso : c.testo2 }]} numberOfLines={1}>
              {ordineSbagliato ? t('presenze.uscitaPrimaEntrata') : `${t('presenze.durata')}: ${durata(fine.getTime() - entrata.getTime())}${uscita ? '' : ` · ${t('presenze.inCorso')}`}`}
            </Text>
          </View>
        </View>

        {!puo ? (
          <View style={[s.avviso, { backgroundColor: c.superficie2 }]}>
            <Ionicons name="lock-closed-outline" size={18} color={c.testo2} />
            <Text style={[s.avvisoTesto, { color: c.testo2 }]}>{t('presenze.soloLettura')}</Text>
          </View>
        ) : null}

        {/* Entrata */}
        <View style={[s.scheda, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
          <View style={s.titoloRiga}>
            <Ionicons name="log-in-outline" size={20} color={c.verde} />
            <Text style={[s.sezione, { color: c.testo2 }]}>{t('presenze.campoEntrata')}</Text>
          </View>
          {valore(entrata, 'giornoEntrata', 'oraEntrata', t('presenze.giornoEntrata'), t('presenze.oraEntrata'))}
        </View>

        {/* Uscita */}
        <View style={[s.scheda, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
          <View style={s.titoloRiga}>
            <Ionicons name="log-out-outline" size={20} color={c.rosso} />
            <Text style={[s.sezione, { color: c.testo2, flex: 1 }]}>{t('presenze.campoUscita')}</Text>
            {uscita && puo ? (
              <Pressable onPress={() => setUscita(null)} hitSlop={10} accessibilityRole="button">
                <Text style={[s.link, { color: c.primario }]} numberOfLines={1}>
                  {t('presenze.togliUscita')}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {uscita ? (
            valore(uscita, 'giornoUscita', 'oraUscita', t('presenze.giornoUscita'), t('presenze.oraUscita'))
          ) : puo ? (
            <Pressable
              onPress={() => setUscita(uscitaProposta(entrata))}
              style={[s.tasto, s.aggiungi, { borderColor: c.primario }]}
              accessibilityRole="button"
            >
              <Ionicons name="add" size={20} color={c.primario} />
              <Text style={[s.tastoTesto, { color: c.primario }]} numberOfLines={1}>
                {t('presenze.aggiungiUscita')}
              </Text>
            </Pressable>
          ) : (
            <Text style={[s.sotto, { color: c.testo2 }]}>{t('presenze.senzaUscita')}</Text>
          )}
        </View>

        {puo ? <Pulsante testo={t('comune.salva')} icona="checkmark" occupato={occupato === 'salva'} onPress={cambiato && !occupato ? () => void salva() : () => router.back()} /> : null}
        {permessi.elimina ? <Pulsante testo={t('presenze.eliminaPresenza')} icona="trash-outline" variante="pericolo" occupato={occupato === 'elimina'} onPress={chiediElimina} /> : null}
      </ScrollView>

      <SceltaGiorno aperto={aperto === 'giornoEntrata'} titolo={t('presenze.giornoEntrata')} valore={entrata} chiudi={() => setAperto(null)} scegli={setEntrata} />
      <SceltaOra aperto={aperto === 'oraEntrata'} titolo={t('presenze.oraEntrata')} valore={entrata} chiudi={() => setAperto(null)} scegli={setEntrata} />
      {uscita ? (
        <>
          <SceltaGiorno aperto={aperto === 'giornoUscita'} titolo={t('presenze.giornoUscita')} valore={uscita} chiudi={() => setAperto(null)} scegli={setUscita} />
          <SceltaOra aperto={aperto === 'oraUscita'} titolo={t('presenze.oraUscita')} valore={uscita} chiudi={() => setAperto(null)} scegli={setUscita} />
        </>
      ) : null}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  problema: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.m },
  scheda: { padding: spazio.m, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, gap: spazio.s },
  chi: { flexDirection: 'row', alignItems: 'center', gap: spazio.m },
  nome: { fontSize: 18, fontWeight: '700' },
  sotto: { fontSize: 15, marginTop: 2 },
  avviso: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, padding: spazio.m, borderRadius: raggio.m },
  avvisoTesto: { flex: 1, fontSize: 14, lineHeight: 20 },
  titoloRiga: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  sezione: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  link: { fontSize: 15, fontWeight: '700' },
  coppia: { flexDirection: 'row', gap: spazio.s },
  tasto: { minHeight: 48, borderRadius: raggio.m, paddingHorizontal: spazio.m, alignItems: 'center', justifyContent: 'center' },
  tastoGiorno: { flex: 1 },
  tastoTesto: { fontSize: 17, fontWeight: '600' },
  orario: { fontVariant: ['tabular-nums'], minWidth: 64, textAlign: 'center' },
  aggiungi: { flexDirection: 'row', gap: spazio.xs, borderWidth: 1.5, borderStyle: 'dashed' },
})
