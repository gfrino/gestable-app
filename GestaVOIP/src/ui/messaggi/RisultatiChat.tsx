/**
 * I risultati della ricerca nelle chat: prima le chat con quel nome o numero,
 * poi i messaggi che contengono il testo, dal piu' recente. Il componente
 * nasce con una ricerca e la fa una volta sola: per un altro testo se ne monta
 * uno nuovo (key).
 */

import { useEffect, useRef, useState } from 'react'
import { SectionList, StyleSheet, Text } from 'react-native'
import { t } from '../../i18n'
import { canaliDoveCercare, cercaChat, cercaMessaggi, type FiltroChat, type MessaggioTrovato } from '../../odoo/cercaMessaggi'
import type { Conversazione } from '../../odoo/lavoro'
import { contieneParole, paroleCercate } from '../../odoo/testo'
import { Caricamento } from '../Caricamento'
import { StatoVuoto } from '../StatoVuoto'
import { spazio, useColori } from '../tema'
import { RigaChat } from './RigaChat'

type Riga = { chiave: string; chat: Conversazione; messaggio?: MessaggioTrovato }

type Props = {
  testo: string
  filtro: FiltroChat
  /** Le chat gia' in lista: quelle con quel nome si vedono subito, prima della risposta di Odoo. */
  chat: Conversazione[]
  server: string
  uid: number
}

export function RisultatiChat({ testo, filtro, chat, server, uid }: Props) {
  const c = useColori()
  const parole = paroleCercate(testo)
  const [diOdoo, setDiOdoo] = useState<Conversazione[]>([])
  const [messaggi, setMessaggi] = useState<MessaggioTrovato[]>([])
  const [seguito, setSeguito] = useState<number | null>(null)
  const [cercando, setCercando] = useState(true)
  const [errore, setErrore] = useState('')
  const canali = useRef<number[]>([])
  const vivo = useRef(true)
  // La lista delle chat cambia ogni 20 secondi: la ricerca usa quella di quando e' partita.
  const [note] = useState(chat)

  useEffect(() => {
    vivo.current = true
    void (async () => {
      try {
        const ids = await canaliDoveCercare(server, uid, filtro)
        if (!vivo.current) {
          return
        }
        canali.current = ids
        await Promise.all([
          cercaChat(server, uid, testo, ids, note).then((r) => vivo.current && setDiOdoo(r)),
          cercaMessaggi(server, uid, testo, ids, note).then((r) => {
            if (vivo.current) {
              setMessaggi(r.righe)
              setSeguito(r.seguito)
            }
          }),
        ])
      } catch (e) {
        if (vivo.current) {
          setErrore(e instanceof Error ? e.message : String(e))
        }
      } finally {
        if (vivo.current) {
          setCercando(false)
        }
      }
    })()
    return () => {
      vivo.current = false
    }
  }, [server, uid, testo, filtro, note])

  async function altri() {
    if (cercando || !seguito) {
      return
    }
    setCercando(true)
    try {
      const r = await cercaMessaggi(server, uid, testo, canali.current, note, seguito)
      if (vivo.current) {
        setMessaggi((l) => [...l, ...r.righe])
        setSeguito(r.seguito)
      }
    } catch {
      // Senza rete si riprova scorrendo di nuovo.
    } finally {
      if (vivo.current) {
        setCercando(false)
      }
    }
  }

  const subito = chat.filter((x) => contieneParole(x.nome, parole))
  const trovate = [...subito, ...diOdoo.filter((x) => !subito.some((y) => y.id === x.id))].sort(
    (a, b) => (b.ultimo?.data?.getTime() || 0) - (a.ultimo?.data?.getTime() || 0),
  )
  const sezioni: { titolo: string; data: Riga[] }[] = [
    { titolo: t('lavoro.cerca.sezioneChat'), data: trovate.map((x) => ({ chiave: `c${x.id}`, chat: x })) },
    { titolo: t('lavoro.cerca.sezioneMessaggi'), data: messaggi.map((m) => ({ chiave: `m${m.id}`, chat: m.chat, messaggio: m })) },
  ].filter((x) => x.data.length)

  return (
    <SectionList
      sections={sezioni}
      keyExtractor={(x) => x.chiave}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      stickySectionHeadersEnabled={false}
      onEndReached={() => void altri()}
      onEndReachedThreshold={0.4}
      renderSectionHeader={({ section }) => (
        <Text style={[s.sezione, { color: c.testo2 }]} accessibilityRole="header">
          {section.titolo}
        </Text>
      )}
      renderItem={({ item }) => (
        <RigaChat item={item.chat} server={server} trovato={item.messaggio ? { messaggio: item.messaggio, parole } : undefined} />
      )}
      ListEmptyComponent={
        cercando || errore ? null : (
          <StatoVuoto icona="search-outline" titolo={t('schede.nessunRisultato')} testo={t('lavoro.cerca.niente', { testo })} />
        )
      }
      ListFooterComponent={
        cercando ? (
          <Caricamento style={{ marginVertical: spazio.xl }} />
        ) : errore ? (
          <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text>
        ) : null
      }
    />
  )
}

const s = StyleSheet.create({
  sezione: { fontSize: 13, fontWeight: '700', paddingHorizontal: spazio.l, paddingTop: spazio.m, paddingBottom: spazio.xs },
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
})
