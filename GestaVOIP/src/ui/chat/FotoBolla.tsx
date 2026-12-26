/**
 * Una foto in una bolla, come in WhatsApp: a filo dei bordi, con le sue
 * proporzioni (le piu' lunghe si tagliano: intere si vedono toccandole) e il
 * testo del messaggio sotto. Gli adesivi restano piccoli e interi.
 */

import { useState } from 'react'
import { Image, Pressable, StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native'
import { t } from '../../i18n'
import { useColori } from '../tema'

/** Il rapporto larghezza/altezza delle foto gia' viste: scorrendo la chat non cambiano piu' misura. */
const proporzioni = new Map<number, number>()

const PIU_ALTA = 0.72
const PIU_LARGA = 1.9

/** La larghezza di una bolla con una foto. */
export function useLarghezzaFoto(): number {
  return Math.min(340, Math.round(useWindowDimensions().width * 0.72))
}

/** L'altezza di una foto o di un video, dentro i limiti di una bolla. */
export function altezzaMedia(larghezza: number, rapporto: number): number {
  return Math.round(larghezza / Math.min(PIU_LARGA, Math.max(PIU_ALTA, rapporto)))
}

type Props = {
  id: number
  uri: string
  adesivo: boolean
  mio: boolean
  larghezza: number
  /** Margini e angoli, che dipendono da cosa c'e' sopra e sotto nella bolla. */
  stile: StyleProp<ViewStyle>
  tocca: () => void
  tieni: (y: number) => void
}

export function FotoBolla({ id, uri, adesivo, mio, larghezza, stile, tocca, tieni }: Props) {
  const c = useColori()
  const [rapporto, setRapporto] = useState(proporzioni.get(id) || 1)
  const altezza = altezzaMedia(larghezza, rapporto)
  return (
    <Pressable
      onPress={tocca}
      onLongPress={(e) => tieni(e.nativeEvent.pageY)}
      accessibilityRole="imagebutton"
      accessibilityLabel={t('lavoro.chat.foto')}
      style={adesivo ? s.adesivo : [s.foto, { height: altezza, backgroundColor: mio ? 'rgba(255,255,255,0.18)' : c.superficie2 }, stile]}
    >
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        resizeMode={adesivo ? 'contain' : 'cover'}
        onLoad={(e) => {
          const { width, height } = e.nativeEvent.source
          if (width > 0 && height > 0) {
            proporzioni.set(id, width / height)
            setRapporto(width / height)
          }
        }}
      />
    </Pressable>
  )
}

const s = StyleSheet.create({
  foto: { overflow: 'hidden' },
  adesivo: { width: 150, height: 150, marginTop: 4 },
})
