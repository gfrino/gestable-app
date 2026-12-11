import { Image, StyleSheet, Text, View } from 'react-native'
import { t } from '../i18n'

const LARGHEZZA = 480
const ALTEZZA = 139

/** «Powered by VoipTel»: dove si chiama (Tastierino, chiamata, Info). La linea delle chiamate e' VoipTel. */
export function MarchioVoipTel({ colore, altezza = 24 }: { colore: string; altezza?: number }) {
  return (
    <View style={s.riga} accessible accessibilityLabel={`${t('telefono.poweredBy')} VoipTel`}>
      <Text style={[s.testo, { color: colore }]} numberOfLines={1}>
        {t('telefono.poweredBy')}
      </Text>
      <Image
        source={require('../../assets/voiptel.png')}
        // Larghezza ricavata dall'altezza e mai ridotta dalla riga: il logo resta nelle sue proporzioni.
        style={{ height: altezza, width: (altezza * LARGHEZZA) / ALTEZZA, aspectRatio: LARGHEZZA / ALTEZZA, flexShrink: 0 }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
    </View>
  )
}

const s = StyleSheet.create({
  riga: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  testo: { fontSize: 12, fontWeight: '500', flexShrink: 1 },
})
