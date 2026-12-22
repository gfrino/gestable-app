/**
 * Foto a schermo intero che si ingrandisce: due dita per lo zoom, un dito per
 * spostarla, doppio tocco per ingrandire e tornare indietro. A grandezza
 * normale, trascinandola in basso si chiude. Solo React Native, senza librerie
 * native: funziona uguale su iPhone e Android.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Animated, Modal, PanResponder, Pressable, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from 'react-native'
import { t } from '../i18n'

const MASSIMO = 6
const DOPPIO = 2.5

type Props = { uri: string; chiudi: () => void }

export function FotoZoom({ uri, chiudi }: Props) {
  return (
    <Modal visible={!!uri} animationType="fade" onRequestClose={chiudi} supportedOrientations={['portrait', 'landscape']}>
      {uri ? <Foto key={uri} uri={uri} chiudi={chiudi} /> : null}
    </Modal>
  )
}

function Foto({ uri, chiudi }: Props) {
  const { width, height } = useWindowDimensions()
  const [pronta, setPronta] = useState(false)
  const [misura, setMisura] = useState({ w: 0, h: 0 })
  const [scala] = useState(() => new Animated.Value(1))
  const [x] = useState(() => new Animated.Value(0))
  const [y] = useState(() => new Animated.Value(0))

  const gesti = useMemo(() => creaGesti({ width, height, misura, scala, x, y, chiudi }), [width, height, misura, scala, x, y, chiudi])

  // Telefono girato: i gesti ripartono da capo, quindi anche la foto.
  useEffect(() => {
    scala.setValue(1)
    x.setValue(0)
    y.setValue(0)
  }, [width, height, misura, scala, x, y])

  return (
    <View style={s.nero}>
      <View style={StyleSheet.absoluteFill} {...gesti.panHandlers} accessible accessibilityRole="image" accessibilityLabel={t('lavoro.chat.fotoAperta')}>
        <Animated.Image
          source={{ uri }}
          resizeMode="contain"
          onLoad={(e) => {
            const m = e.nativeEvent.source
            if (m?.width && m?.height) {
              setMisura({ w: m.width, h: m.height })
            }
          }}
          onLoadEnd={() => setPronta(true)}
          style={[StyleSheet.absoluteFill, { transform: [{ translateX: x }, { translateY: y }, { scale: scala }] }]}
        />
      </View>
      {pronta ? null : <ActivityIndicator pointerEvents="none" color="#fff" style={StyleSheet.absoluteFill} />}
      <Pressable onPress={chiudi} hitSlop={10} style={s.chiudi} accessibilityRole="button" accessibilityLabel={t('comune.chiudi')}>
        <Ionicons name="close" size={26} color="#fff" />
      </Pressable>
    </View>
  )
}

type Tela = {
  width: number
  height: number
  misura: { w: number; h: number }
  scala: Animated.Value
  x: Animated.Value
  y: Animated.Value
  chiudi: () => void
}

function creaGesti({ width, height, misura, scala, x, y, chiudi }: Tela) {
  // Valori attuali, e quelli all'inizio del gesto (dita e foto).
  const ora = { s: 1, x: 0, y: 0 }
  let da = { s: 1, x: 0, y: 0, dita: 0, cx: 0, cy: 0, distanza: 0 }
  let mosso = false
  let tocco = { quando: 0, x: 0, y: 0 }

  // Quanto spazio occupa la foto a grandezza normale («contain»).
  const adatta = misura.w ? Math.min(width / misura.w, height / misura.h) : 0
  const fw = adatta ? misura.w * adatta : width
  const fh = adatta ? misura.h * adatta : height
  const stringi = (v: number, m: number) => Math.max(-m, Math.min(m, v))
  const bordoX = (s: number) => Math.max(0, (fw * s - width) / 2)
  const bordoY = (s: number) => Math.max(0, (fh * s - height) / 2)

  const metti = (s: number, nx: number, ny: number) => {
    ora.s = s
    ora.x = nx
    ora.y = ny
    scala.setValue(s)
    x.setValue(nx)
    y.setValue(ny)
  }
  const vai = (s: number, nx: number, ny: number) => {
    ora.s = s
    ora.x = nx
    ora.y = ny
    const molla = (v: Animated.Value, toValue: number) => Animated.spring(v, { toValue, useNativeDriver: false, bounciness: 0, speed: 20 })
    Animated.parallel([molla(scala, s), molla(x, nx), molla(y, ny)]).start()
  }
  // Centro e distanza delle dita, rispetto al centro dello schermo.
  const dita = (e: GestureResponderEvent) => {
    const d = e.nativeEvent.touches
    if (d.length < 2) {
      return { dita: 1, cx: (d[0]?.pageX ?? 0) - width / 2, cy: (d[0]?.pageY ?? 0) - height / 2, distanza: 0 }
    }
    return {
      dita: 2,
      cx: (d[0].pageX + d[1].pageX) / 2 - width / 2,
      cy: (d[0].pageY + d[1].pageY) / 2 - height / 2,
      distanza: Math.max(1, Math.hypot(d[0].pageX - d[1].pageX, d[0].pageY - d[1].pageY)),
    }
  }

  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      scala.stopAnimation()
      x.stopAnimation()
      y.stopAnimation()
      metti(ora.s, ora.x, ora.y)
      mosso = false
      da = { ...ora, ...dita(e) }
    },
    onPanResponderMove: (e, g) => {
      const adesso = dita(e)
      // Un dito in piu' o in meno: si riparte da qui, senza salti.
      if (adesso.dita !== da.dita) {
        da = { ...ora, ...adesso }
        mosso = true
        return
      }
      if (Math.hypot(g.dx, g.dy) > 8) {
        mosso = true
      }
      const s = adesso.dita === 2 ? Math.max(0.8, Math.min(MASSIMO, (da.s * adesso.distanza) / da.distanza)) : da.s
      // Il punto della foto sotto le dita resta sotto le dita.
      const nx = adesso.cx - ((da.cx - da.x) * s) / da.s
      const ny = adesso.cy - ((da.cy - da.y) * s) / da.s
      if (s <= 1 && adesso.dita === 1) {
        metti(s, 0, Math.max(0, ny))
      } else {
        metti(s, stringi(nx, bordoX(s)), stringi(ny, bordoY(s)))
      }
    },
    onPanResponderRelease: (e, g) => {
      if (ora.s <= 1) {
        if (da.dita === 1 && ora.y > 110) {
          chiudi()
          return
        }
        vai(1, 0, 0)
      }
      if (mosso || Math.hypot(g.dx, g.dy) > 8) {
        return
      }
      const px = e.nativeEvent.pageX - width / 2
      const py = e.nativeEvent.pageY - height / 2
      const adesso = Date.now()
      if (adesso - tocco.quando < 300 && Math.hypot(px - tocco.x, py - tocco.y) < 40) {
        tocco = { quando: 0, x: 0, y: 0 }
        if (ora.s > 1) {
          vai(1, 0, 0)
        } else {
          vai(DOPPIO, stringi(px * (1 - DOPPIO), bordoX(DOPPIO)), stringi(py * (1 - DOPPIO), bordoY(DOPPIO)))
        }
      } else {
        tocco = { quando: adesso, x: px, y: py }
      }
    },
    onPanResponderTerminate: () => {
      if (ora.s <= 1) {
        vai(1, 0, 0)
      }
    },
  })
}

const s = StyleSheet.create({
  nero: { flex: 1, backgroundColor: '#000', overflow: 'hidden' },
  chiudi: { position: 'absolute', top: 54, right: 18, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(90,90,90,0.6)', alignItems: 'center', justifyContent: 'center' },
})
