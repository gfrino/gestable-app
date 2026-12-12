/**
 * Un numero di VOIP AI, nuovo (senza «id») o da cambiare: etichetta, numero,
 * numero principale, linea diretta di un collaboratore, attivo, note.
 *
 * Il numero non si scrive: si sceglie tra quelli dei trunk VoipTel e
 * dell'account Twilio (available_numbers), e operatore e trunk li decide Odoo.
 * Di un numero esistente numero, operatore e trunk si vedono soltanto. Le
 * regole (un solo principale, una linea diretta per collaboratore, numero
 * unico) le controlla Odoo: il suo messaggio arriva cosi' com'e'.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import {
  collaboratori as caricaCollaboratori,
  creaNumero,
  eliminaNumero,
  leggiNumero,
  numeriDisponibili,
  puoModificareNumeri,
  salvaNumero,
  type ModificheNumero,
  type NumeroDisponibile,
  type Scelta,
} from '../../odoo/voipai'
import { chiamaNumero } from '../../ui/chiama'
import { Caricamento } from '../../ui/Caricamento'
import { Foglio } from '../../ui/Foglio'
import { Pulsante } from '../../ui/Pulsante'
import { SceltaElenco } from '../../ui/SceltaElenco'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { Gruppo, MarchioNumero, Riga, RigaInterruttore } from '../../ui/voipai/Pezzi'
import { useApp } from '../../voip/Contesto'

const VUOTO: ModificheNumero = {
  nome: '',
  numero: '',
  operatore: 'twilio',
  principale: false,
  collaboratoreId: null,
  trunkId: null,
  attivo: true,
  note: '',
}

export default function SchermataNumero() {
  const c = useColori()
  const router = useRouter()
  const param = useLocalSearchParams<{ id?: string }>()
  const id = param.id ? Number(param.id) : 0
  const { sessione } = useApp()
  const server = sessione?.server || ''

  const [m, setM] = useState<ModificheNumero | null>(id ? null : VUOTO)
  const [nomi, setNomi] = useState<{ collaboratore: string; trunk: string }>({ collaboratore: '', trunk: '' })
  const [persone, setPersone] = useState<Scelta[]>([])
  // Solo per un numero nuovo: null finche' l'elenco non e' arrivato.
  const [disponibili, setDisponibili] = useState<NumeroDisponibile[] | null>(null)
  const [erroreElenco, setErroreElenco] = useState('')
  const [elencoAperto, setElencoAperto] = useState(false)
  // L'etichetta proposta dalla scelta del numero: la si cambia con il numero
  // finche' l'utente non la scrive lui.
  const [proposta, setProposta] = useState('')
  const [puo, setPuo] = useState(!id)
  const [sceltaPersona, setSceltaPersona] = useState(false)
  const [occupato, setOccupato] = useState(false)
  const [errore, setErrore] = useState('')

  useEffect(() => {
    if (!server) {
      return
    }
    let vivo = true
    void (async () => {
      try {
        const [n, p, scrive] = await Promise.all([
          id ? leggiNumero(server, id) : Promise.resolve(null),
          caricaCollaboratori(server).catch(() => []),
          puoModificareNumeri(server),
        ])
        if (!vivo) {
          return
        }
        setPersone(p)
        setPuo(scrive)
        if (n) {
          setM({
            nome: n.nome,
            numero: n.numero,
            operatore: n.operatore,
            principale: n.principale,
            collaboratoreId: n.collaboratore?.id || null,
            trunkId: n.trunk?.id || null,
            attivo: n.attivo,
            note: n.note,
          })
          setNomi({ collaboratore: n.collaboratore?.nome || '', trunk: n.trunk?.nome || '' })
        }
      } catch (e) {
        if (vivo) {
          setErrore(e instanceof Error ? e.message : String(e))
        }
      }
    })()
    return () => {
      vivo = false
    }
  }, [server, id])

  useEffect(() => {
    if (!server || id) {
      return
    }
    let vivo = true
    numeriDisponibili(server)
      .then((d) => {
        if (vivo) {
          setDisponibili(d)
        }
      })
      .catch((e: unknown) => {
        if (vivo) {
          setDisponibili([])
          setErroreElenco(e instanceof Error ? e.message : String(e))
        }
      })
    return () => {
      vivo = false
    }
  }, [server, id])

  function scegliNumero(d: NumeroDisponibile) {
    setElencoAperto(false)
    if (d.esistente && !d.inUso) {
      // Gia' in VOIP AI ma archiviato: si apre quello, da riattivare.
      router.replace({ pathname: '/voipai/numero', params: { id: String(d.esistente.id) } })
      return
    }
    const etichetta = d.etichetta || d.numero
    setM((x) =>
      x
        ? {
            ...x,
            numero: d.numero,
            operatore: d.operatore,
            trunkId: d.trunk?.id || null,
            nome: !x.nome.trim() || x.nome === proposta ? etichetta : x.nome,
          }
        : x,
    )
    setProposta(etichetta)
    setNomi((x) => ({ ...x, trunk: d.trunk?.nome || '' }))
  }

  function cambia<K extends keyof ModificheNumero>(chiave: K, valore: ModificheNumero[K]) {
    setM((x) => (x ? { ...x, [chiave]: valore } : x))
  }

  async function salva() {
    if (!m) {
      return
    }
    if (!m.nome.trim() || !m.numero.trim()) {
      Alert.alert(t('voipai.numeri.nonSalvato'), t('voipai.numeri.scriviNumero'))
      return
    }
    setOccupato(true)
    try {
      if (id) {
        await salvaNumero(server, id, m)
      } else {
        await creaNumero(server, m)
      }
      router.back()
    } catch (e) {
      setOccupato(false)
      Alert.alert(t('voipai.numeri.nonSalvato'), e instanceof Error ? e.message : String(e))
    }
  }

  function elimina() {
    if (!m) {
      return
    }
    Alert.alert(t('voipai.numeri.eliminaDomanda', { numero: m.numero }), t('voipai.numeri.eliminaTesto'), [
      { text: t('comune.annulla'), style: 'cancel' },
      {
        text: t('comune.elimina'),
        style: 'destructive',
        onPress: () => {
          setOccupato(true)
          eliminaNumero(server, id)
            .then(() => router.back())
            .catch((e: unknown) => {
              setOccupato(false)
              Alert.alert(t('voipai.numeri.nonSalvato'), e instanceof Error ? e.message : String(e))
            })
        },
      },
    ])
  }

  const nomeCollaboratore = m?.collaboratoreId ? persone.find((p) => p.id === m.collaboratoreId)?.nome || nomi.collaboratore : ''
  const liberi = disponibili ? disponibili.filter((d) => !d.inUso).length : 0
  // Elenco vuoto o non arrivato: una riga che dice perche', niente campo libero.
  const avvisoElenco = erroreElenco
    ? t('voipai.numeri.erroreElenco', { errore: erroreElenco })
    : disponibili && !disponibili.length
      ? t('voipai.numeri.nessunDisponibile')
      : disponibili && !liberi && !m?.numero
        ? t('voipai.numeri.tuttiUsati')
        : ''

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata
        titolo={id ? m?.numero || t('voipai.numeri.numero') : t('voipai.numeri.nuovo')}
        sottotitolo={id ? m?.nome : undefined}
        destra={
          id && m?.numero ? (
            <Pressable
              onPress={() => chiamaNumero(sessione, m.numero, m.nome)}
              hitSlop={10}
              style={s.tasto}
              accessibilityRole="button"
              accessibilityLabel={t('voipai.numeri.chiama')}
            >
              <Ionicons name="call" size={24} color={c.verde} />
            </Pressable>
          ) : null
        }
      />
      {!m ? (
        errore ? (
          <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text>
        ) : (
          <Caricamento style={{ marginTop: spazio.xxl }} />
        )
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={s.contenuto} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
            {!puo ? (
              <View style={[s.avviso, { backgroundColor: c.superficie2 }]}>
                <Ionicons name="lock-closed" size={16} color={c.testo2} />
                <Text style={[s.avvisoTesto, { color: c.testo2 }]}>{t('voipai.numeri.soloLettura')}</Text>
              </View>
            ) : null}

            <Text style={[s.etichetta, { color: c.testo2 }]}>{t('voipai.numeri.numero')}</Text>
            {id ? (
              <View style={[s.input, s.fisso, { backgroundColor: c.superficie2, borderColor: c.bordo }]}>
                <Text style={[s.grande, { color: c.testo }]} numberOfLines={1}>
                  {m.numero}
                </Text>
                <Ionicons name="lock-closed" size={16} color={c.testo3} />
              </View>
            ) : (
              <Pressable
                onPress={() => setElencoAperto(true)}
                disabled={!disponibili || !disponibili.length}
                style={({ pressed }) => [
                  s.input,
                  s.fisso,
                  { backgroundColor: c.superficie, borderColor: m.numero ? c.bordo : c.primario },
                  pressed ? { opacity: 0.6 } : null,
                ]}
                accessibilityRole="button"
                accessibilityLabel={m.numero || t('voipai.numeri.scegli')}
              >
                {m.numero ? (
                  <Text style={[s.grande, { color: c.testo }]} numberOfLines={1}>
                    {m.numero}
                  </Text>
                ) : (
                  <Text style={[s.scegli, { color: disponibili ? c.primario : c.testo3 }]} numberOfLines={1}>
                    {t('voipai.numeri.scegli')}
                  </Text>
                )}
                {!disponibili ? (
                  <ActivityIndicator color={c.testo3} />
                ) : disponibili.length ? (
                  <Ionicons name="chevron-down" size={18} color={c.primario} />
                ) : null}
              </Pressable>
            )}
            {avvisoElenco && !id ? (
              <Text style={[s.aiuto, { color: erroreElenco ? c.rosso : c.testo2 }]}>{avvisoElenco}</Text>
            ) : (
              <Text style={[s.aiuto, { color: c.testo3 }]}>{id ? t('voipai.numeri.numeroFisso') : t('voipai.numeri.scegliAiuto')}</Text>
            )}

            <Text style={[s.etichetta, { color: c.testo2 }]}>{t('voipai.numeri.etichetta')}</Text>
            <TextInput
              value={m.nome}
              onChangeText={(v) => cambia('nome', v)}
              placeholder={t('voipai.numeri.etichettaEsempio')}
              placeholderTextColor={c.testo3}
              editable={puo}
              style={[s.input, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
            />

            {m.numero ? (
              <Gruppo>
                <Riga etichetta={t('voipai.numeri.operatore')} ultima={m.operatore !== 'voiptel'}>
                  <MarchioNumero operatore={m.operatore} altezza={18} />
                </Riga>
                {m.operatore === 'voiptel' ? (
                  <Riga etichetta={t('voipai.numeri.trunk')} valore={nomi.trunk} vuoto={t('voipai.numeri.nessunTrunk')} ultima />
                ) : null}
              </Gruppo>
            ) : null}

            <Gruppo testo={m.collaboratoreId ? t('voipai.numeri.collaboratoreAiuto') : t('voipai.numeri.principaleAiuto')}>
              <Riga
                etichetta={t('voipai.numeri.collaboratore')}
                valore={nomeCollaboratore}
                vuoto={t('voipai.numeri.nessuno')}
                onPress={puo ? () => setSceltaPersona(true) : undefined}
              />
              <RigaInterruttore
                etichetta={t('voipai.numeri.principaleTesto')}
                valore={m.principale}
                cambia={(v) => cambia('principale', v)}
                disabilitato={!puo}
              />
              <RigaInterruttore etichetta={t('voipai.numeri.attivo')} valore={m.attivo} cambia={(v) => cambia('attivo', v)} disabilitato={!puo} ultima />
            </Gruppo>

            <Text style={[s.etichetta, { color: c.testo2 }]}>{t('voipai.numeri.note')}</Text>
            <TextInput
              value={m.note}
              onChangeText={(v) => cambia('note', v)}
              placeholder={t('voipai.numeri.noteEsempio')}
              placeholderTextColor={c.testo3}
              editable={puo}
              multiline
              style={[s.input, s.area, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
            />

            {puo ? <Pulsante testo={id ? t('voipai.numeri.salva') : t('voipai.numeri.crea')} occupato={occupato} onPress={() => void salva()} /> : null}
            {puo && id ? <Pulsante testo={t('voipai.numeri.elimina')} variante="pericolo" icona="trash" onPress={elimina} /> : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <SceltaElenco
        aperto={sceltaPersona}
        titolo={t('voipai.numeri.collaboratore')}
        voci={persone}
        scelte={m?.collaboratoreId ? [m.collaboratoreId] : []}
        vuota={t('voipai.numeri.nessuno')}
        chiudi={() => setSceltaPersona(false)}
        scegli={(ids) => cambia('collaboratoreId', ids[0] || null)}
      />

      <Foglio aperto={elencoAperto} titolo={t('voipai.numeri.scegli')} chiudi={() => setElencoAperto(false)}>
        <ScrollView contentContainerStyle={s.elenco}>
          <Text style={[s.aiuto, { color: c.testo3 }]}>{t('voipai.numeri.scegliAiuto')}</Text>
          <View style={[s.lista, { backgroundColor: c.superficie }]}>
            {(disponibili || []).map((d, i, tutti) => {
              const scelto = d.numero === m?.numero
              const archiviato = !!d.esistente && !d.inUso
              const dettaglio = d.inUso
                ? t('voipai.numeri.inUso', { nome: d.esistente?.nome || '' })
                : archiviato
                  ? t('voipai.numeri.archiviato', { nome: d.esistente?.nome || '' })
                  : d.operatore === 'voiptel'
                    ? d.trunk?.nome || t('voipai.numeri.trunk')
                    : d.etichetta || t('voipai.numeri.accountTwilio')
              return (
                <Pressable
                  key={d.numero}
                  disabled={d.inUso}
                  onPress={() => scegliNumero(d)}
                  style={({ pressed }) => [
                    s.voce,
                    i < tutti.length - 1 && { borderBottomColor: c.bordo, borderBottomWidth: StyleSheet.hairlineWidth },
                    d.inUso ? { opacity: 0.45 } : null,
                    pressed ? { opacity: 0.6 } : null,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: d.inUso, selected: scelto }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[s.voceNumero, { color: c.testo }]} numberOfLines={1}>
                      {d.numero}
                    </Text>
                    <Text style={[s.voceDettaglio, { color: c.testo2 }]} numberOfLines={2}>
                      {dettaglio}
                    </Text>
                  </View>
                  <MarchioNumero operatore={d.operatore} altezza={16} />
                  {scelto ? <Ionicons name="checkmark-circle" size={20} color={c.primario} /> : null}
                </Pressable>
              )
            })}
          </View>
        </ScrollView>
      </Foglio>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  tasto: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.s },
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  avviso: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, padding: spazio.m, borderRadius: raggio.m },
  avvisoTesto: { flex: 1, fontSize: 14 },
  etichetta: { fontSize: 14, fontWeight: '600', marginTop: spazio.s },
  aiuto: { fontSize: 13, marginHorizontal: spazio.s },
  input: { fontSize: 17, padding: spazio.m, borderRadius: raggio.m, borderWidth: StyleSheet.hairlineWidth },
  grande: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  area: { minHeight: 90, textAlignVertical: 'top' },
  fisso: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spazio.m, minHeight: 56 },
  scegli: { fontSize: 17, fontWeight: '600' },
  elenco: { padding: spazio.l, gap: spazio.s },
  lista: { borderRadius: raggio.m, overflow: 'hidden' },
  voce: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.l, paddingVertical: spazio.m, minHeight: 60 },
  voceNumero: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  voceDettaglio: { fontSize: 13, marginTop: 2 },
})
