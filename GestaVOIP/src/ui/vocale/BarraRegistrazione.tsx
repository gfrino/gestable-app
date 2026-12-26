/** Al posto del campo di testo mentre si registra un vocale: scarta, tempo, livello, invia. */

import Ionicons from '@expo/vector-icons/Ionicons'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { t } from '../../i18n'
import { spazio, useColori } from '../tema'
import { minuti } from './minuti'

export type Registrazione = {
  /** avvio: si apre il microfono; ferma: pronta, da inviare o scartare; invio: sta partendo. */
  stato: 'avvio' | 'registra' | 'ferma' | 'invio'
  secondi: number
  livello: number
  /** OGG/Opus in base64, quando e' conclusa. */
  dati: string
}

type Props = { reg: Registrazione; colore: string; scarta: () => void; invia: () => void }

export function BarraRegistrazione({ reg, colore, scarta, invia }: Props) {
  const c = useColori()
  const occupata = reg.stato === 'avvio' || reg.stato === 'invio'
  return (
    <View style={[s.barra, { borderTopColor: c.bordo }]}>
      <Pressable
        onPress={scarta}
        disabled={reg.stato === 'invio'}
        hitSlop={8}
        style={({ pressed }) => [s.tasto, { opacity: pressed || reg.stato === 'invio' ? 0.5 : 1 }]}
        accessibilityRole="button"
        accessibilityLabel={t('lavoro.vocale.scarta')}
      >
        <Ionicons name="trash-outline" size={23} color={c.rosso} />
      </Pressable>
      <View style={[s.centro, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
        <View style={[s.punto, { backgroundColor: reg.stato === 'registra' ? c.rosso : c.testo3 }]} />
        <Text style={[s.tempo, { color: c.testo }]}>{minuti(reg.secondi)}</Text>
        <View style={[s.livello, { backgroundColor: c.superficie2 }]}>
          <View style={[s.pieno, { backgroundColor: colore, width: `${Math.round((reg.stato === 'registra' ? reg.livello : 0) * 100)}%` }]} />
        </View>
      </View>
      <Pressable
        onPress={invia}
        disabled={occupata}
        style={({ pressed }) => [s.tasto, { backgroundColor: colore, opacity: pressed ? 0.8 : 1 }]}
        accessibilityRole="button"
        accessibilityLabel={t('lavoro.vocale.invia')}
      >
        {occupata ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="arrow-up" size={22} color="#FFFFFF" />}
      </Pressable>
    </View>
  )
}

const s = StyleSheet.create({
  barra: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, padding: spazio.s, borderTopWidth: StyleSheet.hairlineWidth },
  tasto: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  centro: { flex: 1, height: 42, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 21, paddingHorizontal: 16 },
  punto: { width: 10, height: 10, borderRadius: 5 },
  tempo: { fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  livello: { flex: 1, height: 5, borderRadius: 3, overflow: 'hidden' },
  pieno: { height: 5, borderRadius: 3 },
})
