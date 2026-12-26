/**
 * Messaggi: le chat e i canali di Discuss, e le notifiche (la posta in arrivo
 * di Odoo: menzioni e messaggi sui record che segui). Una notifica si apre
 * toccandola o si segna come letta scorrendola a sinistra, senza aprirla.
 * Il campo in alto cerca nella vista aperta: chat e messaggi, o notifiche.
 */

import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { AppState, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import {
  conversazioni,
  postaInArrivo,
  quanteNotifiche,
  segnaNotificheLette,
  urlAvatar,
  type Conversazione,
  type Notifica,
} from '../../odoo/lavoro'
import { contieneParole, paroleCercate, quandoBreve, testoDaHtml } from '../../odoo/testo'
import { cercaNotifiche, type FiltroChat } from '../../odoo/cercaMessaggi'
import { Avatar } from '../../ui/Avatar'
import { apriRecord } from '../../ui/apriRecord'
import { useMenu } from '../../ui/MenuLaterale'
import { RigaScorrevole } from '../../ui/RigaScorrevole'
import { StatoVuoto } from '../../ui/StatoVuoto'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'
import { quandoArriva } from '../../notifiche/push'
import { leggi, scrivi } from '../../odoo/archivio'
import { Caricamento } from '../../ui/Caricamento'
import { VERDE_WHATSAPP } from '../../ui/BadgeWhatsapp'
import { CampoCerca } from '../../ui/messaggi/CampoCerca'
import { RigaChat } from '../../ui/messaggi/RigaChat'
import { RisultatiChat } from '../../ui/messaggi/RisultatiChat'
import { APP, menuSalvato } from '../../odoo/capacita'
import Ionicons from '@expo/vector-icons/Ionicons'

type Vista = 'chat' | 'notifiche'

export default function Messaggi() {
  const c = useColori()
  const router = useRouter()
  const { sessione } = useApp()
  const { aggiorna } = useMenu()
  const [vista, setVista] = useState<Vista>('chat')
  // «/messaggi?filtro=whatsapp» (dall'app WhatsApp della scheda GestABLE) apre solo le chat WhatsApp.
  const { filtro } = useLocalSearchParams<{ filtro?: string }>()
  const [filtroChat, setFiltroChat] = useState<FiltroChat>(filtro === 'whatsapp' ? 'whatsapp' : 'tutte')
  // La scheda resta montata: se si torna qui dall'app WhatsApp, il filtro si riaccende.
  const [filtroVisto, setFiltroVisto] = useState(filtro)
  if (filtro !== filtroVisto) {
    setFiltroVisto(filtro)
    if (filtro === 'whatsapp') {
      setVista('chat')
      setFiltroChat('whatsapp')
    }
  }
  const [copia] = useState(() =>
    leggi<{ chat: Conversazione[]; notifiche: Notifica[]; totale: number }>(sessione?.server, sessione?.utente.uid, 'messaggi'),
  )
  const [chat, setChat] = useState<Conversazione[] | null>(copia?.chat || null)
  const [notifiche, setNotifiche] = useState<Notifica[] | null>(copia?.notifiche || null)
  const [totaleNotifiche, setTotaleNotifiche] = useState(copia?.totale || 0)
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)
  // La ricerca parte quando si smette di scrivere, da due lettere in su.
  const [scritto, setScritto] = useState('')
  const [cercato, setCercato] = useState('')
  useEffect(() => {
    const x = setTimeout(() => setCercato(scritto.trim()), scritto ? 350 : 0)
    return () => clearTimeout(x)
  }, [scritto])
  const cerca = scritto.trim() && paroleCercate(cercato).join('').length >= 2 ? cercato : ''
  // Le notifiche trovate in Odoo oltre a quelle gia' in lista (che sono solo le ultime).
  const [trovate, setTrovate] = useState<{ testo: string; righe: Notifica[] } | null>(null)
  // Mentre si scorre una notifica a sinistra la lista non scorre in verticale.
  const [scorrendo, setScorrendo] = useState(false)
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0

  const carica = useCallback(async () => {
    if (!server) {
      return
    }
    try {
      const [a, b, n] = await Promise.all([conversazioni(server, uid), postaInArrivo(server), quanteNotifiche(server)])
      setChat(a)
      setNotifiche(b)
      setTotaleNotifiche(n)
      scrivi(server, uid, 'messaggi', { chat: a, notifiche: b, totale: n })
      setErrore('')
    } catch (e) {
      setErrore(e instanceof Error ? e.message : String(e))
    }
  }, [server, uid])

  // Si aggiorna quando si torna qui, ogni 20 secondi mentre e' aperta e subito quando
  // arriva un messaggio, una chat si legge al computer o si torna nell'app.
  useFocusEffect(
    useCallback(() => {
      void carica()
      const timer = setInterval(() => void carica(), 20_000)
      const arrivo = quandoArriva(() => void carica())
      const stato = AppState.addEventListener('change', (adesso) => {
        if (adesso === 'active') {
          void carica()
        }
      })
      return () => {
        clearInterval(timer)
        arrivo()
        stato.remove()
      }
    }, [carica]),
  )

  useEffect(() => {
    if (vista !== 'notifiche' || !cerca || !server) {
      return
    }
    let vivo = true
    cercaNotifiche(server, cerca)
      .then((righe) => vivo && setTrovate({ testo: cerca, righe }))
      // Senza rete restano quelle trovate nella lista del telefono.
      .catch(() => vivo && setTrovate({ testo: cerca, righe: [] }))
    return () => {
      vivo = false
    }
  }, [vista, cerca, server])

  async function tiraGiu() {
    setRicarica(true)
    await carica()
    setRicarica(false)
  }

  function letta(n: Notifica) {
    setNotifiche((l) => (l ? l.filter((x) => x.id !== n.id) : l))
    setTrovate((l) => (l ? { ...l, righe: l.righe.filter((x) => x.id !== n.id) } : l))
    setTotaleNotifiche((x) => Math.max(0, x - 1))
    segnaNotificheLette(server, [n.id])
      .then(aggiorna)
      .catch(() => undefined)
  }

  async function apriNotifica(n: Notifica) {
    letta(n)
    // La schermata nativa del documento se c'e', altrimenti Odoo Web.
    apriRecord(router, n.modello, n.recordId, { nome: n.titolo })
  }

  async function tutteLette() {
    const ids = (notifiche || []).map((n) => n.id)
    setNotifiche([])
    setTotaleNotifiche((x) => Math.max(0, x - ids.length))
    await segnaNotificheLette(server, ids).catch(() => undefined)
    aggiorna()
    // Se ce n'erano piu' di quelle in lista, arrivano le successive.
    void carica()
  }

  // Come in Odoo 20: quante chat (a due o di gruppo, non silenziate) hanno qualcosa da leggere.
  const nonLettiChat = (chat || []).filter((x) => x.nonLetti > 0 && x.conta !== false).length
  const conWhatsapp = (chat || []).some((x) => x.whatsapp)
  const nonLettiWhatsapp = (chat || []).filter((x) => x.whatsapp && x.nonLetti > 0 && x.conta !== false).length
  const nonLettiOdoo = (chat || []).filter((x) => !x.whatsapp && x.nonLetti > 0 && x.conta !== false).length
  const chatVisibili =
    chat && conWhatsapp && filtroChat !== 'tutte' ? chat.filter((x) => (filtroChat === 'whatsapp') === !!x.whatsapp) : chat
  const inLista = notifiche || []
  const diOdoo = trovate?.testo === cerca ? trovate.righe : null
  const notificheVisibili = cerca
    ? [
        ...inLista.filter((n) => contieneParole(`${n.titolo} ${n.autore} ${testoDaHtml(n.testo)}`, paroleCercate(cerca))),
        ...(diOdoo || []).filter((n) => !inLista.some((x) => x.id === n.id)),
      ].sort((a, b) => b.id - a.id)
    : notifiche
  // Il + per scrivere a qualcuno su WhatsApp: con il modulo in Odoo o se ci sono gia' chat WhatsApp.
  const puoWhatsapp = conWhatsapp || !!menuSalvato(server, uid)?.has(APP.whatsapp)

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata
        titolo={t('lavoro.messaggi.titolo')}
        destra={
          vista === 'chat' && puoWhatsapp ? (
            <Pressable
              onPress={() => router.push('/messaggi/whatsapp-nuovo')}
              hitSlop={10}
              style={({ pressed }) => [s.piu, { backgroundColor: VERDE_WHATSAPP, opacity: pressed ? 0.8 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={t('lavoro.whatsapp.nuovo')}
            >
              <Ionicons name="add" size={24} color="#FFFFFF" />
            </Pressable>
          ) : vista === 'notifiche' && notifiche?.length && !cerca ? (
            <Pressable onPress={tutteLette} hitSlop={10} style={s.azione} accessibilityRole="button">
              <Text style={[s.azioneTesto, { color: c.primario }]} numberOfLines={1}>
                {t('lavoro.messaggi.tutteLette')}
              </Text>
            </Pressable>
          ) : null
        }
      />

      <View style={[s.segmenti, { backgroundColor: c.superficie }]}>
        {(['chat', 'notifiche'] as Vista[]).map((v) => {
          const attivo = v === vista
          const n = v === 'chat' ? nonLettiChat : totaleNotifiche
          return (
            <Pressable
              key={v}
              onPress={() => setVista(v)}
              style={[s.segmento, attivo && { backgroundColor: c.primarioTenue }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: attivo }}
            >
              <Text style={[s.segmentoTesto, { color: attivo ? c.primario : c.testo2 }]} numberOfLines={1}>
                {v === 'chat' ? t('lavoro.messaggi.chat') : t('lavoro.messaggi.notifiche')}
                {n ? ` · ${n}` : ''}
              </Text>
            </Pressable>
          )
        })}
      </View>

      <CampoCerca
        testo={scritto}
        cambia={setScritto}
        segnaposto={vista === 'chat' ? t('lavoro.cerca.chat') : t('lavoro.cerca.notifiche')}
      />

      {vista === 'chat' && conWhatsapp ? (
        <View style={s.filtri} accessibilityRole="tablist">
          {(['tutte', 'odoo', 'whatsapp'] as FiltroChat[]).map((f) => {
            const attivo = filtroChat === f
            const wa = f === 'whatsapp'
            const n = f === 'whatsapp' ? nonLettiWhatsapp : f === 'odoo' ? nonLettiOdoo : 0
            return (
              <Pressable
                key={f}
                onPress={() => setFiltroChat(f)}
                style={({ pressed }) => [
                  s.filtro,
                  { backgroundColor: attivo ? (wa ? VERDE_WHATSAPP : c.primario) : c.superficie, opacity: pressed ? 0.8 : 1 },
                ]}
                accessibilityRole="tab"
                accessibilityState={{ selected: attivo }}
              >
                {wa ? <Ionicons name="logo-whatsapp" size={15} color={attivo ? '#FFFFFF' : VERDE_WHATSAPP} /> : null}
                {f === 'odoo' ? <Ionicons name="chatbubbles" size={14} color={attivo ? '#FFFFFF' : c.primario} /> : null}
                <Text style={[s.filtroTesto, { color: attivo ? '#FFFFFF' : c.testo2 }]} numberOfLines={1}>
                  {wa ? t('lavoro.whatsapp.app') : f === 'odoo' ? t('lavoro.messaggi.odoo') : t('lavoro.messaggi.tutte')}
                  {n ? ` · ${n}` : ''}
                </Text>
              </Pressable>
            )
          })}
        </View>
      ) : null}

      {errore && !chat ? (
        <Text style={[s.vuoto, { color: c.rosso }]}>{errore}</Text>
      ) : !chat || !notifiche ? (
        <Caricamento style={{ marginTop: spazio.xxl }} />
      ) : vista === 'chat' && cerca ? (
        <RisultatiChat
          // Un'altra ricerca riparte da zero.
          key={`${cerca}|${conWhatsapp ? filtroChat : 'tutte'}`}
          testo={cerca}
          filtro={conWhatsapp ? filtroChat : 'tutte'}
          chat={chatVisibili || []}
          server={server}
          uid={uid}
        />
      ) : vista === 'chat' ? (
        <FlatList
          data={chatVisibili}
          keyExtractor={(x) => String(x.id)}
          refreshControl={<RefreshControl refreshing={ricarica} onRefresh={tiraGiu} tintColor={c.primario} />}
          ListEmptyComponent={
            <StatoVuoto icona="chatbubbles-outline" titolo={t('lavoro.messaggi.nessunaChat')} testo={t('lavoro.messaggi.nessunaChatTesto')} />
          }
          renderItem={({ item }) => <RigaChat item={item} server={server} />}
        />
      ) : (
        <FlatList
          data={notificheVisibili}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          keyExtractor={(x) => String(x.id)}
          scrollEnabled={!scorrendo}
          refreshControl={<RefreshControl refreshing={ricarica} onRefresh={tiraGiu} tintColor={c.primario} />}
          ListEmptyComponent={
            cerca && !diOdoo ? (
              <Caricamento style={{ marginTop: spazio.xxl }} />
            ) : cerca ? (
              <StatoVuoto icona="search-outline" titolo={t('schede.nessunRisultato')} testo={t('lavoro.cerca.nienteNotifiche', { testo: cerca })} />
            ) : (
              <StatoVuoto icona="mail-open-outline" titolo={t('lavoro.messaggi.tuttoLetto')} testo={t('lavoro.messaggi.nessunaNotifica')} />
            )
          }
          renderItem={({ item }) => (
            <RigaScorrevole
              testo={t('lavoro.messaggi.segnaLetta')}
              icona="checkmark-done"
              colore={c.verde}
              scorri={() => letta(item)}
              trascina={setScorrendo}
            >
              <Pressable
                onPress={() => apriNotifica(item)}
                style={({ pressed }) => [s.riga, { backgroundColor: pressed ? c.superficie : c.sfondo }]}
              >
                <Avatar url={item.autoreId ? urlAvatar(server, 'res.partner', item.autoreId) : undefined} nome={item.autore} lato={44} />
                <View style={s.rigaCorpo}>
                  <View style={s.rigaSopra}>
                    <Text style={[s.rigaTitolo, { color: c.testo }]} numberOfLines={1}>
                      {item.titolo || item.autore}
                    </Text>
                    <Text style={[s.ora, { color: c.testo3 }]}>{quandoBreve(item.data)}</Text>
                  </View>
                  <Text style={[s.anteprima, { color: c.testo2 }]} numberOfLines={3}>
                    {item.autore ? `${item.autore}: ` : ''}
                    {testoDaHtml(item.testo).replace(/\s+/g, ' ')}
                  </Text>
                </View>
  </Pressable>
            </RigaScorrevole>
          )}
        />
      )}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  azione: { paddingHorizontal: spazio.s },
  azioneTesto: { fontSize: 15, fontWeight: '600' },
  segmenti: { flexDirection: 'row', margin: spazio.l, marginBottom: spazio.s, padding: 4, borderRadius: raggio.m },
  segmento: { flex: 1, paddingVertical: 9, borderRadius: raggio.s, alignItems: 'center' },
  segmentoTesto: { fontSize: 15, fontWeight: '700' },
  riga: { flexDirection: 'row', gap: spazio.m, paddingHorizontal: spazio.l, paddingVertical: spazio.m, alignItems: 'center' },
  rigaCorpo: { flex: 1, gap: 3 },
  rigaSopra: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  rigaTitolo: { flex: 1, fontSize: 16 },
  ora: { fontSize: 12, fontVariant: ['tabular-nums'] },
  piu: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  anteprima: { flex: 1, fontSize: 14, lineHeight: 19 },
  filtri: { flexDirection: 'row', gap: spazio.s, paddingHorizontal: spazio.l, paddingTop: spazio.s, paddingBottom: spazio.s },
  filtro: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, height: 32, borderRadius: 16 },
  filtroTesto: { fontSize: 14, fontWeight: '700' },
  vuoto: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
})
