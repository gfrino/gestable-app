/** Il messaggio a cui si risponde: dentro la bolla (toccandolo ci si va) e sopra il campo di testo. */

import Ionicons from '@expo/vector-icons/Ionicons'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { t } from '../../i18n'
import { urlImmagineAllegato, type AllegatoChat, type Citato } from '../../odoo/lavoro'
import { posizioneDaHtml, testoDaHtml } from '../../odoo/testo'
import { spazio, useColori } from '../tema'

type Contenuto = Pick<Citato, 'testo' | 'allegati'>

function icona(a: AllegatoChat | undefined, posizione: boolean): keyof typeof Ionicons.glyphMap | null {
  if (posizione) return 'location'
  if (!a) return null
  if (a.tipo.startsWith('image/')) return 'image'
  if (a.tipo.startsWith('video/')) return 'videocam'
  if (a.tipo.startsWith('audio/')) return 'mic'
  return a.tipo.includes('vcard') ? 'person' : 'document'
}

/** Il messaggio in una riga: il testo o, senza testo, che cosa e' l'allegato. */
export function riassunto({ testo, allegati }: Contenuto): string {
  const pos = posizioneDaHtml(testo)
  if (pos) return pos.nome || t('lavoro.allegati.posizione')
  const scritto = testoDaHtml(testo).replace(/\s+/g, ' ')
  if (scritto) return scritto
  const a = allegati[0]
  if (!a) return t('lavoro.chat.messaggio')
  if (a.tipo.startsWith('image/')) return t('lavoro.allegati.foto')
  if (a.tipo.startsWith('video/')) return t('lavoro.chat.video')
  if (a.tipo.startsWith('audio/')) return t('lavoro.vocale.titolo')
  return a.nome || t('lavoro.chat.file')
}

type Props = {
  server: string
  citato: Citato
  /** Dentro una bolla mia (colori chiari su viola). */
  chiaro?: boolean
  tocca?: () => void
  tieni?: (y: number) => void
}

export function Citazione({ server, citato, chiaro, tocca, tieni }: Props) {
  const c = useColori()
  const simbolo = icona(citato.allegati[0], !!posizioneDaHtml(citato.testo))
  const foto = citato.allegati.find((a) => a.tipo.startsWith('image/'))
  const colore = chiaro ? c.primarioTesto : c.testo2
  return (
    <Pressable
      onPress={tocca}
      onLongPress={tieni && ((e) => tieni(e.nativeEvent.pageY))}
      disabled={!tocca}
      accessibilityRole={tocca ? 'button' : undefined}
      accessibilityLabel={t('lavoro.chat.inRisposta', { nome: citato.mio ? t('lavoro.chat.tu') : citato.autore, testo: riassunto(citato) })}
      style={({ pressed }) => [s.citazione, { backgroundColor: chiaro ? 'rgba(255,255,255,0.2)' : c.superficie2, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={s.testi}>
        <Text style={[s.autore, { color: chiaro ? c.primarioTesto : c.primario }]} numberOfLines={1}>
          {citato.mio ? t('lavoro.chat.tu') : citato.autore}
        </Text>
        <View style={s.riga}>
          {simbolo ? <Ionicons name={simbolo} size={14} color={colore} /> : null}
          <Text style={[s.testo, { color: colore }]} numberOfLines={2}>
            {riassunto(citato)}
          </Text>
        </View>
      </View>
      {foto ? <Image source={{ uri: urlImmagineAllegato(server, foto.id, 120) }} style={s.foto} /> : null}
    </Pressable>
  )
}

/** Sopra il campo di testo: a chi si sta rispondendo, con la × per lasciar perdere. */
export function BarraRisposta({ server, citato, annulla }: { server: string; citato: Citato; annulla: () => void }) {
  const c = useColori()
  return (
    <View style={[s.barra, { borderTopColor: c.bordo }]}>
      <Ionicons name="arrow-undo" size={20} color={c.primario} />
      <View style={s.testi}>
        <Citazione server={server} citato={citato} />
      </View>
      <Pressable onPress={annulla} hitSlop={10} style={s.annulla} accessibilityRole="button" accessibilityLabel={t('lavoro.chat.annullaRisposta')}>
        <Ionicons name="close" size={24} color={c.testo2} />
      </Pressable>
    </View>
  )
}

const s = StyleSheet.create({
  citazione: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, overflow: 'hidden', marginTop: 2, marginBottom: 5, minHeight: 44 },
  testi: { flexGrow: 1, flexShrink: 1 },
  autore: { fontSize: 13, fontWeight: '700', paddingHorizontal: 10, paddingTop: 6 },
  riga: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingBottom: 7, paddingTop: 1 },
  testo: { fontSize: 13, lineHeight: 17, flexShrink: 1 },
  foto: { width: 48, height: 48, margin: 4, borderRadius: 8 },
  barra: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, paddingHorizontal: spazio.m, paddingTop: spazio.s, borderTopWidth: StyleSheet.hairlineWidth },
  annulla: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
})
