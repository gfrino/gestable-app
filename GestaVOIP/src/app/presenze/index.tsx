/**
 * Presenze: il pulsante grande per entrata e uscita (come quello in alto nel
 * browser di Odoo), le ore di oggi che scorrono mentre si e' al lavoro, la
 * settimana a colonne, le timbrature degli ultimi giorni e, per chi gestisce
 * le presenze, chi e' al lavoro adesso. L'ultima copia si mostra subito.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { lingua, t } from '../../i18n'
import { leggi, scrivi } from '../../odoo/archivio'
import {
  giornoDi,
  mieTimbrature,
  modificabili,
  oreDi,
  presentiOra,
  statoPresenza,
  timbra,
  urlFotoDipendente,
  type StatoPresenza,
  type Timbratura,
} from '../../odoo/presenze'
import { Avatar } from '../../ui/Avatar'
import { Caricamento } from '../../ui/Caricamento'
import { StatoVuoto } from '../../ui/StatoVuoto'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

/** Quello che resta sul telefono tra un'apertura e l'altra (date come testo). */
type Copia = { stato: StatoPresenza | null; storico: Timbratura[] | null }

function locale(): string {
  return lingua() === 'it' ? 'it-CH' : 'en-GB'
}

function ora(d: Date | null): string {
  return d ? d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : ''
}

/** L'ora, con il giorno davanti se non e' oggi (un'uscita dimenticata). */
function quando(d: Date | null): string {
  if (!d) return ''
  return giornoDi(d) === giornoDi(new Date()) ? ora(d) : `${d.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })} ${ora(d)}`
}

/** 7.75 → «7 h 45 min». */
function durata(ore: number): string {
  const minutiTot = Math.max(0, Math.round(ore * 60))
  const h = Math.floor(minutiTot / 60)
  const m = minutiTot % 60
  if (!h) return t('presenze.minuti', { minuti: m })
  if (!m) return t('presenze.ore', { ore: h })
  return t('presenze.oreMinuti', { ore: h, minuti: m })
}

/** 3.2125 → «3:12:45», per il contatore che scorre. */
function orologio(ore: number): string {
  const s = Math.max(0, Math.floor(ore * 3600))
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** Le date tornano dalla copia sul telefono come testo. */
function ripristina(c: Copia | null): Copia | null {
  if (!c) return null
  const d = (x: unknown) => (x ? new Date(x as string) : null)
  return {
    stato: c.stato ? { ...c.stato, entrata: d(c.stato.entrata) } : null,
    storico: c.storico ? c.storico.map((x) => ({ ...x, entrata: d(x.entrata) as Date, uscita: d(x.uscita) })) : null,
  }
}

export default function SchermataPresenze() {
  const c = useColori()
  const router = useRouter()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0
  const [copia] = useState(() => ripristina(leggi<Copia>(server, uid, 'presenze')))
  const [stato, setStato] = useState<StatoPresenza | null | undefined>(copia ? copia.stato : undefined)
  const [storico, setStorico] = useState<Timbratura[] | null>(copia?.storico ?? null)
  const [presenti, setPresenti] = useState<Timbratura[]>([])
  /** Le timbrature che Odoo lascia modificare a questo utente. */
  const [editabili, setEditabili] = useState<Set<number>>(() => new Set())
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)
  const [occupato, setOccupato] = useState(false)
  const [adesso, setAdesso] = useState(() => new Date())

  const aggiorna = useCallback(async () => {
    if (!server) {
      return
    }
    try {
      const st = await statoPresenza(server)
      setStato(st)
      const [st2, altri] = await Promise.all([st ? mieTimbrature(server, st.dipendenteId) : Promise.resolve(null), presentiOra(server, st?.dipendenteId ?? null)])
      setStorico(st2)
      setPresenti(altri)
      setAdesso(new Date())
      scrivi(server, uid, 'presenze', { stato: st, storico: st2 })
      setErrore('')
      setEditabili(await modificabili(server, [...(st2 || []).slice(0, 60).map((x) => x.id), ...altri.map((x) => x.id)]))
    } catch (e) {
      setErrore(e instanceof Error ? e.message : String(e))
      setStato((x) => (x === undefined ? null : x))
    }
  }, [server, uid])

  useFocusEffect(
    useCallback(() => {
      void aggiorna()
    }, [aggiorna]),
  )

  // Il contatore scorre ogni secondo solo mentre si e' al lavoro.
  const presente = !!stato?.presente
  useEffect(() => {
    if (!presente) return
    const x = setInterval(() => setAdesso(new Date()), 1000)
    return () => clearInterval(x)
  }, [presente])

  async function tiraGiu() {
    setRicarica(true)
    await aggiorna()
    setRicarica(false)
  }

  async function premi() {
    if (occupato || !stato) return
    setOccupato(true)
    try {
      const nuovo = await timbra(server)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      if (nuovo) setStato(nuovo)
      await aggiorna()
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      Alert.alert(t('presenze.nonRiuscito'), e instanceof Error ? e.message : String(e))
    } finally {
      setOccupato(false)
    }
  }

  // Ore di oggi: quelle chiuse piu' l'entrata in corso, da mezzanotte.
  const oreOggi = useMemo(() => {
    if (!stato) return 0
    if (!stato.presente || !stato.entrata) return stato.oreOggi
    const mezzanotte = new Date(adesso)
    mezzanotte.setHours(0, 0, 0, 0)
    const inizio = Math.max(stato.entrata.getTime(), mezzanotte.getTime())
    return stato.orePrimaOggi + Math.max(0, (adesso.getTime() - inizio) / 3_600_000)
  }, [stato, adesso])

  // La settimana da lunedi' a domenica, ore per giorno.
  const settimana = useMemo(() => {
    const lunedi = new Date(adesso)
    lunedi.setHours(0, 0, 0, 0)
    lunedi.setDate(lunedi.getDate() - ((lunedi.getDay() + 6) % 7))
    const giorni = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(lunedi)
      d.setDate(lunedi.getDate() + i)
      return { giorno: giornoDi(d), data: d, ore: 0 }
    })
    for (const x of storico || []) {
      const g = giorni.find((y) => y.giorno === giornoDi(x.entrata))
      if (g) g.ore += oreDi(x, adesso)
    }
    // Oggi come lo conta Odoo (anche senza storico leggibile).
    const oggi = giorni.find((y) => y.giorno === giornoDi(adesso))
    if (oggi && (!storico || oggi.ore < oreOggi)) oggi.ore = oreOggi
    return giorni
  }, [storico, adesso, oreOggi])
  const totaleSettimana = settimana.reduce((x, g) => x + g.ore, 0)
  const massimo = Math.max(8, ...settimana.map((g) => g.ore))

  // Le timbrature per giorno, dal piu' recente.
  const perGiorno = useMemo(() => {
    const m = new Map<string, Timbratura[]>()
    for (const x of storico || []) {
      const g = giornoDi(x.entrata)
      m.set(g, [...(m.get(g) || []), x])
    }
    return [...m.entries()].slice(0, 14).map(([giorno, voci]) => ({ giorno, voci, ore: voci.reduce((a, x) => a + oreDi(x, adesso), 0), straordinario: voci.reduce((a, x) => a + x.straordinario, 0) }))
  }, [storico, adesso])

  if (stato === undefined) {
    return (
      <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
        <Testata titolo={t('presenze.titolo')} />
        {errore ? <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text> : <Caricamento style={{ marginTop: spazio.xxl }} />}
      </SafeAreaView>
    )
  }

  if (stato === null) {
    return (
      <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
        <Testata titolo={t('presenze.titolo')} />
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} refreshControl={<RefreshControl refreshing={ricarica} onRefresh={() => void tiraGiu()} tintColor={c.primario} />}>
          {errore ? <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text> : <StatoVuoto icona="person-outline" titolo={t('presenze.nonDipendente')} testo={t('presenze.nonDipendenteTesto')} />}
        </ScrollView>
      </SafeAreaView>
    )
  }

  const apri = (id: number) => router.push({ pathname: '/presenze/[id]', params: { id: String(id) } })

  const ultimaUscita = !presente ? (storico || []).find((x) => x.uscita)?.uscita || null : null
  const coloreTasto = presente ? c.rosso : c.verde
  const loc = locale()

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={t('presenze.titolo')} />
      <ScrollView contentContainerStyle={s.contenuto} refreshControl={<RefreshControl refreshing={ricarica} onRefresh={() => void tiraGiu()} tintColor={c.primario} />}>
        {errore ? <Text style={[s.errorePiccolo, { color: c.rosso }]}>{errore}</Text> : null}

        {/* Stato, ore di oggi e il pulsante */}
        <View style={[s.scheda, s.testa, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
          <View style={s.statoRiga}>
            <View style={[s.pallino, { backgroundColor: presente ? c.verde : c.testo3 }]} />
            <Text style={[s.statoTesto, { color: c.testo }]} numberOfLines={1}>
              {presente ? t('presenze.presente') : t('presenze.assente')}
            </Text>
          </View>
          <Text style={[s.sottoStato, { color: c.testo2 }]} numberOfLines={1}>
            {presente && stato.entrata ? t('presenze.dalle', { ora: quando(stato.entrata) }) : ultimaUscita ? t('presenze.ultimaUscita', { ora: ora(ultimaUscita) }) : ' '}
          </Text>
          <Text style={[s.contatore, { color: presente ? c.testo : c.testo2 }]} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`${t('presenze.oggi')} ${durata(oreOggi)}`}>
            {presente ? orologio(oreOggi) : durata(oreOggi)}
          </Text>
          <Text style={[s.etichetta, { color: c.testo3 }]}>{t('presenze.oggi')}</Text>

          {stato.timbraDaApp ? (
            <Pressable
              onPress={() => void premi()}
              disabled={occupato}
              style={({ pressed }) => [s.tasto, { backgroundColor: coloreTasto, opacity: pressed || occupato ? 0.75 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={presente ? t('presenze.esci') : t('presenze.entra')}
            >
              {occupato ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name={presente ? 'log-out-outline' : 'log-in-outline'} size={26} color="#FFFFFF" />}
              <Text style={s.tastoTesto} numberOfLines={1}>
                {presente ? t('presenze.esci') : t('presenze.entra')}
              </Text>
            </Pressable>
          ) : (
            <Text style={[s.nota, { color: c.testo2 }]}>{t('presenze.noTimbraApp')}</Text>
          )}
        </View>

        {/* La settimana */}
        <View style={[s.scheda, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
          <View style={s.intestazione}>
            <Text style={[s.sezione, { color: c.testo2 }]}>{t('presenze.settimana')}</Text>
            <Text style={[s.totale, { color: c.testo }]}>{durata(totaleSettimana)}</Text>
          </View>
          <View style={s.colonne}>
            {settimana.map((g) => {
              const oggi = g.giorno === giornoDi(adesso)
              return (
                <View key={g.giorno} style={s.colonna} accessibilityLabel={`${g.data.toLocaleDateString(loc, { weekday: 'long' })} ${durata(g.ore)}`}>
                  <Text style={[s.oreColonna, { color: g.ore ? c.testo2 : 'transparent' }]} numberOfLines={1}>
                    {g.ore ? g.ore.toFixed(1) : '0'}
                  </Text>
                  <View style={[s.binario, { backgroundColor: c.superficie2 }]}>
                    <View style={[s.barra, { height: `${Math.min(100, (g.ore / massimo) * 100)}%`, backgroundColor: oggi ? c.primario : c.verde }]} />
                  </View>
                  <Text style={[s.giornoColonna, { color: oggi ? c.primario : c.testo3, fontWeight: oggi ? '800' : '600' }]}>{g.data.toLocaleDateString(loc, { weekday: 'narrow' })}</Text>
                </View>
              )
            })}
          </View>
        </View>

        {/* Ultimi giorni */}
        <Text style={[s.titoloSezione, { color: c.testo2 }]}>{t('presenze.ultime')}</Text>
        {(storico || []).some((x) => editabili.has(x.id)) ? <Text style={[s.suggerimento, { color: c.testo3 }]}>{t('presenze.toccaPerModificare')}</Text> : null}
        <View style={[s.scheda, s.senzaPadding, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
          {storico === null ? (
            <Text style={[s.vuoto, { color: c.testo3 }]}>{t('presenze.nonLeggibili')}</Text>
          ) : perGiorno.length ? (
            perGiorno.map((g, i) => (
              <View key={g.giorno} style={[s.giorno, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.bordo }]}>
                <View style={s.intestazione}>
                  <Text style={[s.giornoTitolo, { color: c.testo }]} numberOfLines={1}>
                    {new Date(`${g.giorno}T12:00:00`).toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' })}
                  </Text>
                  <Text style={[s.giornoTotale, { color: c.testo }]}>{durata(g.ore)}</Text>
                </View>
                {g.voci
                  .slice()
                  .reverse()
                  .map((x) => (
                    <Pressable
                      key={x.id}
                      onPress={() => apri(x.id)}
                      disabled={!editabili.has(x.id)}
                      style={({ pressed }) => [s.timbratura, editabili.has(x.id) && s.timbraturaTocco, pressed && { opacity: 0.6 }]}
                      accessibilityRole={editabili.has(x.id) ? 'button' : undefined}
                      accessibilityHint={editabili.has(x.id) ? t('presenze.modifica') : undefined}
                    >
                      <Ionicons name={x.uscita ? 'time-outline' : 'radio-button-on'} size={16} color={x.uscita ? c.testo3 : c.verde} />
                      <Text style={[s.orari, { color: c.testo2, flex: 1 }]} numberOfLines={1}>
                        {`${ora(x.entrata)} → ${x.uscita ? ora(x.uscita) : t('presenze.inCorso')}`}
                      </Text>
                      <Text style={[s.orari, { color: c.testo3 }]} numberOfLines={1}>
                        {durata(oreDi(x, adesso))}
                      </Text>
                      {editabili.has(x.id) ? <Ionicons name="chevron-forward" size={16} color={c.testo3} /> : null}
                    </Pressable>
                  ))}
                {g.straordinario > 0.01 ? <Text style={[s.straordinario, { color: c.ambra }]}>{t('presenze.straordinario', { durata: durata(g.straordinario) })}</Text> : null}
              </View>
            ))
          ) : (
            <Text style={[s.vuoto, { color: c.testo3 }]}>{t('presenze.nessuna')}</Text>
          )}
        </View>

        {/* Chi e' al lavoro adesso (solo per chi vede le presenze degli altri) */}
        {presenti.length ? (
          <>
            <Text style={[s.titoloSezione, { color: c.testo2 }]}>{`${t('presenze.presentiOra')} · ${presenti.length}`}</Text>
            <View style={[s.scheda, s.senzaPadding, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
              {presenti.map((x, i) => (
                <Pressable
                  key={x.id}
                  onPress={() => apri(x.id)}
                  disabled={!editabili.has(x.id)}
                  style={({ pressed }) => [s.persona, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.bordo }, pressed && { opacity: 0.6 }]}
                  accessibilityRole={editabili.has(x.id) ? 'button' : undefined}
                >
                  <Avatar url={x.dipendenteId ? urlFotoDipendente(server, x.dipendenteId) : undefined} nome={x.dipendente} lato={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.personaNome, { color: c.testo }]} numberOfLines={1}>
                      {x.dipendente}
                    </Text>
                    <Text style={[s.orari, { color: c.testo2 }]} numberOfLines={1}>
                      {t('presenze.dalle', { ora: quando(x.entrata) })}
                    </Text>
                  </View>
                  <Text style={[s.orari, { color: c.testo3 }]}>{durata(oreDi(x, adesso))}</Text>
                  {editabili.has(x.id) ? <Ionicons name="chevron-forward" size={18} color={c.testo3} /> : null}
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  errorePiccolo: { fontSize: 14 },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.m },
  scheda: { padding: spazio.m, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, gap: spazio.s },
  senzaPadding: { padding: 0, gap: 0, overflow: 'hidden' },
  testa: { alignItems: 'center', paddingVertical: spazio.l },
  statoRiga: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  pallino: { width: 12, height: 12, borderRadius: 6 },
  statoTesto: { fontSize: 20, fontWeight: '800' },
  sottoStato: { fontSize: 15 },
  contatore: { fontSize: 48, fontWeight: '800', letterSpacing: -1, fontVariant: ['tabular-nums'], marginTop: spazio.s },
  etichetta: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  tasto: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spazio.s, alignSelf: 'stretch', height: 60, borderRadius: 30, marginTop: spazio.m },
  tastoTesto: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
  nota: { fontSize: 14, textAlign: 'center', marginTop: spazio.s, lineHeight: 20 },
  intestazione: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spazio.s },
  sezione: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  totale: { fontSize: 17, fontWeight: '800' },
  colonne: { flexDirection: 'row', gap: spazio.s, height: 140, marginTop: spazio.xs },
  colonna: { flex: 1, alignItems: 'center', gap: 4 },
  oreColonna: { fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  binario: { flex: 1, width: '70%', borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
  barra: { width: '100%', borderRadius: 6 },
  giornoColonna: { fontSize: 13, textTransform: 'uppercase' },
  titoloSezione: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: spazio.s },
  giorno: { padding: spazio.m, gap: 6 },
  giornoTitolo: { fontSize: 16, fontWeight: '700', flexShrink: 1, textTransform: 'capitalize' },
  giornoTotale: { fontSize: 15, fontWeight: '700' },
  timbratura: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  timbraturaTocco: { minHeight: 36 },
  suggerimento: { fontSize: 13, marginTop: -spazio.s },
  orari: { fontSize: 14, fontVariant: ['tabular-nums'], flexShrink: 1 },
  straordinario: { fontSize: 13, fontWeight: '700' },
  vuoto: { fontSize: 15, padding: spazio.l, textAlign: 'center' },
  persona: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.m, paddingVertical: spazio.s, minHeight: 56 },
  personaNome: { fontSize: 16, fontWeight: '600' },
})
