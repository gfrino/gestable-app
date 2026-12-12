/**
 * Un numero di VOIP AI, nuovo (senza «id») o da cambiare: etichetta, numero,
 * operatore (VoipTel con il suo trunk, o Twilio), numero principale, linea
 * diretta di un collaboratore, attivo, note. Le regole (un solo principale,
 * una linea diretta per collaboratore, numero unico) le controlla Odoo: il
 * suo messaggio arriva cosi' com'e'.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import {
  collaboratori as caricaCollaboratori,
  creaNumero,
  eliminaNumero,
  leggiNumero,
  puoModificareNumeri,
  salvaNumero,
  trunk as caricaTrunk,
  type ModificheNumero,
  type Operatore as TipoOperatore,
  type Scelta,
} from '../../odoo/voipai'
import { chiamaNumero } from '../../ui/chiama'
import { Caricamento } from '../../ui/Caricamento'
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
  const [linee, setLinee] = useState<Scelta[]>([])
  const [puo, setPuo] = useState(!id)
  const [scelta, setScelta] = useState<'collaboratore' | 'trunk' | null>(null)
  const [occupato, setOccupato] = useState(false)
  const [errore, setErrore] = useState('')

  useEffect(() => {
    if (!server) {
      return
    }
    let vivo = true
    void (async () => {
      try {
        const [n, p, l, scrive] = await Promise.all([
          id ? leggiNumero(server, id) : Promise.resolve(null),
          caricaCollaboratori(server).catch(() => []),
          caricaTrunk(server),
          puoModificareNumeri(server),
        ])
        if (!vivo) {
          return
        }
        setPersone(p)
        setLinee(l)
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
        } else if (!id && l.length === 1) {
          // Con un solo trunk VoipTel lo si sceglie subito.
          setM((x) => (x && !x.trunkId ? { ...x, trunkId: l[0].id } : x))
          setNomi((x) => ({ ...x, trunk: l[0].nome }))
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
  const nomeTrunk = m?.trunkId ? linee.find((l) => l.id === m.trunkId)?.nome || nomi.trunk : ''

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
            <TextInput
              value={m.numero}
              onChangeText={(v) => cambia('numero', v)}
              placeholder={t('voipai.numeri.numeroEsempio')}
              placeholderTextColor={c.testo3}
              keyboardType="phone-pad"
              editable={puo}
              autoFocus={!id}
              style={[s.input, s.grande, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
            />
            <Text style={[s.aiuto, { color: c.testo3 }]}>{t('voipai.numeri.numeroAiuto')}</Text>

            <Text style={[s.etichetta, { color: c.testo2 }]}>{t('voipai.numeri.etichetta')}</Text>
            <TextInput
              value={m.nome}
              onChangeText={(v) => cambia('nome', v)}
              placeholder={t('voipai.numeri.etichettaEsempio')}
              placeholderTextColor={c.testo3}
              editable={puo}
              style={[s.input, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
            />

            <Gruppo titolo={t('voipai.numeri.operatore')}>
              <View style={s.operatori}>
                {(['voiptel', 'twilio'] as TipoOperatore[]).map((o) => {
                  const attivo = m.operatore === o
                  return (
                    <Pressable
                      key={o}
                      disabled={!puo}
                      onPress={() => cambia('operatore', o)}
                      style={[s.operatore, { borderColor: attivo ? c.primario : c.bordo, backgroundColor: attivo ? c.primarioTenue : 'transparent' }]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: attivo, disabled: !puo }}
                    >
                      <MarchioNumero operatore={o} altezza={20} />
                      {attivo ? <Ionicons name="checkmark-circle" size={18} color={c.primario} style={s.spunta} /> : null}
                    </Pressable>
                  )
                })}
              </View>
              {m.operatore === 'voiptel' ? (
                <Riga
                  etichetta={t('voipai.numeri.trunk')}
                  valore={nomeTrunk}
                  vuoto={t('voipai.numeri.nessunTrunk')}
                  onPress={puo && linee.length ? () => setScelta('trunk') : undefined}
                  ultima
                />
              ) : null}
            </Gruppo>

            <Gruppo testo={m.collaboratoreId ? t('voipai.numeri.collaboratoreAiuto') : t('voipai.numeri.principaleAiuto')}>
              <Riga
                etichetta={t('voipai.numeri.collaboratore')}
                valore={nomeCollaboratore}
                vuoto={t('voipai.numeri.nessuno')}
                onPress={puo ? () => setScelta('collaboratore') : undefined}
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
        aperto={scelta !== null}
        titolo={scelta === 'trunk' ? t('voipai.numeri.trunk') : t('voipai.numeri.collaboratore')}
        voci={scelta === 'trunk' ? linee : persone}
        scelte={scelta === 'trunk' ? (m?.trunkId ? [m.trunkId] : []) : m?.collaboratoreId ? [m.collaboratoreId] : []}
        vuota={scelta === 'trunk' ? t('voipai.numeri.nessunTrunk') : t('voipai.numeri.nessuno')}
        chiudi={() => setScelta(null)}
        scegli={(ids) => {
          if (scelta === 'trunk') {
            cambia('trunkId', ids[0] || null)
          } else {
            cambia('collaboratoreId', ids[0] || null)
          }
        }}
      />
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
  operatori: { flexDirection: 'row', gap: spazio.s, paddingVertical: spazio.m },
  operatore: { flex: 1, height: 52, borderRadius: raggio.m, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  spunta: { position: 'absolute', top: 4, right: 4 },
})
