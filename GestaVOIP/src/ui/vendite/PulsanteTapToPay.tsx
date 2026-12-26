/**
 * Pulsante di incasso nello stile chiesto da Apple per Tap to Pay on iPhone:
 * il simbolo di sistema «wave.3.right.circle.fill» e la scritta «Tap to Pay on iPhone»
 * (su Android «Tap to Pay»), sempre visibile e mai grigio. Un'unica riga.
 */

import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { SymbolView } from 'expo-symbols'
import { Platform, Pressable, StyleSheet, Text } from 'react-native'
import { t } from '../../i18n'
import { raggio, useColori } from '../tema'

/** Il simbolo contactless di Apple su iOS, quello di Material su Android. */
export function SimboloTapToPay({ size, color }: { size: number; color: string }) {
  const android = <MaterialCommunityIcons name="contactless-payment" size={size} color={color} />
  if (Platform.OS !== 'ios') {
    return android
  }
  return <SymbolView name="wave.3.right.circle.fill" size={size} tintColor={color} fallback={android} />
}

export function etichettaTapToPay(): string {
  return Platform.OS === 'ios' && !Platform.isPad ? t('tap.suIphone') : t('incasso.tapToPay')
}

export function PulsanteTapToPay({ onPress }: { onPress: () => void }) {
  const c = useColori()
  const testo = etichettaTapToPay()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={testo}
      style={({ pressed }) => [s.base, { backgroundColor: c.testo, opacity: pressed ? 0.8 : 1 }]}
    >
      <SimboloTapToPay size={26} color={c.sfondo} />
      <Text style={[s.testo, { color: c.sfondo }]} numberOfLines={1} adjustsFontSizeToFit>
        {testo}
      </Text>
    </Pressable>
  )
}

const s = StyleSheet.create({
  base: {
    minHeight: 56,
    borderRadius: raggio.m,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
    marginTop: 8,
  },
  testo: { fontSize: 18, fontWeight: '700', flexShrink: 1 },
})
