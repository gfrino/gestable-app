/** Gli allegati pronti da inviare, sopra il campo di testo: anteprima, nome, peso e «togli». */

import Ionicons from '@expo/vector-icons/Ionicons'
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { loc, t } from '../../i18n'
import { spazio, useColori } from '../tema'
import type { Scelto } from './useAllegati'

type Props = { scelti: Scelto[]; bloccata: boolean; togli: (x: Scelto) => void }

export function StrisciaAllegati({ scelti, bloccata, togli }: Props) {
  const c = useColori()
  return (
    <ScrollView
      horizontal
      style={[s.striscia, { borderTopColor: c.bordo }]}
      contentContainerStyle={s.dentro}
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
    >
      {scelti.map((x) => {
        const foto = x.genere === 'file' && x.anteprima
        return (
          <View key={x.chiave} style={s.posto}>
            {foto ? (
              <Image source={{ uri: foto }} style={[s.foto, { backgroundColor: c.superficie2 }]} accessibilityLabel={x.nome} />
            ) : (
              <View style={[s.scheda, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
                <Ionicons name={icona(x)} size={24} color={c.primario} />
                <View style={s.testi}>
                  <Text style={[s.nome, { color: c.testo }]} numberOfLines={1} ellipsizeMode="middle">
                    {x.nome || t('lavoro.chat.file')}
                  </Text>
                  <Text style={[s.sotto, { color: c.testo2 }]} numberOfLines={1}>
                    {x.genere === 'file' ? peso(x.peso) : t(x.genere === 'contatto' ? 'lavoro.allegati.contatto' : 'lavoro.allegati.posizione')}
                  </Text>
                </View>
              </View>
            )}
            {bloccata ? null : (
              <Pressable
                onPress={() => togli(x)}
                hitSlop={10}
                style={({ pressed }) => [s.togli, { backgroundColor: c.testo, borderColor: c.sfondo, opacity: pressed ? 0.7 : 1 }]}
                accessibilityRole="button"
                accessibilityLabel={t('lavoro.allegati.togli', { nome: x.nome })}
              >
                <Ionicons name="close" size={14} color={c.sfondo} />
              </Pressable>
            )}
          </View>
        )
      })}
    </ScrollView>
  )
}

function icona(x: Scelto): keyof typeof Ionicons.glyphMap {
  if (x.genere !== 'file') {
    return x.genere === 'contatto' ? 'person' : 'location'
  }
  if (x.tipo.startsWith('video/')) return 'videocam'
  if (x.tipo.startsWith('image/')) return 'image'
  return 'document-text'
}

function peso(byte: number): string {
  const mb = byte / (1024 * 1024)
  return mb >= 1 ? `${mb.toLocaleString(loc(), { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(byte / 1024))} KB`
}

const s = StyleSheet.create({
  striscia: { flexGrow: 0, borderTopWidth: StyleSheet.hairlineWidth },
  dentro: { paddingHorizontal: spazio.m, paddingTop: spazio.m, paddingBottom: spazio.xs, gap: spazio.m },
  posto: { height: 68 },
  foto: { width: 68, height: 68, borderRadius: 12 },
  scheda: { height: 68, width: 200, flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.m, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  testi: { flex: 1 },
  nome: { fontSize: 14, fontWeight: '700' },
  sotto: { fontSize: 13, marginTop: 2 },
  togli: { position: 'absolute', top: -7, right: -7, width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
})
