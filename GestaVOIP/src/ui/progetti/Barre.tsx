/** Ricerca e schede (con il numero) in alto negli elenchi di Progetti. */

import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { raggio, spazio, useColori } from '../tema'

export function Cerca({ valore, cambia, esempio }: { valore: string; cambia: (x: string) => void; esempio: string }) {
  const c = useColori()
  return (
    <View style={[s.cerca, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
      <Ionicons name="search" size={18} color={c.testo3} />
      <TextInput
        value={valore}
        onChangeText={cambia}
        placeholder={esempio}
        placeholderTextColor={c.testo3}
        style={[s.campo, { color: c.testo }]}
        returnKeyType="search"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
    </View>
  )
}

export type Scheda<T extends string> = { chiave: T; nome: string; numero?: number }

export function Schede<T extends string>({ schede, attiva, scegli }: { schede: Scheda<T>[]; attiva: T; scegli: (x: T) => void }) {
  const c = useColori()
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.schede} keyboardShouldPersistTaps="handled">
        {schede.map(({ chiave, nome, numero }) => {
          const si = chiave === attiva
          return (
            <Pressable
              key={chiave}
              onPress={() => scegli(chiave)}
              style={[s.scheda, { backgroundColor: si ? c.primario : c.superficie, borderColor: si ? c.primario : c.bordo }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: si }}
              accessibilityLabel={numero !== undefined ? `${nome}, ${numero}` : nome}
            >
              <Text style={[s.schedaTesto, { color: si ? c.primarioTesto : c.testo }]} numberOfLines={1}>
                {nome}
              </Text>
              {numero !== undefined ? (
                <View style={[s.conta, { backgroundColor: si ? 'rgba(255,255,255,0.25)' : c.superficie2 }]}>
                  <Text style={[s.contaTesto, { color: si ? c.primarioTesto : c.testo2 }]}>{numero}</Text>
                </View>
              ) : null}
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  cerca: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, marginHorizontal: spazio.l, marginTop: spazio.xs, paddingHorizontal: spazio.m, borderRadius: raggio.m, borderWidth: StyleSheet.hairlineWidth },
  campo: { flex: 1, fontSize: 16, paddingVertical: 10 },
  schede: { gap: spazio.s, paddingHorizontal: spazio.l, paddingVertical: spazio.m },
  scheda: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth },
  schedaTesto: { fontSize: 15, fontWeight: '600' },
  conta: { minWidth: 22, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  contaTesto: { fontSize: 12, fontWeight: '700' },
})
