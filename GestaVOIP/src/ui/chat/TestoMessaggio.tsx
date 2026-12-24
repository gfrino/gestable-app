/** Il testo di una bolla con link, email e numeri di telefono da toccare, e la scheda di anteprima di un link. */

import { useMemo, useState } from 'react'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { dominio, type Anteprima } from '../../odoo/anteprime'
import { pezziDaHtml, type Pezzo } from '../../odoo/collegamenti'
import { t } from '../../i18n'
import { useColori } from '../tema'

type Props = {
  html: string
  server: string
  mio: boolean
  apri: (p: Pezzo) => void
  tieni: (y: number) => void
}

export function TestoMessaggio({ html, server, mio, apri, tieni }: Props) {
  const c = useColori()
  const pezzi = useMemo(() => pezziDaHtml(html, server), [html, server])
  if (!pezzi.length) {
    return null
  }
  return (
    <Text style={[s.testo, { color: mio ? c.primarioTesto : c.testo }]}>
      {pezzi.map((p, i) =>
        p.apri ? (
          <Text
            key={i}
            onPress={() => apri(p)}
            onLongPress={(e) => tieni(e.nativeEvent.pageY)}
            suppressHighlighting
            accessibilityRole="link"
            style={[s.link, { color: mio ? c.primarioTesto : c.primario }]}
          >
            {p.testo}
          </Text>
        ) : (
          p.testo
        ),
      )}
    </Text>
  )
}

export function SchedaLink({ anteprima: a, mio, apri, tieni }: { anteprima: Anteprima; mio: boolean; apri: () => void; tieni: (y: number) => void }) {
  const c = useColori()
  const [rotta, setRotta] = useState(false)
  const conFoto = !!a.immagine && !rotta
  if (!conFoto && !a.titolo) {
    return null
  }
  return (
    <Pressable
      onPress={apri}
      onLongPress={(e) => tieni(e.nativeEvent.pageY)}
      accessibilityRole="link"
      accessibilityLabel={t('lavoro.chat.apriLink', { nome: a.titolo || dominio(a.url) })}
      style={({ pressed }) => [s.scheda, { backgroundColor: mio ? 'rgba(255,255,255,0.18)' : c.superficie2, opacity: pressed ? 0.8 : 1 }]}
    >
      {conFoto ? <Image source={{ uri: a.immagine }} style={s.foto} resizeMode="cover" onError={() => setRotta(true)} /> : null}
      <View style={s.testi}>
        {a.titolo ? (
          <Text style={[s.titolo, { color: mio ? c.primarioTesto : c.testo }]} numberOfLines={2}>
            {a.titolo}
          </Text>
        ) : null}
        {a.descrizione ? (
          <Text style={[s.descrizione, { color: mio ? c.primarioTesto : c.testo2 }]} numberOfLines={2}>
            {a.descrizione}
          </Text>
        ) : null}
        {/* Il dominio vero, non il nome che il sito si da': si vede dove porta il tocco. */}
        <Text style={[s.sito, { color: mio ? c.primarioTesto : c.testo3 }]} numberOfLines={1}>
          {dominio(a.url)}
        </Text>
      </View>
    </Pressable>
  )
}

const s = StyleSheet.create({
  testo: { fontSize: 16, lineHeight: 21 },
  link: { textDecorationLine: 'underline' },
  scheda: { width: 250, maxWidth: '100%', borderRadius: 14, overflow: 'hidden', marginTop: 4, marginBottom: 6 },
  foto: { width: '100%', height: 130 },
  testi: { paddingHorizontal: 10, paddingVertical: 8, gap: 2 },
  titolo: { fontSize: 14, fontWeight: '700', lineHeight: 18 },
  descrizione: { fontSize: 13, lineHeight: 17, opacity: 0.9 },
  sito: { fontSize: 12, opacity: 0.8 },
})
