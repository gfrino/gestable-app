/**
 * Progetti: le attivita' assegnate a me divise per scadenza (in ritardo, oggi,
 * prossimi giorni...), i progetti con i preferiti in cima, le attivita' da
 * assegnare, tutte e le chiuse. Ricerca, e il + per una nuova attivita'.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t, tn } from '../../i18n'
import { leggi, scrivi } from '../../odoo/archivio'
import { urlAvatar } from '../../odoo/lavoro'
import {
  cambiaPreferito,
  conteggi,
  elencoAttivita,
  gruppoDi,
  GRUPPI,
  LIMITE,
  progetti as caricaProgetti,
  type Attivita,
  type Conteggi,
  type Filtro,
  type Progetto,
} from '../../odoo/progetti'
import { Avatar } from '../../ui/Avatar'
import { Caricamento } from '../../ui/Caricamento'
import { Cerca, Schede, type Scheda } from '../../ui/progetti/Barre'
import { RigaAttivita } from '../../ui/progetti/RigaAttivita'
import { StatoVuoto } from '../../ui/StatoVuoto'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

type Vista = Filtro | 'progetti'
type Voce = { tipo: 'attivita'; dati: Attivita } | { tipo: 'progetto'; dati: Progetto }
type Sezione = { chiave: string; titolo: string; rossa: boolean; data: Voce[] }

function sezioniAttivita(lista: Attivita[], vista: Vista): Sezione[] {
  const voci = (l: Attivita[]): Voce[] => l.map((dati) => ({ tipo: 'attivita', dati }))
  if (vista === 'chiuse') {
    return lista.length ? [{ chiave: 'chiuse', titolo: '', rossa: false, data: voci(lista) }] : []
  }
  return GRUPPI.map((g) => ({
    chiave: g,
    titolo: t(`progetti.gruppo.${g}`),
    rossa: g === 'ritardo',
    data: voci(lista.filter((a) => gruppoDi(a.scadenza) === g)),
  })).filter((x) => x.data.length)
}

function sezioniProgetti(lista: Progetto[]): Sezione[] {
  const voci = (l: Progetto[]): Voce[] => l.map((dati) => ({ tipo: 'progetto', dati }))
  const preferiti = lista.filter((p) => p.preferito)
  const altri = lista.filter((p) => !p.preferito)
  return [
    { chiave: 'preferiti', titolo: t('progetti.preferiti'), rossa: false, data: voci(preferiti) },
    { chiave: 'altri', titolo: preferiti.length ? t('progetti.altri') : '', rossa: false, data: voci(altri) },
  ].filter((x) => x.data.length)
}

export default function SchermataProgetti() {
  const c = useColori()
  const router = useRouter()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0
  const [vista, setVista] = useState<Vista>('mie')
  const [testo, setTesto] = useState('')
  const [cercato, setCercato] = useState('')
  const [lista, setLista] = useState<Attivita[] | null>(() => leggi<Attivita[]>(server, uid, 'progetti-mie'))
  const [progetti, setProgetti] = useState<Progetto[] | null>(() => leggi<Progetto[]>(server, uid, 'progetti-progetti'))
  const [numeri, setNumeri] = useState<Conteggi | null>(() => leggi<Conteggi>(server, uid, 'progetti-conteggi'))
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)
  const richiesta = useRef(0)

  const aggiorna = useCallback(async () => {
    if (!server) {
      return
    }
    const n = ++richiesta.current
    try {
      const [r, conti] = await Promise.all([
        vista === 'progetti' ? caricaProgetti(server, testo, uid) : elencoAttivita(server, uid, vista, testo),
        testo ? null : conteggi(server, uid).catch(() => null),
      ])
      if (n !== richiesta.current) {
        return
      }
      if (vista === 'progetti') {
        setProgetti(r as Progetto[])
      } else {
        setLista(r as Attivita[])
      }
      if (!testo) {
        scrivi(server, uid, `progetti-${vista}`, r)
      }
      if (conti) {
        setNumeri(conti)
        scrivi(server, uid, 'progetti-conteggi', conti)
      }
      setErrore('')
    } catch (e) {
      if (n === richiesta.current) {
        setErrore(e instanceof Error ? e.message : String(e))
      }
    }
  }, [server, uid, vista, testo])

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

  // Cambiando scheda si mostra subito la copia salvata, poi quella di Odoo.
  function cambia(v: Vista) {
    if (v === vista) {
      return
    }
    setVista(v)
    setErrore('')
    if (v === 'progetti') {
      setProgetti(testo ? null : leggi<Progetto[]>(server, uid, 'progetti-progetti'))
    } else {
      setLista(testo ? null : leggi<Attivita[]>(server, uid, `progetti-${v}`))
    }
  }

  async function tiraGiu() {
    setRicarica(true)
    await aggiorna()
    setRicarica(false)
  }

  async function preferito(p: Progetto) {
    const segna = (si: boolean) => setProgetti((l) => l && l.map((x) => (x.id === p.id ? { ...x, preferito: si } : x)))
    segna(!p.preferito)
    try {
      await cambiaPreferito(server, p.id, !p.preferito)
    } catch (e) {
      segna(p.preferito)
      Alert.alert(t('progetti.nonSalvata'), e instanceof Error ? e.message : String(e))
    }
  }

  const schede: Scheda<Vista>[] = [
    { chiave: 'mie', nome: t('progetti.filtro.mie'), numero: numeri?.mie },
    { chiave: 'progetti', nome: t('progetti.filtro.progetti') },
    { chiave: 'libere', nome: t('progetti.filtro.libere'), numero: numeri?.libere },
    { chiave: 'aperte', nome: t('progetti.filtro.aperte'), numero: numeri?.aperte },
    { chiave: 'chiuse', nome: t('progetti.filtro.chiuse') },
  ]

  const diProgetti = vista === 'progetti'
  const pronto = diProgetti ? progetti !== null : lista !== null
  const quante = (diProgetti ? progetti : lista)?.length || 0
  const conta = diProgetti ? tn('progetti.contaProgetti', quante) : quante >= LIMITE ? t('progetti.contaTante', { n: quante }) : tn('progetti.conta', quante)

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata
        titolo={t('progetti.titolo')}
        sottotitolo={pronto ? conta : undefined}
        destra={
          <Pressable
            onPress={() => router.push('/progetti/nuova')}
            hitSlop={10}
            style={({ pressed }) => [s.tasto, { backgroundColor: pressed ? c.primarioTenue : 'transparent' }]}
            accessibilityRole="button"
            accessibilityLabel={t('progetti.nuova')}
          >
            <Ionicons name="add-circle" size={30} color={c.primario} />
          </Pressable>
        }
      />
      <Cerca valore={cercato} cambia={setCercato} esempio={diProgetti ? t('progetti.cercaProgetto') : t('progetti.cerca')} />
      <Schede schede={schede} attiva={vista} scegli={cambia} />

      {errore && !pronto ? (
        <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text>
      ) : !pronto ? (
        <Caricamento style={{ marginTop: spazio.xxl }} />
      ) : (
        <SectionList<Voce, Sezione>
          sections={diProgetti ? sezioniProgetti(progetti || []) : sezioniAttivita(lista || [], vista)}
          keyExtractor={(x) => `${x.tipo}-${x.dati.id}`}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingBottom: spazio.xxl }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={ricarica} onRefresh={tiraGiu} tintColor={c.primario} />}
          ListEmptyComponent={
            <StatoVuoto
              icona={diProgetti ? 'folder-open-outline' : 'checkbox-outline'}
              titolo={diProgetti ? t('progetti.vuotoProgetti') : t('progetti.vuoto')}
              testo={diProgetti || testo ? undefined : t('progetti.vuotoTesto')}
            />
          }
          renderSectionHeader={({ section }) =>
            section.titolo ? (
              <View style={s.sezione}>
                <Text style={[s.sezioneTitolo, { color: section.rossa ? c.rosso : c.testo }]} numberOfLines={1}>
                  {section.titolo}
                </Text>
                <Text style={[s.sezioneNumero, { color: c.testo3 }]}>{section.data.length}</Text>
              </View>
            ) : null
          }
          renderItem={({ item }) =>
            item.tipo === 'attivita' ? (
              <RigaAttivita attivita={item.dati} server={server} />
            ) : (
              <View style={[s.progetto, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
                <Pressable
                  onPress={() => void preferito(item.dati)}
                  hitSlop={8}
                  style={s.stella}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.dati.preferito ? t('progetti.togliPreferito') : t('progetti.aggiungiPreferito')}: ${item.dati.nome}`}
                >
                  <Ionicons name={item.dati.preferito ? 'star' : 'star-outline'} size={22} color={item.dati.preferito ? '#D9A400' : c.testo3} />
                </Pressable>
                <Pressable
                  onPress={() => router.push({ pathname: '/progetti/progetto/[id]', params: { id: String(item.dati.id) } })}
                  style={({ pressed }) => [s.apri, { opacity: pressed ? 0.6 : 1 }]}
                  accessibilityRole="button"
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[s.nome, { color: c.testo }]} numberOfLines={2}>
                      {item.dati.nome}
                    </Text>
                    <Text style={[s.sotto, { color: c.testo2 }]} numberOfLines={1}>
                      {[item.dati.cliente, tn('progetti.aperte', item.dati.aperte)].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  {item.dati.responsabile ? <Avatar nome={item.dati.responsabile[1]} lato={28} url={urlAvatar(server, 'res.users', item.dati.responsabile[0])} /> : null}
                  <Ionicons name="chevron-forward" size={18} color={c.testo3} />
                </Pressable>
              </View>
            )
          }
        />
      )}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  tasto: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  sezione: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, paddingHorizontal: spazio.l, paddingTop: spazio.s, paddingBottom: spazio.s },
  sezioneTitolo: { fontSize: 15, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, flexShrink: 1 },
  sezioneNumero: { fontSize: 14, fontWeight: '600' },
  progetto: { flexDirection: 'row', alignItems: 'center', marginHorizontal: spazio.l, marginBottom: spazio.s, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth },
  stella: { alignSelf: 'stretch', justifyContent: 'center', paddingLeft: spazio.m, paddingRight: spazio.s },
  apri: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingVertical: spazio.m, paddingRight: spazio.m, paddingLeft: spazio.xs },
  nome: { fontSize: 16, fontWeight: '600', lineHeight: 21 },
  sotto: { fontSize: 14, marginTop: 2 },
})
