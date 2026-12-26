/**
 * Un video in una bolla, come in WhatsApp: la prima immagine a filo dei bordi,
 * il tasto per vederlo al centro e la durata in basso a sinistra. Finche'
 * l'anteprima non c'e' (o se non si puo' avere) resta un riquadro scuro.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useState } from 'react'
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { t } from '../../i18n'
import type { AllegatoChat } from '../../odoo/lavoro'
import { minuti } from '../vocale/minuti'
import { anteprimaPronta, anteprimaVideo, type AnteprimaVideo } from './anteprimaVideo'
import { altezzaMedia } from './FotoBolla'
import type { Fotografa } from './MotoreAnteprima'

type Props = {
  server: string
  allegato: AllegatoChat
  larghezza: number
  /** Margini e angoli, che dipendono da cosa c'e' sopra e sotto nella bolla. */
  stile: StyleProp<ViewStyle>
  motore: () => Promise<Fotografa>
  tocca: () => void
  tieni: (y: number) => void
}

export function VideoBolla({ server, allegato, larghezza, stile, motore, tocca, tieni }: Props) {
  const { id, nome, tipo } = allegato
  const [anteprima, setAnteprima] = useState<AnteprimaVideo | null>(() => anteprimaPronta(server, id))

  useEffect(() => {
    let vivo = true
    void anteprimaVideo(server, { id, nome, tipo }, motore, () => vivo).then((x) => vivo && x && setAnteprima(x))
    return () => {
      vivo = false
    }
  }, [server, id, nome, tipo, motore])

  const durata = anteprima?.durata ? minuti(Math.round(anteprima.durata)) : ''
  return (
    <Pressable
      onPress={tocca}
      onLongPress={(e) => tieni(e.nativeEvent.pageY)}
      accessibilityRole="button"
      accessibilityLabel={[t('lavoro.chat.guardaVideo'), durata].filter(Boolean).join(', ')}
      style={[s.video, { height: altezzaMedia(larghezza, anteprima?.rapporto || 16 / 9) }, stile]}
    >
      {anteprima?.foto ? <Image source={{ uri: anteprima.foto }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      <View style={s.tasto}>
        <Ionicons name="play" size={28} color="#FFFFFF" style={s.triangolo} />
      </View>
      <View style={s.durata}>
        <Ionicons name="videocam" size={15} color="#FFFFFF" />
        {durata ? <Text style={s.durataTesto}>{durata}</Text> : null}
      </View>
    </Pressable>
  )
}

const s = StyleSheet.create({
  video: { overflow: 'hidden', backgroundColor: '#2A2F42', alignItems: 'center', justifyContent: 'center' },
  tasto: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  // Il triangolo sembra centrato solo se spostato un po' a destra.
  triangolo: { marginLeft: 4 },
  durata: { position: 'absolute', left: 8, bottom: 8, minHeight: 21, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.45)' },
  durataTesto: { fontSize: 12, color: '#FFFFFF', fontVariant: ['tabular-nums'] },
})
