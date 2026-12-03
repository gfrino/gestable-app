/**
 * Foglio per scegliere l'Allocation (modulo FP) di una fattura fornitore:
 * le allocation raggruppate per conto, ognuna con la sua icona e il saldo in
 * una pillola colorata; quella scelta e' evidenziata. In cima «Nessuna».
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useMemo, useState } from 'react'
import { Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native'
import { t } from '../i18n'
import type { Allocazione } from '../odoo/fatturazione'
import { iconaAllocazione } from '../odoo/fp'
import { Foglio } from './Foglio'
import { IconaAllocazione, PillolaSaldo } from './formatoFp'
import { raggio, spazio, useColori } from './tema'

type Props = {
  aperto: boolean
  voci: Allocazione[]
  scelta: number | null
  valuta: string
  chiudi: () => void
  scegli: (id: number | null) => void
}

export function SceltaAllocazione({ aperto, voci, scelta, valuta, chiudi, scegli }: Props) {
  const c = useColori()
  const [testo, setTesto] = useState('')
  const q = testo.trim().toLowerCase()

  const sezioni = useMemo(() => {
    const gruppi = new Map<string, Allocazione[]>()
    for (const v of voci) {
      if (q && !v.nome.toLowerCase().includes(q) && !v.conto.toLowerCase().includes(q)) continue
      const g = gruppi.get(v.conto) || []
      g.push(v)
      gruppi.set(v.conto, g)
    }
    return [...gruppi.entries()].map(([conto, data]) => ({ conto, data }))
  }, [voci, q])

  function tocca(id: number | null) {
    scegli(id)
    chiudi()
  }

  return (
    <Foglio aperto={aperto} titolo={t('fatturazione.allocazione')} chiudi={chiudi} fatto={t('comune.chiudi')}>
      <SectionList
        sections={sezioni}
        keyExtractor={(v) => String(v.id)}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={s.contenuto}
        ListHeaderComponent={
          <View style={{ gap: spazio.m }}>
            {voci.length > 6 ? (
              <View style={[s.cerca, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
                <Ionicons name="search" size={18} color={c.testo3} />
                <TextInput
                  style={[s.campo, { color: c.testo }]}
                  value={testo}
                  onChangeText={setTesto}
                  placeholder={t('calendario.cerca')}
                  placeholderTextColor={c.testo3}
                  autoCorrect={false}
                  clearButtonMode="while-editing"
                />
              </View>
            ) : null}
            {!q ? (
              <Pressable
                onPress={() => tocca(null)}
                style={({ pressed }) => [
                  s.voce,
                  s.sola,
                  { backgroundColor: scelta === null ? c.primarioTenue : pressed ? c.superficie2 : c.superficie, borderColor: scelta === null ? c.primario : c.bordo },
                ]}
                accessibilityRole="radio"
                accessibilityState={{ checked: scelta === null }}
              >
                <IconaAllocazione nome="remove-circle-outline" privata />
                <Text style={[s.nome, { color: c.testo2, flex: 1 }]}>{t('fatturazione.senzaAllocazione')}</Text>
                {scelta === null ? <Ionicons name="checkmark-circle" size={24} color={c.primario} /> : null}
              </Pressable>
            ) : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={s.testata}>
            <Ionicons name="card-outline" size={14} color={c.testo3} />
            <Text style={[s.conto, { color: c.testo3 }]} numberOfLines={1}>
              {section.conto || '—'}
            </Text>
          </View>
        )}
        renderItem={({ item, index, section }) => {
          const sel = item.id === scelta
          const primo = index === 0
          const ultimo = index === section.data.length - 1
          return (
            <Pressable
              onPress={() => tocca(item.id)}
              style={({ pressed }) => [
                s.voce,
                { backgroundColor: sel ? c.primarioTenue : pressed ? c.superficie2 : c.superficie, borderColor: c.bordo },
                primo && s.primo,
                ultimo && s.ultimo,
                !primo && { borderTopWidth: 0 },
              ]}
              accessibilityRole="radio"
              accessibilityState={{ checked: sel }}
            >
              <IconaAllocazione nome={iconaAllocazione(item.icona)} />
              <Text style={[s.nome, { color: c.testo, flex: 1 }]} numberOfLines={2}>
                {item.nome}
              </Text>
              <PillolaSaldo saldo={item.saldo} valuta={valuta} />
              {sel ? <Ionicons name="checkmark-circle" size={24} color={c.primario} /> : null}
            </Pressable>
          )
        }}
      />
    </Foglio>
  )
}

const s = StyleSheet.create({
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2 },
  cerca: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, paddingHorizontal: spazio.m, borderRadius: raggio.m, borderWidth: StyleSheet.hairlineWidth },
  campo: { flex: 1, fontSize: 16, paddingVertical: 10 },
  testata: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spazio.l, marginBottom: spazio.s, marginLeft: spazio.xs },
  conto: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, flexShrink: 1 },
  voce: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.m, paddingVertical: spazio.s, minHeight: 60, borderWidth: StyleSheet.hairlineWidth },
  sola: { borderRadius: raggio.l },
  primo: { borderTopLeftRadius: raggio.l, borderTopRightRadius: raggio.l },
  ultimo: { borderBottomLeftRadius: raggio.l, borderBottomRightRadius: raggio.l },
  nome: { fontSize: 16, fontWeight: '600' },
})
