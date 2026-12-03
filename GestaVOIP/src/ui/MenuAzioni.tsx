/**
 * Pulsante ≡ a destra nella Testata: apre un piccolo menu sotto la barra con
 * le voci della schermata (es. Fatturazione → Pagamenti). Si chiude toccando
 * fuori o scegliendo una voce.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '../i18n'
import { raggio, spazio, useColori } from './tema'

export type VoceMenu = { icona: keyof typeof Ionicons.glyphMap; testo: string; onPress: () => void }

export function MenuAzioni({ voci, etichetta }: { voci: VoceMenu[]; etichetta: string }) {
  const c = useColori()
  const insets = useSafeAreaInsets()
  const [aperto, setAperto] = useState(false)

  return (
    <>
      <Pressable
        onPress={() => setAperto(true)}
        hitSlop={10}
        style={({ pressed }) => [s.tasto, { backgroundColor: pressed ? c.primarioTenue : 'transparent' }]}
        accessibilityRole="button"
        accessibilityLabel={etichetta}
      >
        <Ionicons name="menu" size={28} color={c.primario} />
      </Pressable>
      <Modal visible={aperto} transparent animationType="fade" onRequestClose={() => setAperto(false)} supportedOrientations={['portrait', 'landscape']}>
        <Pressable style={s.velo} onPress={() => setAperto(false)} accessibilityLabel={t('comune.chiudi')}>
          <View style={[s.ombra, { top: insets.top + 52, right: insets.right + spazio.m }]}>
            <View style={[s.menu, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
            {voci.map((v, i) => (
              <Pressable
                key={v.testo}
                onPress={() => {
                  setAperto(false)
                  v.onPress()
                }}
                style={({ pressed }) => [s.voce, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.bordo }, pressed && { backgroundColor: c.superficie2 }]}
                accessibilityRole="menuitem"
              >
                <Ionicons name={v.icona} size={22} color={c.primario} />
                <Text style={[s.testo, { color: c.testo }]} numberOfLines={1}>
                  {v.testo}
                </Text>
              </Pressable>
            ))}
            </View>
          </View>
        </Pressable>
      </Modal>
    </>
  )
}

const s = StyleSheet.create({
  tasto: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  velo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.15)' },
  ombra: {
    position: 'absolute',
    minWidth: 220,
    borderRadius: raggio.l,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  menu: { borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  voce: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.l, minHeight: 52 },
  testo: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
})
