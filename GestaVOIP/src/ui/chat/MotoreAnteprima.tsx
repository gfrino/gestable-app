/**
 * Una pagina invisibile che ricava la prima immagine di un video: riceve solo
 * i pezzi scaricati (l'inizio e, se sta in fondo, l'indice), rimette in mezzo
 * degli zeri perche' ogni cosa resti al suo posto, e fotografa il primo
 * fotogramma. Senza codice nativo nuovo, uguale su iPhone e Android.
 */

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { WebView } from 'react-native-webview'

export type Pezzo = { da: number; dati: string }
export type Fotografa = { fotografa: (pezzi: Pezzo[], totale: number, tipo: string) => Promise<string> }

/** Oltre questo tempo il telefono non sa leggere il video: resta il riquadro senza immagine. */
const ATTESA_MS = 9000

export const PAGINA = `<!doctype html><meta name="viewport" content="width=device-width"><body><script>
(function () {
  function manda(x) { window.ReactNativeWebView.postMessage(JSON.stringify(x)) }
  function byte(b64) {
    var s = atob(b64), u = new Uint8Array(s.length)
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i)
    return u
  }
  var zeri = new Uint8Array(1048576)
  function ricomponi(pezzi, totale, tipo) {
    var parti = [], p = 0
    function riempi(a) {
      while (p < a) { var n = Math.min(zeri.length, a - p); parti.push(n === zeri.length ? zeri : zeri.subarray(0, n)); p += n }
    }
    pezzi.forEach(function (x) { riempi(x.da); var u = byte(x.dati); parti.push(u); p += u.length })
    riempi(totale)
    return new Blob(parti, { type: tipo })
  }
  window.fotografa = function (c) {
    var v = document.createElement('video'), indirizzo = '', giro = 0, inizio = Date.now(), finito = false
    function fine(foto) {
      if (finito) return
      finito = true
      clearInterval(giro)
      v.pause()
      v.removeAttribute('src')
      v.load()
      v.remove()
      URL.revokeObjectURL(indirizzo)
      manda({ n: c.n, foto: foto })
    }
    function prova() {
      var passati = Date.now() - inizio
      if (passati > c.attesa) return fine('')
      // iOS disegna un fotogramma solo dopo che il video e' partito.
      if (v.readyState < 2 || !v.videoWidth || (!v.currentTime && passati < 1500)) return
      try {
        var k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight))
        var t = document.createElement('canvas')
        t.width = Math.round(v.videoWidth * k)
        t.height = Math.round(v.videoHeight * k)
        var g = t.getContext('2d')
        g.drawImage(v, 0, 0, t.width, t.height)
        // Trasparente: il fotogramma non c'e' ancora.
        if (g.getImageData(t.width >> 1, t.height >> 1, 1, 1).data[3]) fine(t.toDataURL('image/jpeg', 0.72))
      } catch (e) { fine('') }
    }
    try {
      indirizzo = URL.createObjectURL(ricomponi(c.pezzi, c.totale, c.tipo))
      v.muted = true
      v.defaultMuted = true
      v.setAttribute('playsinline', '')
      v.preload = 'auto'
      v.onerror = function () { fine('') }
      document.body.appendChild(v)
      v.src = indirizzo
      var p = v.play()
      if (p && p.catch) p.catch(function () {})
      giro = setInterval(prova, 60)
    } catch (e) { fine('') }
  }
  manda({ pronto: true })
})()
</script></body>`

export const MotoreAnteprima = forwardRef<Fotografa, { server: string }>(function MotoreAnteprima({ server }, ref) {
  const vista = useRef<WebView>(null)
  const pronto = useRef(false)
  const attesa = useRef<string[]>([])
  const numero = useRef(0)
  const risposte = useRef(new Map<number, (foto: string) => void>())
  const [giro, setGiro] = useState(0)
  const pagina = useMemo(() => ({ html: PAGINA, baseUrl: server.replace(/^http:/, 'https:') }), [server])

  function chiudiTutte() {
    risposte.current.forEach((va) => va(''))
    risposte.current.clear()
    attesa.current = []
  }

  /** Il telefono ha chiuso la pagina per liberare memoria. */
  function riavvia() {
    pronto.current = false
    chiudiTutte()
    setGiro((n) => n + 1)
  }

  useEffect(() => chiudiTutte, [])

  useImperativeHandle(ref, () => ({
    fotografa(pezzi, totale, tipo) {
      const n = ++numero.current
      const js = `window.fotografa(${JSON.stringify({ n, pezzi, totale, tipo, attesa: ATTESA_MS })}); true;`
      return new Promise<string>((va) => {
        const timer = setTimeout(() => concludi(''), ATTESA_MS + 3000)
        const concludi = (foto: string) => {
          clearTimeout(timer)
          risposte.current.delete(n)
          va(foto)
        }
        risposte.current.set(n, concludi)
        if (pronto.current) {
          vista.current?.injectJavaScript(js)
        } else {
          attesa.current.push(js)
        }
      })
    },
  }))

  return (
    <View style={s.nascosto} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView
        key={giro}
        ref={vista}
        source={pagina}
        originWhitelist={['*']}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        onContentProcessDidTerminate={riavvia}
        onRenderProcessGone={riavvia}
        onMessage={(m) => {
          const e = JSON.parse(m.nativeEvent.data) as { pronto?: boolean; n?: number; foto?: string }
          if (e.pronto) {
            pronto.current = true
            attesa.current.splice(0).forEach((js) => vista.current?.injectJavaScript(js))
          } else if (e.n) {
            risposte.current.get(e.n)?.(e.foto || '')
          }
        }}
      />
    </View>
  )
})

const s = StyleSheet.create({
  nascosto: { position: 'absolute', left: 0, bottom: 0, width: 1, height: 1, opacity: 0.01, overflow: 'hidden' },
})
