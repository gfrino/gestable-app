import { Image, StyleSheet, Text, View } from 'react-native'
import { t } from '../i18n'
import { useTelefono } from '../voip/Contesto'

const LARGHEZZA_VOIPTEL = 480
const ALTEZZA_VOIPTEL = 139
// Rosso del marchio Twilio.
const ROSSO_TWILIO = '#F22F46'
// Logo ufficiale Sunrise (sunrise.ch), 600x120.
const RAPPORTO_SUNRISE = 5

/**
 * «Powered by» con il marchio di chi fornisce la linea dell'utente (VoipTel, Sunrise o Twilio, lo dice
 * Odoo: vedi api.contoSip). Dove si chiama: Tastierino, chiamata, Info.
 */
export function MarchioOperatore({ colore, altezza = 24 }: { colore: string; altezza?: number }) {
  const { operatore } = useTelefono()
  const twilio = operatore === 'twilio'
  const sunrise = operatore === 'sunrise'
  const nome = twilio ? 'Twilio' : sunrise ? 'Sunrise' : 'VoipTel'
  return (
    <View style={s.riga} accessible accessibilityLabel={`${t('telefono.poweredBy')} ${nome}`}>
      <Text style={[s.testo, { color: colore }]} numberOfLines={1}>
        {t('telefono.poweredBy')}
      </Text>
      {sunrise ? (
        <Image
          source={require('../../assets/sunrise.png')}
          style={{
            height: Math.round(altezza * 0.8),
            width: Math.round(altezza * 0.8) * RAPPORTO_SUNRISE,
            aspectRatio: RAPPORTO_SUNRISE,
            flexShrink: 0,
          }}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      ) : twilio ? (
        <View style={[s.riga, { gap: Math.round(altezza / 5) }]}>
          <Image
            source={require('../../assets/twilio.png')}
            style={{ width: altezza, height: altezza, borderRadius: altezza / 5, flexShrink: 0 }}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
          <Text style={[s.nome, { fontSize: Math.round(altezza * 0.8) }]} numberOfLines={1}>
            twilio
          </Text>
        </View>
      ) : (
        <Image
          source={require('../../assets/voiptel.png')}
          // Larghezza ricavata dall'altezza e mai ridotta dalla riga: il logo resta nelle sue proporzioni.
          style={{
            height: altezza,
            width: (altezza * LARGHEZZA_VOIPTEL) / ALTEZZA_VOIPTEL,
            aspectRatio: LARGHEZZA_VOIPTEL / ALTEZZA_VOIPTEL,
            flexShrink: 0,
          }}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      )}
    </View>
  )
}

const s = StyleSheet.create({
  riga: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  testo: { fontSize: 12, fontWeight: '500', flexShrink: 1 },
  nome: { color: ROSSO_TWILIO, fontWeight: '700', letterSpacing: -0.3, flexShrink: 0 },
})
