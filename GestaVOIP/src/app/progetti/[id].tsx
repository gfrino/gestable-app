/**
 * Un'attivita' di progetto, tutta su una schermata: titolo e priorita', stato
 * (completata con un tocco), fase, progetto, assegnatari, scadenza, cliente
 * con chiama ed email, etichette e traguardo, descrizione, sottoattivita', ore
 * con il timer, promemoria e conversazione. Ogni modifica va subito in Odoo.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useState, type ReactNode } from 'react'
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import { urlAvatar } from '../../odoo/lavoro'
import {
  aggiorna,
  aggiungiOre,
  avviaTimer,
  chiusa,
  dettaglio,
  elenco,
  fasi as caricaFasi,
  FATTA,
  fermaTimer,
  IN_ATTESA,
  IN_CORSO,
  MODELLO,
  ore as caricaOre,
  progetti,
  sottoattivita,
  struttura,
  type Attivita,
  type Dettaglio,
  type Fase,
  type Modifica,
  type RigaOre,
  type Scelta,
  type Struttura,
} from '../../odoo/progetti'
import { segui } from '../../odoo/registro'
import { apriInOdooWeb } from '../../ui/apriRecord'
import { AttivitaRecord } from '../../ui/AttivitaRecord'
import { Avatar } from '../../ui/Avatar'
import { Caricamento } from '../../ui/Caricamento'
import { CercaPersone } from '../../ui/calendario/CercaPersone'
import { SceltaGiorno } from '../../ui/calendario/Selettori'
import { chiamaNumero } from '../../ui/chiama'
import { Foglio } from '../../ui/Foglio'
import { giornoIso } from '../../ui/formatoCrm'
import { colorePriorita, leggiOre, oreMinuti } from '../../ui/formatoHelpdesk'
import { coloreScadenza, coloreStato, giornoScadenza, iconaStato } from '../../ui/formatoProgetti'
import { Persone } from '../../ui/progetti/Persone'
import { Pulsante } from '../../ui/Pulsante'
import { Registro } from '../../ui/Registro'
import { SceltaElenco } from '../../ui/SceltaElenco'
import { SceltaRicerca } from '../../ui/SceltaRicerca'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

type Aperto = 'stato' | 'etichette' | 'traguardi' | 'progetto' | 'persone' | 'cliente' | 'scadenza' | 'testi' | 'ore'

const TEMPI = [0.25, 0.5, 1, 1.5, 2]

function errore(titolo: string, e: unknown) {
  Alert.alert(titolo, e instanceof Error ? e.message : String(e))
}

/** La scadenza da cui parte il calendario: quella di adesso, o oggi a fine giornata. */
function baseScadenza(scadenza: string): Date {
  const d = scadenza ? new Date(scadenza) : new Date()
  if (!scadenza) {
    d.setHours(18, 0, 0, 0)
  }
  return d
}

export default function SchedaAttivita() {
  const c = useColori()
  const router = useRouter()
  const { id: idTesto } = useLocalSearchParams<{ id: string }>()
  const id = Number(idTesto)
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0

  const [a, setA] = useState<Dettaglio | null>(null)
  const [st, setSt] = useState<Struttura | null>(null)
  const [elencoFasi, setElencoFasi] = useState<Fase[]>([])
  const [figlie, setFiglie] = useState<Attivita[]>([])
  // null: le ore ci sono ma l'utente non le puo' leggere.
  const [righeOre, setRigheOre] = useState<RigaOre[] | null>(null)
  const [problema, setProblema] = useState('')
  const [versione, setVersione] = useState(0)
  const [aperto, setAperto] = useState<Aperto | null>(null)
  const [voci, setVoci] = useState<Scelta[]>([])
  const [tutta, setTutta] = useState(false)
  const [titolo, setTitolo] = useState('')
  const [descrizione, setDescrizione] = useState('')
  const [tempo, setTempo] = useState('')
  const [cosa, setCosa] = useState('')
  const [occupato, setOccupato] = useState('')

  const ricarica = useCallback(async () => {
    if (!server || !id) {
      return
    }
    try {
      const [s1, r] = await Promise.all([struttura(server), dettaglio(server, id)])
      if (!r) {
        setA(null)
        setProblema(t('progetti.nonTrovata'))
        return
      }
      const [f, figli, o] = await Promise.all([
        r.progettoId ? caricaFasi(server, r.progettoId).catch(() => [] as Fase[]) : [],
        r.sotto ? sottoattivita(server, id).catch(() => [] as Attivita[]) : [],
        r.ore ? caricaOre(server, id).catch(() => null) : null,
      ])
      setSt(s1)
      setA(r)
      setElencoFasi(f)
      setFiglie(figli)
      setRigheOre(o)
      setProblema('')
      setVersione((v) => v + 1)
    } catch (e) {
      setProblema(e instanceof Error ? e.message : String(e))
    }
  }, [server, id])

  useFocusEffect(
    useCallback(() => {
      void ricarica()
    }, [ricarica]),
  )

  async function cambia(m: Modifica, ottimista?: Partial<Dettaglio>) {
    if (!a) {
      return
    }
    const prima = a
    if (ottimista) {
      setA({ ...a, ...ottimista })
    }
    try {
      await aggiorna(server, a.id, m)
      await ricarica()
    } catch (e) {
      setA(prima)
      errore(t('progetti.nonSalvata'), e)
    }
  }

  async function apriElenco(quale: 'etichette' | 'traguardi') {
    setVoci([])
    setAperto(quale)
    setVoci(await elenco(server, quale, a?.progettoId || null).catch(() => []))
  }

  function cambiaPersone(persone: Scelta[]) {
    void cambia({ persone: persone.map((p) => p.id) }, { persone, assegnatari: persone.map((p) => p.id) })
  }

  async function seguiAttivita() {
    if (!a) {
      return
    }
    const prima = a
    setA({ ...a, segue: !a.segue })
    try {
      await segui(server, uid, MODELLO, a.id, !a.segue)
    } catch (e) {
      setA(prima)
      errore(t('progetti.nonSalvata'), e)
    }
  }

  /** Il cerchio di una sottoattivita': completata o di nuovo in corso. */
  async function spunta(f: Attivita) {
    const stato = chiusa(f.stato) ? IN_CORSO : FATTA
    setFiglie((l) => l.map((x) => (x.id === f.id ? { ...x, stato } : x)))
    try {
      await aggiorna(server, f.id, { stato })
      await ricarica()
    } catch (e) {
      setFiglie((l) => l.map((x) => (x.id === f.id ? f : x)))
      errore(t('progetti.nonSalvata'), e)
    }
  }

  async function timer() {
    if (!a) {
      return
    }
    setOccupato('timer')
    try {
      await (a.timer === 'stop' ? fermaTimer(server, a.id) : avviaTimer(server, a))
      await ricarica()
    } catch (e) {
      errore(t('progetti.oreNonSalvate'), e)
    }
    setOccupato('')
  }

  async function registraOre() {
    if (!a) {
      return
    }
    const n = leggiOre(tempo)
    if (n <= 0) {
      Alert.alert(t('progetti.oreNonSalvate'), t('progetti.oreNonValide'))
      return
    }
    setOccupato('ore')
    try {
      await aggiungiOre(server, a, n, cosa, giornoIso(new Date()))
      setAperto(null)
      setTempo('')
      setCosa('')
      await ricarica()
    } catch (e) {
      errore(t('progetti.oreNonSalvate'), e)
    }
    setOccupato('')
  }

  function salvaTesti() {
    if (!a) {
      return
    }
    if (!titolo.trim()) {
      Alert.alert(t('progetti.nonSalvata'), t('progetti.scriviTitolo'))
      return
    }
    setAperto(null)
    // La descrizione si riscrive solo se e' cambiata: in Odoo puo' avere una formattazione.
    const m = {
      ...(titolo.trim() !== a.titolo ? { titolo: titolo.trim() } : {}),
      ...(!a.descrizioneFormattata && descrizione !== a.descrizione ? { descrizione } : {}),
    }
    if (Object.keys(m).length) {
      void cambia(m, m)
    }
  }

  if (!a) {
    return (
      <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
        <Testata titolo={t('progetti.attivita')} />
        {problema ? <Text style={[s.problema, { color: c.rosso }]}>{problema}</Text> : <Caricamento style={{ marginTop: spazio.xxl }} />}
      </SafeAreaView>
    )
  }

  const eChiusa = chiusa(a.stato)
  const nomeStato = st?.stati.find((x) => x.valore === a.stato)?.nome || ''
  // «In attesa» lo mette e lo toglie Odoo: qui si vede, ma non si sceglie.
  const statiVoci = (st?.stati || []).map((x, i) => ({ id: i + 1, nome: x.nome, valore: x.valore })).filter((x) => x.valore !== IN_ATTESA)
  const lunga = a.descrizione.length > 360 || a.descrizione.split('\n').length > 8

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata
        titolo={t('progetti.attivita')}
        sottotitolo={a.progetto || t('progetti.privata')}
        destra={
          <Pressable
            onPress={() => void seguiAttivita()}
            hitSlop={10}
            style={s.tasto}
            accessibilityRole="switch"
            accessibilityState={{ checked: a.segue }}
            accessibilityLabel={a.segue ? t('progetti.seguita') : t('progetti.segui')}
          >
            <Ionicons name={a.segue ? 'notifications' : 'notifications-outline'} size={24} color={a.segue ? c.primario : c.testo2} />
          </Pressable>
        }
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.contenuto} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          {a.padre ? (
            <Pressable onPress={() => router.push({ pathname: '/progetti/[id]', params: { id: String(a.padre?.id) } })} hitSlop={6} style={s.padre} accessibilityRole="button">
              <Ionicons name="return-up-back" size={16} color={c.primario} />
              <Text style={[s.sotto, { color: c.primario, flexShrink: 1 }]} numberOfLines={1}>
                {t('progetti.parteDi')} {a.padre.nome}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => {
              setTitolo(a.titolo)
              setDescrizione(a.descrizione)
              setAperto('testi')
            }}
            accessibilityRole="button"
            accessibilityHint={t('progetti.modifica')}
          >
            <Text style={[s.titolo, { color: c.testo }]}>{a.titolo}</Text>
          </Pressable>
          <View style={s.sottoTitolo}>
            <Pressable
              onPress={() => setAperto('stato')}
              style={[s.stato, { backgroundColor: c.superficie, borderColor: c.bordo }]}
              accessibilityRole="button"
              accessibilityLabel={`${t('progetti.stato')}: ${nomeStato}`}
            >
              <Ionicons name={iconaStato(a.stato)} size={18} color={coloreStato(a.stato, c)} />
              <Text style={[s.statoTesto, { color: c.testo }]} numberOfLines={1}>
                {nomeStato}
              </Text>
              <Ionicons name="chevron-down" size={14} color={c.testo3} />
            </Pressable>
            <View style={s.stelle}>
              {Array.from({ length: st?.stelle || 1 }, (_, i) => i + 1).map((n) => {
                const nuova = a.priorita === n ? n - 1 : n
                return (
                  <Pressable
                    key={n}
                    onPress={() => void cambia({ priorita: nuova }, { priorita: nuova })}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('progetti.priorita')} ${n}`}
                  >
                    <Ionicons name={a.priorita >= n ? 'star' : 'star-outline'} size={24} color={a.priorita >= n ? colorePriorita(a.priorita, c) : c.testo3} />
                  </Pressable>
                )
              })}
            </View>
          </View>

          {elencoFasi.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.fasi} style={s.fasiRiga}>
              {elencoFasi.map((f) => {
                const attiva = f.id === a.faseId
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => (attiva ? undefined : void cambia({ faseId: f.id }, { faseId: f.id, fase: f.nome }))}
                    style={[s.fase, { backgroundColor: attiva ? c.primario : c.superficie, borderColor: attiva ? c.primario : c.bordo }]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: attiva }}
                  >
                    <Text style={[s.faseTesto, { color: attiva ? c.primarioTesto : c.testo }]} numberOfLines={1}>
                      {f.nome}
                    </Text>
                  </Pressable>
                )
              })}
            </ScrollView>
          ) : null}

          <Pulsante
            testo={eChiusa ? t('progetti.riapri') : t('progetti.completa')}
            variante={eChiusa ? 'tenue' : 'primario'}
            onPress={() => void cambia({ stato: eChiusa ? IN_CORSO : FATTA }, { stato: eChiusa ? IN_CORSO : FATTA })}
          />

          <Sezione titolo={t('progetti.assegnatari')}>
            <Persone server={server} persone={a.persone} aggiungi={() => setAperto('persone')} togli={(x) => cambiaPersone(a.persone.filter((p) => p.id !== x))} />
            {uid && !a.assegnatari.includes(uid) ? (
              <Pressable
                onPress={() => cambiaPersone([...a.persone, { id: uid, nome: sessione?.utente.name || '' }])}
                style={({ pressed }) => [s.aMe, { backgroundColor: pressed ? c.superficie2 : c.primarioTenue }]}
                accessibilityRole="button"
              >
                <Ionicons name="hand-left" size={16} color={c.primario} />
                <Text style={[s.aMeTesto, { color: c.primario }]} numberOfLines={1}>
                  {t('progetti.assegnaAMe')}
                </Text>
              </Pressable>
            ) : null}
          </Sezione>

          <Sezione>
            <Campo etichetta={t('progetti.scadenza')} onPress={() => setAperto('scadenza')}>
              <Text style={[s.valore, { color: a.scadenza ? coloreScadenza(a.scadenza, a.stato, c) : c.testo3 }]} numberOfLines={1}>
                {giornoScadenza(a.scadenza) || t('progetti.nessunaScadenza')}
              </Text>
            </Campo>
            {a.scadenza ? (
              <Pressable onPress={() => void cambia({ scadenza: null }, { scadenza: '' })} hitSlop={6} style={s.togli} accessibilityRole="button">
                <Text style={[s.link, { color: c.primario }]}>{t('progetti.togliScadenza')}</Text>
              </Pressable>
            ) : null}
            {/* Una sottoattivita' segue il progetto del padre: si sposta il padre. */}
            <Campo etichetta={t('progetti.progetto')} valore={a.progetto || t('progetti.privata')} onPress={a.padre ? undefined : () => setAperto('progetto')} />
            {a.traguardi ? <Campo etichetta={t('progetti.traguardo')} valore={a.traguardo?.nome} vuoto={t('progetti.nessunTraguardo')} onPress={() => void apriElenco('traguardi')} /> : null}
            <Campo etichetta={t('progetti.etichette')} onPress={() => void apriElenco('etichette')}>
              {a.etichette.length ? (
                <View style={s.etichette}>
                  {a.etichette.map((e) => (
                    <View key={e.id} style={[s.etichetta, { backgroundColor: c.superficie2 }]}>
                      <Text style={[s.etichettaTesto, { color: c.testo }]} numberOfLines={1}>
                        {e.nome}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={[s.valore, { color: c.testo3 }]}>{t('progetti.nessuna')}</Text>
              )}
            </Campo>
          </Sezione>

          <Sezione titolo={t('progetti.cliente')}>
            <Pressable onPress={() => setAperto('cliente')} style={s.riga} accessibilityRole="button">
              {a.clienteId ? <Avatar nome={a.cliente} lato={40} url={urlAvatar(server, 'res.partner', a.clienteId)} logo={a.clienteAzienda} /> : <Avatar nome="?" lato={40} icona="person-outline" />}
              <Text style={[s.valore, { flex: 1, color: a.cliente ? c.testo : c.testo3 }]} numberOfLines={1}>
                {a.cliente || t('progetti.nessunCliente')}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={c.testo3} />
            </Pressable>
            {a.clienteId ? (
              <View style={s.azioni}>
                {a.telefono ? <Azione icona="call" testo={t('progetti.chiama')} onPress={() => chiamaNumero(sessione, a.telefono, a.cliente)} /> : null}
                {a.email ? <Azione icona="mail" testo={t('progetti.email')} onPress={() => void Linking.openURL(`mailto:${a.email}`)} /> : null}
                <Azione icona="person-circle" testo={t('progetti.scheda')} onPress={() => router.push({ pathname: '/contatti/[id]', params: { id: String(a.clienteId) } })} />
              </View>
            ) : null}
          </Sezione>

          {a.descrizione ? (
            <Sezione titolo={t('progetti.descrizione')}>
              <Text style={[s.descrizione, { color: c.testo }]} numberOfLines={tutta ? undefined : 8} selectable>
                {a.descrizione}
              </Text>
              {lunga ? (
                <Pressable onPress={() => setTutta(!tutta)} hitSlop={8} accessibilityRole="button">
                  <Text style={[s.link, { color: c.primario }]}>{tutta ? t('progetti.mostraMeno') : t('progetti.mostraTutto')}</Text>
                </Pressable>
              ) : null}
            </Sezione>
          ) : null}

          <Sezione titolo={a.sotto ? `${t('progetti.sottoattivita')} ${a.sottoFatte}/${a.sotto}` : t('progetti.sottoattivita')}>
            {figlie.map((f) => (
              <View key={f.id} style={[s.figlia, { borderColor: c.bordo }]}>
                <Pressable onPress={() => void spunta(f)} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: chiusa(f.stato) }} accessibilityLabel={f.titolo}>
                  <Ionicons name={iconaStato(f.stato)} size={24} color={coloreStato(f.stato, c)} />
                </Pressable>
                <Pressable onPress={() => router.push({ pathname: '/progetti/[id]', params: { id: String(f.id) } })} style={{ flex: 1 }} accessibilityRole="button">
                  <Text style={[s.figliaTitolo, { color: chiusa(f.stato) ? c.testo3 : c.testo }]} numberOfLines={2}>
                    {f.titolo}
                  </Text>
                  {f.scadenza ? <Text style={[s.piccolo, { color: coloreScadenza(f.scadenza, f.stato, c) }]}>{giornoScadenza(f.scadenza)}</Text> : null}
                </Pressable>
                <Ionicons name="chevron-forward" size={16} color={c.testo3} />
              </View>
            ))}
            <Pulsante
              testo={t('progetti.nuovaSottoattivita')}
              variante="tenue"
              onPress={() =>
                router.push({
                  pathname: '/progetti/nuova',
                  params: { padre: String(a.id), padreNome: a.titolo, ...(a.progettoId ? { progetto: String(a.progettoId), progettoNome: a.progetto } : {}) },
                })
              }
            />
          </Sezione>

          {a.ore && righeOre ? (
            <Sezione titolo={t('progetti.ore')}>
              <Text style={[s.valore, { color: c.testo }]}>
                {a.orePreviste
                  ? t('progetti.oreFattePreviste', { fatte: oreMinuti(a.oreFatte), previste: oreMinuti(a.orePreviste) })
                  : t('progetti.oreFatte', { fatte: oreMinuti(a.oreFatte) })}
              </Text>
              {a.orePreviste ? (
                <View style={[s.barra, { backgroundColor: c.superficie2 }]}>
                  <View style={[s.barraPiena, { width: `${Math.min(100, (a.oreFatte / a.orePreviste) * 100)}%`, backgroundColor: a.oreFatte > a.orePreviste ? c.rosso : c.primario }]} />
                </View>
              ) : null}
              {a.timer ? (
                <Pulsante
                  testo={a.timer === 'stop' ? t('progetti.fermaTimer') : t('progetti.avviaTimer')}
                  variante={a.timer === 'stop' ? 'pericolo' : 'primario'}
                  occupato={occupato === 'timer'}
                  onPress={() => void timer()}
                />
              ) : null}
              <Pulsante testo={t('progetti.registraOre')} variante="tenue" onPress={() => setAperto('ore')} />
              {righeOre.slice(0, 8).map((r) => (
                <View key={r.id} style={[s.rigaOre, { borderColor: c.bordo }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.sotto, { color: c.testo }]} numberOfLines={1}>
                      {r.descrizione || r.persona}
                    </Text>
                    <Text style={[s.piccolo, { color: c.testo3 }]} numberOfLines={1}>
                      {[r.data.split('-').reverse().join('.'), r.descrizione ? r.persona : ''].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Text style={[s.oreNumero, { color: c.testo }]}>{oreMinuti(r.ore)}</Text>
                </View>
              ))}
            </Sezione>
          ) : null}

          <Sezione titolo={t('progetti.pianificate')}>
            <AttivitaRecord server={server} uid={uid} modello={MODELLO} id={a.id} versione={versione} />
          </Sezione>

          <Sezione titolo={t('progetti.conversazione')}>
            <Registro server={server} modello={MODELLO} id={a.id} versione={versione} />
          </Sezione>

          <Pulsante testo={t('progetti.apriInOdoo')} variante="tenue" icona="arrow-forward-circle" onPress={() => apriInOdooWeb(router, MODELLO, a.id)} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Fogli */}
      <SceltaElenco
        aperto={aperto === 'stato'}
        titolo={t('progetti.stato')}
        voci={statiVoci}
        scelte={statiVoci.filter((x) => x.valore === a.stato).map((x) => x.id)}
        chiudi={() => setAperto(null)}
        scegli={(ids) => {
          const stato = statiVoci.find((x) => x.id === ids[0])?.valore
          if (stato && stato !== a.stato) {
            void cambia({ stato }, { stato })
          }
        }}
      />
      <SceltaElenco
        aperto={aperto === 'etichette'}
        titolo={t('progetti.etichette')}
        voci={voci}
        scelte={a.etichette.map((e) => e.id)}
        multipla
        chiudi={() => setAperto(null)}
        scegli={(ids) => {
          const nome = (i: number) => (voci.find((v) => v.id === i) || a.etichette.find((e) => e.id === i))?.nome || ''
          void cambia({ etichette: ids }, { etichette: ids.map((i) => ({ id: i, nome: nome(i) })) })
        }}
      />
      <SceltaElenco
        aperto={aperto === 'traguardi'}
        titolo={t('progetti.traguardo')}
        voci={voci}
        scelte={a.traguardo ? [a.traguardo.id] : []}
        vuota={t('progetti.nessunTraguardo')}
        chiudi={() => setAperto(null)}
        scegli={(ids) => void cambia({ traguardoId: ids[0] || false }, { traguardo: voci.find((v) => v.id === ids[0]) || null })}
      />
      <SceltaRicerca
        aperto={aperto === 'progetto'}
        titolo={t('progetti.progetto')}
        cerca={async (q) => (await progetti(server, q)).map((p) => ({ id: p.id, nome: p.nome }))}
        scelti={a.progettoId ? [a.progettoId] : []}
        chiudi={() => setAperto(null)}
        scegli={(o) => {
          setAperto(null)
          if (o && o.id !== a.progettoId) {
            void cambia({ progettoId: o.id }, { progettoId: o.id, progetto: o.nome })
          }
        }}
      />
      <CercaPersone
        aperto={aperto === 'persone' || aperto === 'cliente'}
        server={server}
        tipo={aperto === 'cliente' ? 'invitati' : 'organizzatore'}
        titolo={aperto === 'cliente' ? t('progetti.cliente') : t('progetti.assegnatari')}
        singolo={aperto === 'cliente'}
        scelti={aperto === 'cliente' ? [] : a.persone.map((p) => ({ id: p.id, nome: p.nome, email: '', azienda: '' }))}
        chiudi={() => setAperto(null)}
        tocca={(p) => {
          if (aperto === 'cliente') {
            void cambia({ clienteId: p.id }, { clienteId: p.id, cliente: p.nome, email: p.email, telefono: '', clienteAzienda: !!p.eAzienda })
          } else {
            cambiaPersone(a.persone.some((x) => x.id === p.id) ? a.persone.filter((x) => x.id !== p.id) : [...a.persone, { id: p.id, nome: p.nome }])
          }
        }}
      />
      <SceltaGiorno
        aperto={aperto === 'scadenza'}
        titolo={t('progetti.scadenza')}
        valore={baseScadenza(a.scadenza)}
        chiudi={() => setAperto(null)}
        scegli={(d) => void cambia({ scadenza: d }, { scadenza: d.toISOString() })}
      />

      <Foglio aperto={aperto === 'testi'} titolo={t('progetti.modifica')} chiudi={() => setAperto(null)} fatto={t('comune.chiudi')}>
        <ScrollView contentContainerStyle={s.foglio} keyboardShouldPersistTaps="handled">
          <Text style={[s.etichettaCampo, { color: c.testo2 }]}>{t('progetti.titoloAttivita')}</Text>
          <TextInput value={titolo} onChangeText={setTitolo} multiline style={[s.input, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]} />
          <Text style={[s.etichettaCampo, { color: c.testo2 }]}>{t('progetti.descrizione')}</Text>
          {a.descrizioneFormattata ? (
            <Text style={[s.sotto, { color: c.testo2 }]}>{t('progetti.descrizioneFormattata')}</Text>
          ) : (
            <TextInput
              value={descrizione}
              onChangeText={setDescrizione}
              multiline
              style={[s.input, s.area, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
            />
          )}
          <Pulsante testo={t('comune.salva')} onPress={salvaTesti} />
        </ScrollView>
      </Foglio>

      <Foglio aperto={aperto === 'ore'} titolo={t('progetti.registraOre')} chiudi={() => setAperto(null)} fatto={t('comune.chiudi')}>
        <ScrollView contentContainerStyle={s.foglio} keyboardShouldPersistTaps="handled">
          <Text style={[s.etichettaCampo, { color: c.testo2 }]}>{t('progetti.quantoTempo')}</Text>
          <View style={s.tempi}>
            {TEMPI.map((n) => {
              const scelto = leggiOre(tempo) === n
              return (
                <Pressable
                  key={n}
                  onPress={() => setTempo(oreMinuti(n))}
                  style={[s.tempo, { backgroundColor: scelto ? c.primario : c.superficie, borderColor: scelto ? c.primario : c.bordo }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: scelto }}
                >
                  <Text style={[s.tempoTesto, { color: scelto ? c.primarioTesto : c.testo }]}>{oreMinuti(n)}</Text>
                </Pressable>
              )
            })}
          </View>
          <TextInput
            value={tempo}
            onChangeText={setTempo}
            placeholder="0:45"
            placeholderTextColor={c.testo3}
            keyboardType="numbers-and-punctuation"
            style={[s.input, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
          />
          <Text style={[s.etichettaCampo, { color: c.testo2 }]}>{t('progetti.cosaHaiFatto')}</Text>
          <TextInput value={cosa} onChangeText={setCosa} multiline style={[s.input, s.area, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]} />
          <Pulsante testo={t('progetti.registraOre')} occupato={occupato === 'ore'} onPress={() => void registraOre()} />
        </ScrollView>
      </Foglio>
    </SafeAreaView>
  )
}

function Sezione({ titolo, children }: { titolo?: string; children: ReactNode }) {
  const c = useColori()
  return (
    <View style={[s.sezione, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
      {titolo ? <Text style={[s.sezioneTitolo, { color: c.testo2 }]}>{titolo}</Text> : null}
      {children}
    </View>
  )
}

function Campo({ etichetta, valore, vuoto, onPress, children }: { etichetta: string; valore?: string; vuoto?: string; onPress?: () => void; children?: ReactNode }) {
  const c = useColori()
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={s.campo} accessibilityRole={onPress ? 'button' : 'text'}>
      <Text style={[s.etichettaRiga, { color: c.testo2 }]} numberOfLines={1}>
        {etichetta}
      </Text>
      <View style={s.campoValore}>
        {children ?? (
          <Text style={[s.valore, { color: valore ? c.testo : c.testo3, textAlign: 'right' }]} numberOfLines={2}>
            {valore || vuoto}
          </Text>
        )}
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={16} color={c.testo3} /> : null}
    </Pressable>
  )
}

function Azione({ icona, testo, onPress }: { icona: keyof typeof Ionicons.glyphMap; testo: string; onPress: () => void }) {
  const c = useColori()
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.azione, { backgroundColor: pressed ? c.superficie2 : c.primarioTenue }]} accessibilityRole="button">
      <Ionicons name={icona} size={20} color={c.primario} />
      <Text style={[s.azioneTesto, { color: c.primario }]} numberOfLines={1}>
        {testo}
      </Text>
    </Pressable>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  tasto: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  problema: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.m },
  padre: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  titolo: { fontSize: 22, fontWeight: '800', lineHeight: 28 },
  sottoTitolo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spazio.m },
  stato: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, flexShrink: 1 },
  statoTesto: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  stelle: { flexDirection: 'row', gap: spazio.xs },
  fasiRiga: { marginHorizontal: -spazio.l },
  fasi: { gap: spazio.s, paddingHorizontal: spazio.l },
  fase: { paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  faseTesto: { fontSize: 14, fontWeight: '600' },
  sezione: { padding: spazio.m, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, gap: spazio.s },
  sezioneTitolo: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.m },
  valore: { fontSize: 16, fontWeight: '600' },
  sotto: { fontSize: 14 },
  piccolo: { fontSize: 12 },
  azioni: { flexDirection: 'row', gap: spazio.s, marginTop: spazio.xs },
  azione: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: spazio.s, borderRadius: raggio.m },
  azioneTesto: { fontSize: 12, fontWeight: '700' },
  campo: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, minHeight: 44 },
  etichettaRiga: { fontSize: 15, width: 100 },
  campoValore: { flex: 1, alignItems: 'flex-end' },
  togli: { alignSelf: 'flex-end' },
  aMe: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spazio.s, height: 40, borderRadius: 20 },
  aMeTesto: { fontSize: 15, fontWeight: '700' },
  etichette: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 4 },
  etichetta: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, maxWidth: 160 },
  etichettaTesto: { fontSize: 12, fontWeight: '600' },
  descrizione: { fontSize: 15, lineHeight: 22 },
  link: { fontSize: 15, fontWeight: '700' },
  figlia: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingVertical: spazio.s, borderBottomWidth: StyleSheet.hairlineWidth },
  figliaTitolo: { fontSize: 15, fontWeight: '600' },
  barra: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barraPiena: { height: 6, borderRadius: 3 },
  rigaOre: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, paddingVertical: spazio.s, borderTopWidth: StyleSheet.hairlineWidth },
  oreNumero: { fontSize: 15, fontWeight: '700' },
  foglio: { padding: spazio.l, gap: spazio.s },
  etichettaCampo: { fontSize: 14, fontWeight: '600', marginTop: spazio.s },
  input: { fontSize: 16, padding: spazio.m, borderRadius: raggio.m, borderWidth: StyleSheet.hairlineWidth },
  area: { minHeight: 140, textAlignVertical: 'top' },
  tempi: { flexDirection: 'row', flexWrap: 'wrap', gap: spazio.s },
  tempo: { paddingHorizontal: 16, height: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  tempoTesto: { fontSize: 16, fontWeight: '700' },
})
