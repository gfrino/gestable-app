/** Gli assegnatari di un'attivita' (possono essere piu' d'uno): si tolgono con la ×, si aggiungono col +. */

import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { t } from '../../i18n'
import { urlAvatar } from '../../odoo/lavoro'
import type { Scelta } from '../../odoo/progetti'
import { Avatar } from '../Avatar'
import { spazio, useColori } from '../tema'

type Props = { server: string; persone: Scelta[]; aggiungi: () => void; togli: (id: number) => void }

export function Persone({ server, persone, aggiungi, togli }: Props) {
  const c = useColori()
  return (
    <View style={s.righe}>
      {persone.map((p) => (
        <View key={p.id} style={[s.persona, { backgroundColor: c.superficie2 }]}>
          <Avatar nome={p.nome} lato={28} url={urlAvatar(server, 'res.users', p.id)} />
          <Text style={[s.nome, { color: c.testo }]} numberOfLines={1}>
            {p.nome}
          </Text>
          <Pressable onPress={() => togli(p.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('progetti.togliPersona', { nome: p.nome })}>
            <Ionicons name="close-circle" size={20} color={c.testo3} />
          </Pressable>
        </View>
      ))}
      <Pressable onPress={aggiungi} style={[s.persona, s.piu, { backgroundColor: c.primarioTenue }]} accessibilityRole="button">
        <Ionicons name="person-add" size={16} color={c.primario} />
        <Text style={[s.nome, { color: c.primario }]} numberOfLines={1}>
          {t('progetti.aggiungiPersona')}
        </Text>
      </Pressable>
    </View>
  )
}

const s = StyleSheet.create({
  righe: { flexDirection: 'row', flexWrap: 'wrap', gap: spazio.s },
  persona: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, borderRadius: 18, paddingLeft: 4, paddingRight: 8, maxWidth: '100%' },
  piu: { paddingHorizontal: 14 },
  nome: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
})
