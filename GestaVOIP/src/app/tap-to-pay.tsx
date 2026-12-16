/**
 * Impostazioni → Tap to Pay on iPhone: attivazione (termini di Apple, solo per un
 * amministratore), stato della configurazione e guida d'uso (quella di Apple dove c'e',
 * altrimenti le schede dell'app). La stessa pagina si apre dalla presentazione e dalla
 * notifica mandate una volta.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import * as SecureStore from 'expo-secure-store'
import { useState } from 'react'
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { guidaTapToPayDisponibile, mostraGuidaTapToPay } from '../../modules/gestable-nativo'
import { t } from '../i18n'
import { Pulsante } from '../ui/Pulsante'
import { Testata } from '../ui/Testata'
import { raggio, spazio, useColori } from '../ui/tema'
import { BarraConfigurazione } from '../ui/vendite/Incasso'
import { etichettaTapToPay, SimboloTapToPay } from '../ui/vendite/PulsanteTapToPay'
import { collegaLettore, tapDisponibile, useTapToPay } from '../ui/vendite/TapToPay'
import { useApp } from '../voip/Contesto'

const CHIAVE_GUIDA = 'gestable.taptopay.guida'

const SCHEDE = [
  { icona: 'card-outline', titolo: 'tap.guidaCarteTitolo', testo: 'tap.guidaCarteTesto' },
  { icona: 'phone-portrait-outline', titolo: 'tap.guidaWalletTitolo', testo: 'tap.guidaWalletTesto' },
  { icona: 'keypad-outline', titolo: 'tap.guidaPinTitolo', testo: 'tap.guidaPinTesto' },
  { icona: 'link-outline', titolo: 'tap.guidaLinkTitolo', testo: 'tap.guidaLinkTesto' },
] as const

export default function TapToPayImpostazioni() {
  const c = useColori()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const tap = useTapToPay()
  const [occupato, setOccupato] = useState(false)
  const info = tap.info
  const disponibile = tapDisponibile(info)
  const pronto = tap.fase === 'pronto' && tap.collegato !== null
  const titolo = etichettaTapToPay()

  async function attiva() {
    setOccupato(true)
    try {
      await collegaLettore({ server })
      // Dopo i termini di Apple, una volta: la guida d'uso.
      if (!(await SecureStore.getItemAsync(CHIAVE_GUIDA))) {
        await SecureStore.setItemAsync(CHIAVE_GUIDA, '1')
        await mostraGuidaTapToPay()
      }
    } catch {
      // l'errore lo mostra lo stato qui sotto
    } finally {
      setOccupato(false)
    }
  }

  let stato: { icona: 'checkmark-circle' | 'alert-circle' | 'time-outline' | 'information-circle'; colore: string; testo: string }
  if (!info?.enabled) {
    stato = { icona: 'information-circle', colore: c.ambra, testo: t('tap.spentoInOdoo') }
  } else if (!disponibile) {
    stato = { icona: 'information-circle', colore: c.ambra, testo: Platform.OS === 'ios' && Platform.isPad ? t('incasso.notaIpad') : t('incasso.tapInArrivo') }
  } else if (pronto) {
    stato = { icona: 'checkmark-circle', colore: c.verde, testo: tap.collegato?.simulato ? t('tap.prontoProva') : t('tap.pronto') }
  } else if (tap.fase === 'preparo' || tap.fase === 'aggiorno' || occupato) {
    stato = { icona: 'time-outline', colore: c.primario, testo: t('tap.inPreparazione') }
  } else if (tap.fase === 'errore') {
    stato = { icona: 'alert-circle', colore: c.rosso, testo: tap.errore }
  } else {
    stato = { icona: 'information-circle', colore: c.testo2, testo: info.can_accept_terms ? t('tap.daAttivare') : t('tap.chiediAdmin') }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.sfondo }} edges={['top']}>
      <Testata titolo={titolo} />
      <ScrollView contentContainerStyle={s.contenuto}>
        <View style={s.eroe}>
          <View style={[s.cerchio, { backgroundColor: c.superficie }]}>
            <SimboloTapToPay size={56} color={c.testo} />
          </View>
          <Text style={[s.titolo, { color: c.testo }]}>{titolo}</Text>
          <Text style={[s.testo, { color: c.testo2 }]}>{t('tap.presentaTesto')}</Text>
        </View>

        <View style={[s.scheda, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
          <View style={s.riga}>
            {tap.fase === 'preparo' || occupato ? (
              <ActivityIndicator color={c.primario} />
            ) : (
              <Ionicons name={stato.icona} size={24} color={stato.colore} />
            )}
            <Text style={[s.statoTesto, { color: c.testo }]}>{stato.testo}</Text>
          </View>
          {tap.fase === 'aggiorno' ? <BarraConfigurazione progresso={tap.progresso} /> : null}
        </View>

        {info?.enabled && disponibile && !pronto ? (
          info.can_accept_terms ? (
            <Pulsante testo={t('tap.attiva')} onPress={() => void attiva()} occupato={occupato} />
          ) : (
            <>
              <Text style={[s.nota, { color: c.testo3 }]}>{t('tap.soloAdmin')}</Text>
              <Pulsante testo={t('incasso.riprova')} variante="tenue" onPress={() => void attiva()} occupato={occupato} />
            </>
          )
        ) : null}

        <Text style={[s.sezione, { color: c.testo2 }]}>{t('tap.comeSiUsa')}</Text>
        {guidaTapToPayDisponibile() ? (
          <Pulsante testo={t('tap.guidaApple')} icona="play-circle-outline" variante="tenue" onPress={() => void mostraGuidaTapToPay()} />
        ) : null}
        {SCHEDE.map((g) => (
          <View key={g.titolo} style={[s.scheda, s.riga, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
            <Ionicons name={g.icona} size={24} color={c.primario} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[s.guidaTitolo, { color: c.testo }]}>{t(g.titolo)}</Text>
              <Text style={[s.guidaTesto, { color: c.testo2 }]}>{t(g.testo)}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  contenuto: { padding: spazio.l, gap: spazio.m, paddingBottom: spazio.xxl },
  eroe: { alignItems: 'center', gap: spazio.s, paddingVertical: spazio.m },
  cerchio: { width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center' },
  titolo: { fontSize: 24, fontWeight: '700', textAlign: 'center' },
  testo: { fontSize: 16, textAlign: 'center', lineHeight: 22 },
  scheda: { borderWidth: StyleSheet.hairlineWidth, borderRadius: raggio.l, padding: spazio.l, gap: spazio.s },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.m },
  statoTesto: { fontSize: 16, flex: 1, lineHeight: 22 },
  nota: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  sezione: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: spazio.m },
  guidaTitolo: { fontSize: 16, fontWeight: '600' },
  guidaTesto: { fontSize: 14, lineHeight: 20 },
})
