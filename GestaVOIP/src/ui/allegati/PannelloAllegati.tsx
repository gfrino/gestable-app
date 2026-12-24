/** I tasti del «+», sotto il campo di testo al posto della tastiera (vedi pagina.ts). */

import { useMemo, useRef } from 'react'
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { t } from '../../i18n'
import { spazio, useColori } from '../tema'
import { paginaAllegati, type ComandoAllegati, type EventoAllegati } from './pagina'
import { MASSIMO_FILE, MASSIMO_MB } from './useAllegati'

/**
 * Da Android 12 la pagina legge la posizione solo con il permesso esatto, che
 * il plugin di Stripe limita ad Android 11 (maxSdkVersion 30 nel manifest).
 * Da togliere con la prima build che dichiara ACCESS_FINE_LOCATION senza limite.
 */
const POSIZIONE = Platform.OS !== 'android' || Number(Platform.Version) <= 30

type Props = {
  aperto: boolean
  /** Indirizzo https della pagina: la posizione si legge solo da una pagina sicura. */
  server: string
  attesa: '' | 'file' | 'posizione'
  /** La pagina e' pronta: da qui in poi riceve i comandi. */
  pronta: (comanda: (c: ComandoAllegati) => void) => void
  evento: (e: EventoAllegati) => void
  riavviata: () => void
}

export function PannelloAllegati({ aperto, server, attesa, pronta, evento, riavviata }: Props) {
  const c = useColori()
  // Lo sfondo arriva fino al bordo dello schermo, come quello della tastiera.
  const { bottom } = useSafeAreaInsets()
  const vista = useRef<WebView>(null)
  const pagina = useMemo(
    () => ({
      html: paginaAllegati({
        testi: {
          foto: t('lavoro.allegati.foto'),
          fotocamera: t('lavoro.allegati.fotocamera'),
          documento: t('lavoro.allegati.documento'),
          posizione: t('lavoro.allegati.posizione'),
          contatto: t('lavoro.allegati.contatto'),
        },
        coloreTesto: c.testo2,
        sfondo: c.superficie,
        android: Platform.OS === 'android',
        posizione: POSIZIONE,
        massimoByte: MASSIMO_MB * 1024 * 1024,
        massimoFile: MASSIMO_FILE,
      }),
      baseUrl: server.replace(/^http:/, 'https:'),
    }),
    // Un cambio di tema non ricarica la pagina: si perderebbero i file scelti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [server],
  )

  return (
    <View
      style={aperto ? [s.pannello, { backgroundColor: c.superficie, borderTopColor: c.bordo, height: 116 + bottom, marginBottom: -bottom, paddingBottom: bottom }] : s.nascosto}
      pointerEvents={aperto ? 'auto' : 'none'}
      accessibilityElementsHidden={!aperto}
      importantForAccessibility={aperto ? 'auto' : 'no-hide-descendants'}
    >
      <WebView
        ref={vista}
        source={pagina}
        originWhitelist={['*']}
        scrollEnabled={false}
        geolocationEnabled
        mediaCapturePermissionGrantType="grant"
        onContentProcessDidTerminate={riavviata}
        onRenderProcessGone={riavviata}
        style={{ backgroundColor: c.superficie }}
        onMessage={(m) => {
          const e = JSON.parse(m.nativeEvent.data) as EventoAllegati
          if (e.ev === 'pronto') {
            pronta((x) => vista.current?.injectJavaScript(`window.allegati(${JSON.stringify(x)}); true;`))
          }
          evento(e)
        }}
      />
      {aperto && attesa ? (
        <View style={[StyleSheet.absoluteFill, s.attesa, { backgroundColor: c.superficie }]} accessibilityLiveRegion="polite">
          <ActivityIndicator color={c.primario} />
          <Text style={[s.testo, { color: c.testo2 }]} numberOfLines={1}>
            {t(attesa === 'file' ? 'lavoro.allegati.preparo' : 'lavoro.allegati.cercoPosizione')}
          </Text>
        </View>
      ) : null}
    </View>
  )
}

const s = StyleSheet.create({
  pannello: { borderTopWidth: StyleSheet.hairlineWidth },
  nascosto: { position: 'absolute', left: 0, bottom: 0, width: 1, height: 1, opacity: 0.01, overflow: 'hidden' },
  attesa: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spazio.m },
  testo: { fontSize: 15, fontWeight: '600' },
})
