/**
 * Un messaggio che si trascina verso destra per rispondere, come in WhatsApp:
 * torna al suo posto appena si lascia. Solo JavaScript, come RigaScorrevole.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Animated, PanResponder, StyleSheet, View } from 'react-native'
import { t } from '../../i18n'
import { useColori } from '../tema'

/** Da qui in poi, lasciando, si risponde. */
const SOGLIA = 56
const MASSIMO = 84

export function ScorriPerRispondere({ children, attivo, rispondi }: { children: ReactNode; attivo: boolean; rispondi: () => void }) {
  const c = useColori()
  const [x] = useState(() => new Animated.Value(0))
  const ultimo = useRef({ attivo, rispondi })
  const scattato = useRef(false)
  useEffect(() => {
    ultimo.current = { attivo, rispondi }
  })

  // Il ref si legge solo negli eventi del dito, mai durante il disegno.
  // eslint-disable-next-line react-hooks/refs
  const [gesto] = useState(() => {
    const torna = () => Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start()
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => ultimo.current.attivo && g.dx > 12 && g.dx > Math.abs(g.dy) * 1.8,
      onPanResponderGrant: () => {
        scattato.current = false
      },
      onPanResponderMove: (_, g) => {
        x.setValue(Math.max(0, Math.min(MASSIMO, g.dx)))
        const oltre = g.dx >= SOGLIA
        if (oltre && !scattato.current) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
        }
        scattato.current = oltre
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        torna()
        if (g.dx >= SOGLIA) {
          ultimo.current.rispondi()
        }
      },
      onPanResponderTerminate: torna,
    })
  })

  const visibile = x.interpolate({ inputRange: [10, SOGLIA], outputRange: [0, 1], extrapolate: 'clamp' })
  return (
    <View
      accessibilityActions={attivo ? [{ name: 'rispondi', label: t('lavoro.chat.rispondi') }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'rispondi' && rispondi()}
    >
      <Animated.View pointerEvents="none" style={[s.freccia, { opacity: visibile, transform: [{ scale: visibile }] }]}>
        <View style={[s.cerchio, { backgroundColor: c.superficie }]}>
          <Ionicons name="arrow-undo" size={18} color={c.primario} />
        </View>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...gesto.panHandlers}>
        {children}
      </Animated.View>
    </View>
  )
}

const s = StyleSheet.create({
  freccia: { position: 'absolute', left: 4, top: 0, bottom: 0, justifyContent: 'center' },
  cerchio: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
})
