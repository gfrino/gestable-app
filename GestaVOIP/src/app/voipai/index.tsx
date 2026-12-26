/**
 * VOIP AI: le chiamate di oggi (ricevute, effettuate, perse, dall'assistente)
 * e le sezioni del modulo: numeri di telefono, registro, orari e chiusure.
 * Le impostazioni avanzate (Twilio, OpenAI, trunk) si aprono in Odoo Web,
 * solo per l'amministratore.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter, type Href } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import { leggi, scrivi } from '../../odoo/archivio'
import { chiamateOggi, puoModificareOrari, type Oggi } from '../../odoo/voipai'
import { inviaOdoo, rottaOdoo } from '../../ui/comandiOdoo'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

const IMPOSTAZIONI = '/web#action=ai_telemarketing_twilio.ai_telemarketing_settings_action'

export default function SchermataVoipAi() {
  const c = useColori()
  const router = useRouter()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0
  const [oggi, setOggi] = useState<Oggi | null>(() => leggi<Oggi>(server, uid, 'voipai-oggi'))
  const [admin, setAdmin] = useState(false)
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)

  const aggiorna = useCallback(async () => {
    if (!server) {
      return
    }
    try {
      const [o, a] = await Promise.all([chiamateOggi(server), puoModificareOrari(server)])
      setOggi(o)
      setAdmin(a)
      scrivi(server, uid, 'voipai-oggi', o)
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

  function apriImpostazioni() {
    inviaOdoo({ tipo: 'apri', percorso: IMPOSTAZIONI })
    if (router.canDismiss()) {
      router.dismissTo(rottaOdoo())
    } else {
      router.navigate(rottaOdoo())
    }
  }

  const numeri: { chiave: keyof Oggi; testo: string; colore: string; filtro: string }[] = [
    { chiave: 'ricevute', testo: t('voipai.ricevute'), colore: c.primario, filtro: 'ricevute' },
    { chiave: 'effettuate', testo: t('voipai.effettuate'), colore: c.verde, filtro: 'effettuate' },
    { chiave: 'perse', testo: t('voipai.perse'), colore: c.rosso, filtro: 'perse' },
    { chiave: 'ai', testo: t('voipai.dallAi'), colore: c.testo, filtro: 'tutte' },
  ]

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={t('voipai.titolo')} sottotitolo={t('voipai.sottotitolo')} />
      <ScrollView
        contentContainerStyle={s.contenuto}
        refreshControl={<RefreshControl refreshing={ricarica} onRefresh={tiraGiu} tintColor={c.primario} />}
      >
        <Text style={[s.titolo, { color: c.testo2 }]}>{t('voipai.oggi')}</Text>
        <View style={s.griglia}>
          {numeri.map((n) => (
            <Pressable
              key={n.chiave}
              onPress={() => router.push({ pathname: '/voipai/registro', params: { filtro: n.filtro } })}
              style={({ pressed }) => [s.casella, { backgroundColor: pressed ? c.superficie2 : c.superficie, borderColor: c.bordo }]}
              accessibilityRole="button"
              accessibilityLabel={`${n.testo}: ${oggi ? oggi[n.chiave] : ''}`}
            >
              <Text style={[s.numero, { color: n.colore }]}>{oggi ? oggi[n.chiave] : '–'}</Text>
              <Text style={[s.casellaTesto, { color: c.testo2 }]} numberOfLines={1}>
                {n.testo}
              </Text>
            </Pressable>
          ))}
        </View>
        {errore && !oggi ? <Text style={[s.errore, { color: c.rosso }]}>{t('voipai.errore')}</Text> : null}

        <View style={[s.gruppo, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
          <Voce icona="call" titolo={t('voipai.numeri')} testo={t('voipai.numeriTesto')} percorso="/voipai/numeri" />
          <Voce icona="list" titolo={t('voipai.registro')} testo={t('voipai.registroTesto')} percorso="/voipai/registro" />
          <Voce icona="time" titolo={t('voipai.orari')} testo={t('voipai.orariTesto')} percorso="/voipai/orari" ultima={!admin} />
          {admin ? <Voce icona="settings" titolo={t('voipai.impostazioni')} testo={t('voipai.impostazioniTesto')} onPress={apriImpostazioni} ultima /> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

function Voce({
  icona,
  titolo,
  testo,
  percorso,
  onPress,
  ultima,
}: {
  icona: keyof typeof Ionicons.glyphMap
  titolo: string
  testo: string
  percorso?: Href
  onPress?: () => void
  ultima?: boolean
}) {
  const c = useColori()
  const router = useRouter()
  return (
    <Pressable
      onPress={onPress ?? (() => percorso && router.push(percorso))}
      style={({ pressed }) => [s.voce, !ultima && { borderBottomColor: c.bordo, borderBottomWidth: StyleSheet.hairlineWidth }, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
    >
      <View style={[s.icona, { backgroundColor: c.primarioTenue }]}>
        <Ionicons name={icona} size={20} color={c.primario} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.voceTitolo, { color: c.testo }]} numberOfLines={1}>
          {titolo}
        </Text>
        <Text style={[s.voceTesto, { color: c.testo2 }]} numberOfLines={2}>
          {testo}
        </Text>
      </View>
      <Ionicons name={onPress ? 'open-outline' : 'chevron-forward'} size={18} color={c.testo3} />
    </Pressable>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.m },
  titolo: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginLeft: spazio.s },
  griglia: { flexDirection: 'row', flexWrap: 'wrap', gap: spazio.s },
  casella: { flexGrow: 1, flexBasis: '45%', padding: spazio.m, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, gap: 2 },
  numero: { fontSize: 28, fontWeight: '800' },
  casellaTesto: { fontSize: 14, fontWeight: '600' },
  errore: { fontSize: 14, textAlign: 'center' },
  gruppo: { borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spazio.m, marginTop: spazio.s },
  voce: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingVertical: spazio.m },
  icona: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  voceTitolo: { fontSize: 16, fontWeight: '600' },
  voceTesto: { fontSize: 13, marginTop: 1 },
})
