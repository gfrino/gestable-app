/**
 * Nuova attivita' (o sottoattivita', col parametro «padre»): titolo, progetto,
 * assegnatari (di base chi la crea), scadenza, priorita', descrizione.
 * Creata, si apre la sua scheda.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import { crea, progetti, struttura, type Scelta } from '../../odoo/progetti'
import { CercaPersone } from '../../ui/calendario/CercaPersone'
import { SceltaGiorno } from '../../ui/calendario/Selettori'
import { colorePriorita } from '../../ui/formatoHelpdesk'
import { giornoScadenza } from '../../ui/formatoProgetti'
import { Persone } from '../../ui/progetti/Persone'
import { Pulsante } from '../../ui/Pulsante'
import { SceltaRicerca } from '../../ui/SceltaRicerca'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

/** Una scadenza nuova vale fino a fine giornata di lavoro. */
function fineGiornata(): Date {
  const d = new Date()
  d.setHours(18, 0, 0, 0)
  return d
}

export default function NuovaAttivita() {
  const c = useColori()
  const router = useRouter()
  const param = useLocalSearchParams<{ progetto?: string; progettoNome?: string; padre?: string; padreNome?: string }>()
  const padre = Number(param.padre) || null
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0

  const [titolo, setTitolo] = useState('')
  const [descrizione, setDescrizione] = useState('')
  const [progetto, setProgetto] = useState<Scelta | null>(() => (param.progetto ? { id: Number(param.progetto), nome: param.progettoNome || '' } : null))
  const [persone, setPersone] = useState<Scelta[]>(() => (uid ? [{ id: uid, nome: sessione?.utente.name || '' }] : []))
  const [scadenza, setScadenza] = useState<Date | null>(null)
  const [priorita, setPriorita] = useState(0)
  const [stelle, setStelle] = useState(1)
  const [foglio, setFoglio] = useState<'progetto' | 'persone' | 'scadenza' | null>(null)
  const [occupato, setOccupato] = useState(false)

  useEffect(() => {
    if (server) {
      struttura(server)
        .then((x) => setStelle(x.stelle))
        .catch(() => undefined)
    }
  }, [server])

  async function salva() {
    if (!titolo.trim()) {
      Alert.alert(t('progetti.nonCreata'), t('progetti.scriviTitolo'))
      return
    }
    if (!progetto && !padre) {
      Alert.alert(t('progetti.nonCreata'), t('progetti.scegliProgetto'))
      return
    }
    setOccupato(true)
    try {
      const id = await crea(server, { titolo, descrizione, progettoId: progetto?.id || null, padreId: padre, persone: persone.map((p) => p.id), scadenza, priorita })
      router.replace({ pathname: '/progetti/[id]', params: { id: String(id) } })
    } catch (e) {
      setOccupato(false)
      Alert.alert(t('progetti.nonCreata'), e instanceof Error ? e.message : String(e))
    }
  }

  const riga = (etichetta: string, valore: string | undefined, vuoto: string, onPress?: () => void) => (
    <Pressable onPress={onPress} disabled={!onPress} style={s.riga} accessibilityRole={onPress ? 'button' : 'text'}>
      <Text style={[s.rigaEtichetta, { color: c.testo }]} numberOfLines={1}>
        {etichetta}
      </Text>
      <Text style={[s.rigaValore, { color: valore ? c.testo : c.testo3 }]} numberOfLines={1}>
        {valore || vuoto}
      </Text>
      {onPress ? <Ionicons name="chevron-forward" size={16} color={c.testo3} /> : null}
    </Pressable>
  )

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={padre ? t('progetti.nuovaSotto') : t('progetti.nuova')} sottotitolo={param.padreNome} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.contenuto} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          <Text style={[s.etichetta, { color: c.testo2 }]}>{t('progetti.titoloAttivita')}</Text>
          <TextInput
            value={titolo}
            onChangeText={setTitolo}
            placeholder={t('progetti.titoloEsempio')}
            placeholderTextColor={c.testo3}
            autoFocus
            style={[s.input, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
          />

          <View style={[s.gruppo, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
            {riga(t('progetti.progetto'), progetto?.nome, t('progetti.scegli'), padre ? undefined : () => setFoglio('progetto'))}
            {riga(t('progetti.scadenza'), scadenza ? giornoScadenza(scadenza.toISOString()) : undefined, t('progetti.nessunaScadenza'), () => setFoglio('scadenza'))}
            {scadenza ? (
              <Pressable onPress={() => setScadenza(null)} hitSlop={6} style={s.togli} accessibilityRole="button">
                <Text style={[s.togliTesto, { color: c.primario }]}>{t('progetti.togliScadenza')}</Text>
              </Pressable>
            ) : null}
            <View style={s.riga}>
              <Text style={[s.rigaEtichetta, { color: c.testo }]}>{t('progetti.priorita')}</Text>
              <View style={s.stelle}>
                {Array.from({ length: stelle }, (_, i) => i + 1).map((n) => (
                  <Pressable key={n} onPress={() => setPriorita(priorita === n ? n - 1 : n)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${t('progetti.priorita')} ${n}`}>
                    <Ionicons name={priorita >= n ? 'star' : 'star-outline'} size={24} color={priorita >= n ? colorePriorita(priorita, c) : c.testo3} />
                  </Pressable>
                ))}
              </View>
            </View>
          </View>

          <Text style={[s.etichetta, { color: c.testo2 }]}>{t('progetti.assegnatari')}</Text>
          <Persone server={server} persone={persone} aggiungi={() => setFoglio('persone')} togli={(id) => setPersone(persone.filter((p) => p.id !== id))} />

          <Text style={[s.etichetta, { color: c.testo2 }]}>{t('progetti.descrizione')}</Text>
          <TextInput
            value={descrizione}
            onChangeText={setDescrizione}
            placeholder={t('progetti.descrizioneEsempio')}
            placeholderTextColor={c.testo3}
            multiline
            style={[s.input, s.area, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
          />
          <Pulsante testo={t('progetti.crea')} occupato={occupato} onPress={() => void salva()} />
        </ScrollView>
      </KeyboardAvoidingView>

      <SceltaRicerca
        aperto={foglio === 'progetto'}
        titolo={t('progetti.progetto')}
        cerca={async (q) => (await progetti(server, q)).map((p) => ({ id: p.id, nome: p.nome }))}
        scelti={progetto ? [progetto.id] : []}
        chiudi={() => setFoglio(null)}
        scegli={(o) => {
          setProgetto(o)
          setFoglio(null)
        }}
      />
      <CercaPersone
        aperto={foglio === 'persone'}
        server={server}
        tipo="organizzatore"
        titolo={t('progetti.assegnatari')}
        scelti={persone.map((p) => ({ id: p.id, nome: p.nome, email: '', azienda: '' }))}
        chiudi={() => setFoglio(null)}
        tocca={(p) => setPersone(persone.some((x) => x.id === p.id) ? persone.filter((x) => x.id !== p.id) : [...persone, { id: p.id, nome: p.nome }])}
      />
      <SceltaGiorno
        aperto={foglio === 'scadenza'}
        titolo={t('progetti.scadenza')}
        valore={scadenza || fineGiornata()}
        chiudi={() => setFoglio(null)}
        scegli={setScadenza}
      />
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.s },
  etichetta: { fontSize: 14, fontWeight: '600', marginTop: spazio.s },
  input: { fontSize: 17, padding: spazio.m, borderRadius: raggio.m, borderWidth: StyleSheet.hairlineWidth },
  area: { minHeight: 130, textAlignVertical: 'top' },
  gruppo: { borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spazio.m, marginTop: spazio.m },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, minHeight: 52 },
  rigaEtichetta: { fontSize: 16, width: 100 },
  rigaValore: { flex: 1, fontSize: 16, fontWeight: '600', textAlign: 'right' },
  stelle: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', gap: spazio.s },
  togli: { alignSelf: 'flex-end', paddingBottom: spazio.s },
  togliTesto: { fontSize: 14, fontWeight: '700' },
})
