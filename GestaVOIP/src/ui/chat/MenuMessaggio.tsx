/** Il menu che si apre tenendo premuto un messaggio: rispondi, copia. */

import Ionicons from '@expo/vector-icons/Ionicons'
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import type { VoceMenu } from '../MenuAzioni'
import { raggio, spazio, useColori } from '../tema'

const ALTEZZA_VOCE = 52
const ALTEZZA_TESTO = 62

type Props = {
  aperto: boolean
  /** Dove si e' tenuto premuto. */
  y: number
  mio: boolean
  testo: string
  voci: VoceMenu[]
  chiudi: () => void
}

export function MenuMessaggio({ aperto, y, mio, testo, voci, chiudi }: Props) {
  const c = useColori()
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const alto = voci.length * ALTEZZA_VOCE + ALTEZZA_TESTO
  const top = Math.max(insets.top + spazio.m, Math.min(y - ALTEZZA_TESTO / 2, height - insets.bottom - spazio.l - alto))
  return (
    <Modal visible={aperto} transparent animationType="fade" onRequestClose={chiudi} supportedOrientations={['portrait', 'landscape']}>
      <View style={s.velo} accessibilityViewIsModal>
        {/* Accanto al menu, non intorno: con VoiceOver le voci restano raggiungibili. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={chiudi} accessibilityRole="button" accessibilityLabel={t('comune.chiudi')} />
        <View style={[s.menu, { top, backgroundColor: c.superficie, borderColor: c.bordo }, mio ? { right: insets.right + spazio.m } : { left: insets.left + spazio.m }]}>
          <View style={s.messaggio}>
            <Text style={[s.anteprima, { color: c.testo2 }]} numberOfLines={2}>
              {testo}
            </Text>
          </View>
          {voci.map((v) => (
            <Pressable
              key={v.testo}
              onPress={() => {
                chiudi()
                v.onPress()
              }}
              style={({ pressed }) => [s.voce, { borderTopColor: c.bordo }, pressed && { backgroundColor: c.superficie2 }]}
              accessibilityRole="menuitem"
            >
              <Text style={[s.testo, { color: c.testo }]} numberOfLines={1}>
                {v.testo}
              </Text>
              <Ionicons name={v.icona} size={21} color={c.primario} />
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  velo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  menu: { position: 'absolute', width: 260, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  messaggio: { height: ALTEZZA_TESTO, justifyContent: 'center', paddingHorizontal: spazio.l },
  anteprima: { fontSize: 14, lineHeight: 19 },
  voce: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spazio.m, height: ALTEZZA_VOCE, paddingHorizontal: spazio.l, borderTopWidth: StyleSheet.hairlineWidth },
  testo: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
})
