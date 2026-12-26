/**
 * Suona e registra i vocali della chat (vedi pagina.ts). Non si vede: la chat
 * lo monta al primo vocale e gli parla con `comanda`.
 */

import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { paginaMotore, type ComandoMotore, type EventoMotore } from './pagina'

export type Motore = { comanda: (c: ComandoMotore) => void }

type Props = {
  /** Indirizzo https della pagina: il microfono si apre solo da una pagina sicura. */
  server: string
  evento: (e: EventoMotore) => void
}

export const MotoreVocale = forwardRef<Motore, Props>(function MotoreVocale({ server, evento }, ref) {
  const vista = useRef<WebView>(null)
  const pronto = useRef(false)
  const attesa = useRef<ComandoMotore[]>([])
  const pagina = useMemo(() => ({ html: paginaMotore(), baseUrl: server.replace(/^http:/, 'https:') }), [server])

  const [giro, setGiro] = useState(0)

  function riavvia() {
    pronto.current = false
    setGiro((n) => n + 1)
    evento({ ev: 'riavviato' })
  }

  function esegui(c: ComandoMotore) {
    vista.current?.injectJavaScript(`window.motore(${JSON.stringify(c)}); true;`)
  }

  useImperativeHandle(ref, () => ({
    comanda(c) {
      if (pronto.current) {
        esegui(c)
      } else {
        attesa.current.push(c)
      }
    },
  }))

  return (
    <View style={s.nascosto} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView
        key={giro}
        ref={vista}
        onContentProcessDidTerminate={riavvia}
        onRenderProcessGone={riavvia}
        source={pagina}
        originWhitelist={['*']}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        onMessage={(m) => {
          const e = JSON.parse(m.nativeEvent.data) as EventoMotore
          if (e.ev === 'pronto') {
            pronto.current = true
            attesa.current.splice(0).forEach(esegui)
          }
          evento(e)
        }}
      />
    </View>
  )
})

const s = StyleSheet.create({
  nascosto: { position: 'absolute', left: 0, bottom: 0, width: 1, height: 1, opacity: 0.01, overflow: 'hidden' },
})
