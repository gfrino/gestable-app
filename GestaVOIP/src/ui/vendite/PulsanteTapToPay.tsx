/**
 * Pulsante «Tap to Pay» del preventivo: colori e logo di Stripe, simbolo contactless.
 * Un'unica riga, come tutti i pulsanti dell'app.
 */

import FontAwesome6 from '@expo/vector-icons/FontAwesome6'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { t } from '../../i18n'
import { raggio } from '../tema'

const VIOLA_STRIPE = '#635BFF'

export function PulsanteTapToPay({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('incasso.tapToPay')}
      style={({ pressed }) => [s.base, { opacity: pressed ? 0.8 : 1 }]}
    >
      <MaterialCommunityIcons name="contactless-payment" size={26} color="#FFFFFF" />
      <Text style={s.testo} numberOfLines={1}>
        {t('incasso.tapToPay')}
      </Text>
      <View style={s.separatore} />
      <FontAwesome6 name="stripe" size={30} color="#FFFFFF" brand />
    </Pressable>
  )
}

const s = StyleSheet.create({
  base: {
    minHeight: 56,
    borderRadius: raggio.m,
    backgroundColor: VIOLA_STRIPE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
    marginTop: 8,
    shadowColor: VIOLA_STRIPE,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  testo: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', flexShrink: 1 },
  separatore: { width: StyleSheet.hairlineWidth, height: 22, backgroundColor: 'rgba(255,255,255,0.5)' },
})
