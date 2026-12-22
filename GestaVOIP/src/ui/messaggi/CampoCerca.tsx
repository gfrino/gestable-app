/** Il campo di ricerca della schermata Messaggi, con la x per svuotarlo. */

import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'
import { t } from '../../i18n'
import { raggio, spazio, useColori } from '../tema'

export function CampoCerca({ testo, cambia, segnaposto }: { testo: string; cambia: (testo: string) => void; segnaposto: string }) {
  const c = useColori()
  return (
    <View style={[s.cerca, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
      <Ionicons name="search" size={18} color={c.testo3} />
      <TextInput
        style={[s.campo, { color: c.testo }]}
        value={testo}
        onChangeText={cambia}
        placeholder={segnaposto}
        placeholderTextColor={c.testo3}
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel={segnaposto}
      />
      {testo ? (
        <Pressable onPress={() => cambia('')} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('lavoro.cerca.svuota')}>
          <Ionicons name="close-circle" size={19} color={c.testo3} />
        </Pressable>
      ) : null}
    </View>
  )
}

const s = StyleSheet.create({
  cerca: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spazio.s,
    marginHorizontal: spazio.l,
    marginBottom: spazio.xs,
    paddingHorizontal: spazio.m,
    borderRadius: raggio.m,
    borderWidth: StyleSheet.hairlineWidth,
  },
  campo: { flex: 1, fontSize: 16, paddingVertical: 10 },
})
