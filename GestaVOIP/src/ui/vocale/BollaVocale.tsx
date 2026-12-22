/** Un vocale nella chat: play/pausa, avanzamento (si tocca per spostarsi), durata, velocita'. */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { t } from '../../i18n'
import { useColori } from '../tema'
import { minuti } from './minuti'

export type Ascolto = { id: number; carica: boolean; suona: boolean; ora: number; durata: number }

type Props = {
  /** Il vocale aperto, se e' questo. */
  ascolto: Ascolto | null
  velocita: number
  mio: boolean
  tocca: () => void
  vai: (secondi: number) => void
  cambiaVelocita: () => void
}

export function BollaVocale({ ascolto, velocita, mio, tocca, vai, cambiaVelocita }: Props) {
  const c = useColori()
  const [larga, setLarga] = useState(0)
  const colore = mio ? c.primarioTesto : c.primario
  const testo = mio ? c.primarioTesto : c.testo2
  const durata = ascolto?.durata || 0
  const parte = durata ? Math.min(1, (ascolto?.ora || 0) / durata) : 0
  return (
    <View style={[s.riga, { backgroundColor: mio ? 'rgba(255,255,255,0.18)' : c.superficie2 }]}>
      <Pressable
        onPress={tocca}
        hitSlop={8}
        style={s.tasto}
        accessibilityRole="button"
        accessibilityLabel={ascolto?.suona ? t('lavoro.vocale.pausa') : t('lavoro.vocale.ascolta')}
      >
        {ascolto?.carica ? <ActivityIndicator size="small" color={colore} /> : <Ionicons name={ascolto?.suona ? 'pause' : 'play'} size={26} color={colore} />}
      </Pressable>
      <View style={s.centro}>
        <Pressable
          disabled={!durata}
          hitSlop={{ top: 12, bottom: 6 }}
          onLayout={(e) => setLarga(e.nativeEvent.layout.width)}
          onPress={(e) => larga && vai((e.nativeEvent.locationX / larga) * durata)}
          style={s.zona}
          accessible={false}
        >
          <View pointerEvents="none" style={[s.binario, { backgroundColor: colore, opacity: 0.3 }]} />
          <View pointerEvents="none" style={[s.fatto, { backgroundColor: colore, width: `${parte * 100}%` }]} />
        </Pressable>
        <Text style={[s.tempo, { color: testo }]} numberOfLines={1}>
          {durata ? `${minuti(ascolto?.ora || 0)} / ${minuti(durata)}` : t('lavoro.vocale.titolo')}
        </Text>
      </View>
      {durata ? (
        <Pressable onPress={cambiaVelocita} hitSlop={8} style={[s.velocita, { borderColor: colore }]} accessibilityRole="button" accessibilityLabel={t('lavoro.vocale.velocita')}>
          <Text style={[s.velocitaTesto, { color: colore }]}>{`${velocita}×`}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const s = StyleSheet.create({
  riga: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 14, width: 240 },
  tasto: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  centro: { flex: 1, gap: 4 },
  zona: { height: 14, justifyContent: 'center' },
  binario: { height: 4, borderRadius: 2 },
  fatto: { position: 'absolute', left: 0, height: 4, borderRadius: 2 },
  tempo: { fontSize: 12, fontVariant: ['tabular-nums'] },
  velocita: { minWidth: 38, alignItems: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 5, paddingVertical: 3 },
  velocitaTesto: { fontSize: 12, fontWeight: '700' },
})
