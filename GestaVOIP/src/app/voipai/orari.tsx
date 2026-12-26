/**
 * Orari di apertura e giorni di chiusura di VOIP AI: la settimana con le
 * fasce di ogni giorno («Chiuso» se non ne ha) e le chiusure in programma.
 * L'amministratore di Odoo le cambia qui (tocco su una fascia o su una
 * chiusura, + per aggiungere); gli altri le vedono soltanto.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { loc, t } from '../../i18n'
import { leggi, scrivi } from '../../odoo/archivio'
import {
  chiusure as caricaChiusure,
  eliminaChiusura,
  eliminaFascia,
  ora,
  orari as caricaOrari,
  puoModificareOrari,
  salvaChiusura,
  salvaFascia,
  type Chiusura,
  type Fascia,
} from '../../odoo/voipai'
import { SceltaGiorno, SceltaOra } from '../../ui/calendario/Selettori'
import { Caricamento } from '../../ui/Caricamento'
import { Foglio } from '../../ui/Foglio'
import { giornoIso } from '../../ui/formatoCrm'
import { Pulsante } from '../../ui/Pulsante'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { Gruppo, Riga, RigaInterruttore } from '../../ui/voipai/Pezzi'
import { useApp } from '../../voip/Contesto'

const GIORNI = [0, 1, 2, 3, 4, 5, 6]

type Dati = { fasce: Fascia[]; chiusure: Chiusura[] }
type FasciaInModifica = { id?: number; giorno: number; dalle: number; alle: number }
type ChiusuraInModifica = Omit<Chiusura, 'id'> & { id?: number }

function giorno(iso: string): string {
  return iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(loc(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : ''
}

/** 8.5 -> Date di oggi alle 08:30 (per il selettore dell'ora), e ritorno. */
function inData(ore: number): Date {
  const d = new Date()
  d.setHours(Math.floor(ore), Math.round((ore % 1) * 60), 0, 0)
  return d
}
function inOre(d: Date): number {
  return d.getHours() + d.getMinutes() / 60
}

export default function SchermataOrari() {
  const c = useColori()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0
  const [dati, setDati] = useState<Dati | null>(() => leggi<Dati>(server, uid, 'voipai-orari'))
  const [admin, setAdmin] = useState(false)
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)
  const [fascia, setFascia] = useState<FasciaInModifica | null>(null)
  const [chiusura, setChiusura] = useState<ChiusuraInModifica | null>(null)
  const [selettore, setSelettore] = useState<'giorno' | 'dalle' | 'alle' | 'dal' | 'al' | null>(null)
  const [occupato, setOccupato] = useState(false)

  const aggiorna = useCallback(async () => {
    if (!server) {
      return
    }
    try {
      const [f, ch, a] = await Promise.all([caricaOrari(server), caricaChiusure(server), puoModificareOrari(server)])
      const d = { fasce: f, chiusure: ch }
      setDati(d)
      setAdmin(a)
      scrivi(server, uid, 'voipai-orari', d)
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

  async function esegui(azione: () => Promise<unknown>, dopo: () => void) {
    setOccupato(true)
    try {
      await azione()
      dopo()
      await aggiorna()
    } catch (e) {
      Alert.alert(t('voipai.orari.nonSalvato'), e instanceof Error ? e.message : String(e))
    } finally {
      setOccupato(false)
    }
  }

  function salvaLaFascia() {
    if (!fascia) {
      return
    }
    if (fascia.alle <= fascia.dalle) {
      Alert.alert(t('voipai.orari.nonSalvato'), t('voipai.orari.orariSbagliati'))
      return
    }
    void esegui(() => salvaFascia(server, fascia), () => setFascia(null))
  }

  function salvaLaChiusura() {
    if (!chiusura) {
      return
    }
    if (!chiusura.motivo.trim()) {
      Alert.alert(t('voipai.orari.nonSalvato'), t('voipai.orari.scriviMotivo'))
      return
    }
    void esegui(() => salvaChiusura(server, chiusura), () => setChiusura(null))
  }

  function chiedi(titolo: string, azione: () => Promise<unknown>, dopo: () => void) {
    Alert.alert(titolo, undefined, [
      { text: t('comune.annulla'), style: 'cancel' },
      { text: t('comune.elimina'), style: 'destructive', onPress: () => void esegui(azione, dopo) },
    ])
  }

  const oggi = giornoIso(new Date())
  // Le chiusure passate (non ricorrenti) non servono piu': si mostrano quelle in corso e future.
  const prossime = (dati?.chiusure || []).filter((ch) => ch.ogniAnno || (ch.al || ch.dal) >= oggi).sort((a, b) => a.dal.localeCompare(b.dal))

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={t('voipai.orari')} />
      {!dati ? (
        errore ? (
          <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text>
        ) : (
          <Caricamento style={{ marginTop: spazio.xxl }} />
        )
      ) : (
        <ScrollView contentContainerStyle={s.contenuto} refreshControl={<RefreshControl refreshing={ricarica} onRefresh={tiraGiu} tintColor={c.primario} />}>
          {!admin ? (
            <View style={[s.avviso, { backgroundColor: c.superficie2 }]}>
              <Ionicons name="lock-closed" size={16} color={c.testo2} />
              <Text style={[s.avvisoTesto, { color: c.testo2 }]}>{t('voipai.orari.soloLettura')}</Text>
            </View>
          ) : null}

          <Gruppo titolo={t('voipai.orari.apertura')} testo={t('voipai.orari.aperturaTesto')}>
            {GIORNI.map((g, i) => {
              const fasce = dati.fasce.filter((f) => f.giorno === g).sort((a, b) => a.dalle - b.dalle)
              return (
                <View key={g} style={[s.giorno, i < GIORNI.length - 1 && { borderBottomColor: c.bordo, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                  <Text style={[s.giornoNome, { color: c.testo }]}>{t(`voipai.giorno.${g}`)}</Text>
                  <View style={s.fasce}>
                    {fasce.length ? (
                      fasce.map((f) => (
                        <Pressable
                          key={f.id}
                          disabled={!admin}
                          onPress={() => setFascia({ ...f })}
                          style={[s.fascia, { backgroundColor: c.primarioTenue }]}
                          accessibilityRole={admin ? 'button' : undefined}
                        >
                          <Text style={[s.fasciaTesto, { color: c.primario }]}>
                            {ora(f.dalle)}–{ora(f.alle)}
                          </Text>
                        </Pressable>
                      ))
                    ) : (
                      <Text style={[s.chiuso, { color: c.testo3 }]}>{t('voipai.orari.chiuso')}</Text>
                    )}
                  </View>
                  {admin ? (
                    <Pressable
                      onPress={() => setFascia({ giorno: g, dalle: 8, alle: 12 })}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`${t('voipai.orari.aggiungi')} ${t(`voipai.giorno.${g}`)}`}
                    >
                      <Ionicons name="add-circle-outline" size={24} color={c.primario} />
                    </Pressable>
                  ) : null}
                </View>
              )
            })}
          </Gruppo>

          <Gruppo titolo={t('voipai.orari.chiusure')} testo={t('voipai.orari.chiusureTesto')}>
            {prossime.length ? (
              prossime.map((ch, i) => (
                <Riga
                  key={ch.id}
                  etichetta={ch.motivo}
                  valore={[ch.al && ch.al !== ch.dal ? `${giorno(ch.dal)} – ${giorno(ch.al)}` : giorno(ch.dal), ch.ogniAnno ? t('voipai.orari.ogniAnno') : '']
                    .filter(Boolean)
                    .join('\n')}
                  icona={ch.ogniAnno ? 'repeat' : 'calendar'}
                  onPress={admin ? () => setChiusura({ ...ch }) : undefined}
                  ultima={i === prossime.length - 1}
                />
              ))
            ) : (
              <Text style={[s.vuoto, { color: c.testo3 }]}>{t('voipai.orari.nessunaChiusura')}</Text>
            )}
          </Gruppo>
          {admin ? (
            <Pulsante
              testo={t('voipai.orari.nuovaChiusura')}
              variante="tenue"
              icona="add"
              onPress={() => setChiusura({ motivo: '', dal: oggi, al: '', ogniAnno: false, messaggio: '' })}
            />
          ) : null}
        </ScrollView>
      )}

      <Foglio aperto={fascia !== null} titolo={t('voipai.orari.fascia')} chiudi={() => setFascia(null)} fatto={t('comune.annulla')}>
        {fascia ? (
          <View style={s.foglio}>
            <Gruppo>
              <Riga etichetta={t('voipai.orari.giorno')} valore={t(`voipai.giorno.${fascia.giorno}`)} onPress={() => setSelettore('giorno')} />
              <Riga etichetta={t('voipai.orari.dalle')} valore={ora(fascia.dalle)} onPress={() => setSelettore('dalle')} />
              <Riga etichetta={t('voipai.orari.alle')} valore={ora(fascia.alle)} onPress={() => setSelettore('alle')} ultima />
            </Gruppo>
            {selettore === 'giorno' ? (
              <View style={[s.scelte, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
                {GIORNI.map((g) => (
                  <Pressable
                    key={g}
                    onPress={() => {
                      setFascia({ ...fascia, giorno: g })
                      setSelettore(null)
                    }}
                    style={[s.scelta, { backgroundColor: g === fascia.giorno ? c.primario : 'transparent' }]}
                  >
                    <Text style={{ color: g === fascia.giorno ? '#FFFFFF' : c.testo, fontWeight: '600' }}>{t(`voipai.giorno.${g}`)}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <Pulsante testo={t('voipai.orari.salva')} occupato={occupato} onPress={salvaLaFascia} />
            {fascia.id ? (
              <Pulsante
                testo={t('voipai.orari.elimina')}
                variante="pericolo"
                icona="trash"
                onPress={() => chiedi(t('voipai.orari.elimina'), () => eliminaFascia(server, fascia.id as number), () => setFascia(null))}
              />
            ) : null}
          </View>
        ) : null}
        <SceltaOra
          aperto={selettore === 'dalle' || selettore === 'alle'}
          titolo={selettore === 'alle' ? t('voipai.orari.alle') : t('voipai.orari.dalle')}
          valore={inData(fascia ? (selettore === 'alle' ? fascia.alle : fascia.dalle) : 8)}
          chiudi={() => setSelettore(null)}
          scegli={(d) => {
            if (fascia) {
              setFascia({ ...fascia, [selettore === 'alle' ? 'alle' : 'dalle']: inOre(d) })
            }
            setSelettore(null)
          }}
        />
      </Foglio>

      <Foglio aperto={chiusura !== null} titolo={chiusura?.id ? t('voipai.orari.chiusura') : t('voipai.orari.nuovaChiusura')} chiudi={() => setChiusura(null)} fatto={t('comune.annulla')}>
        {chiusura ? (
          <ScrollView contentContainerStyle={s.foglio} keyboardShouldPersistTaps="handled">
            <Text style={[s.etichetta, { color: c.testo2 }]}>{t('voipai.orari.motivo')}</Text>
            <TextInput
              value={chiusura.motivo}
              onChangeText={(v) => setChiusura({ ...chiusura, motivo: v })}
              placeholder={t('voipai.orari.motivoEsempio')}
              placeholderTextColor={c.testo3}
              style={[s.input, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
            />
            <Gruppo>
              <Riga etichetta={t('voipai.orari.dal')} valore={giorno(chiusura.dal)} onPress={() => setSelettore('dal')} />
              <Riga etichetta={t('voipai.orari.al')} valore={chiusura.al ? giorno(chiusura.al) : ''} vuoto={t('voipai.orari.unGiorno')} onPress={() => setSelettore('al')} />
              <RigaInterruttore etichetta={t('voipai.orari.ogniAnno')} valore={chiusura.ogniAnno} cambia={(v) => setChiusura({ ...chiusura, ogniAnno: v })} ultima />
            </Gruppo>
            <Text style={[s.etichetta, { color: c.testo2 }]}>{t('voipai.orari.messaggio')}</Text>
            <TextInput
              value={chiusura.messaggio}
              onChangeText={(v) => setChiusura({ ...chiusura, messaggio: v })}
              placeholder={t('voipai.orari.messaggioEsempio')}
              placeholderTextColor={c.testo3}
              multiline
              style={[s.input, s.area, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
            />
            <Pulsante testo={t('voipai.orari.salva')} occupato={occupato} onPress={salvaLaChiusura} />
            {chiusura.id ? (
              <Pulsante
                testo={t('voipai.orari.eliminaChiusura')}
                variante="pericolo"
                icona="trash"
                onPress={() => chiedi(t('voipai.orari.eliminaChiusura'), () => eliminaChiusura(server, chiusura.id as number), () => setChiusura(null))}
              />
            ) : null}
          </ScrollView>
        ) : null}
        <SceltaGiorno
          aperto={selettore === 'dal' || selettore === 'al'}
          titolo={selettore === 'al' ? t('voipai.orari.al') : t('voipai.orari.dal')}
          valore={new Date(`${(selettore === 'al' ? chiusura?.al || chiusura?.dal : chiusura?.dal) || oggi}T12:00:00`)}
          chiudi={() => setSelettore(null)}
          scegli={(d) => {
            if (chiusura) {
              const iso = giornoIso(d)
              setChiusura(selettore === 'al' ? { ...chiusura, al: iso } : { ...chiusura, dal: iso, al: chiusura.al && chiusura.al < iso ? '' : chiusura.al })
            }
            setSelettore(null)
          }}
        />
      </Foglio>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.s },
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  avviso: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, padding: spazio.m, borderRadius: raggio.m },
  avvisoTesto: { flex: 1, fontSize: 14 },
  giorno: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, paddingVertical: spazio.m },
  giornoNome: { width: 100, fontSize: 16, fontWeight: '600' },
  fasce: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fascia: { paddingHorizontal: 10, height: 28, borderRadius: 14, justifyContent: 'center' },
  fasciaTesto: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chiuso: { fontSize: 15 },
  vuoto: { fontSize: 15, paddingVertical: spazio.m },
  foglio: { padding: spazio.l, gap: spazio.m },
  scelte: { borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, padding: spazio.s, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  scelta: { paddingHorizontal: 12, height: 36, borderRadius: 18, justifyContent: 'center' },
  etichetta: { fontSize: 14, fontWeight: '600' },
  input: { fontSize: 17, padding: spazio.m, borderRadius: raggio.m, borderWidth: StyleSheet.hairlineWidth },
  area: { minHeight: 90, textAlignVertical: 'top' },
})
