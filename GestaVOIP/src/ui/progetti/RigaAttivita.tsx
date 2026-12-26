/** Una attivita' di progetto in un elenco: stato, titolo, progetto o cliente, scadenza, fase e assegnatari. */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { t } from '../../i18n'
import { urlAvatar } from '../../odoo/lavoro'
import { chiusa, type Attivita } from '../../odoo/progetti'
import { Avatar } from '../Avatar'
import { colorePriorita, Stelle } from '../formatoHelpdesk'
import { coloreScadenza, coloreStato, giornoScadenza, iconaStato } from '../formatoProgetti'
import { raggio, spazio, useColori } from '../tema'

type Props = {
  attivita: Attivita
  server: string
  /** Dentro un progetto il suo nome non serve: al suo posto il cliente, e niente fase (e' il titolo del gruppo). */
  nelProgetto?: boolean
}

export function RigaAttivita({ attivita: a, server, nelProgetto }: Props) {
  const c = useColori()
  const router = useRouter()
  const sotto = nelProgetto ? a.cliente : [a.progetto || t('progetti.privata'), a.cliente].filter(Boolean).join(' · ')
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/progetti/[id]', params: { id: String(a.id) } })}
      style={({ pressed }) => [s.riga, { backgroundColor: pressed ? c.superficie2 : c.superficie, borderColor: c.bordo }]}
      accessibilityRole="button"
    >
      <View style={s.testa}>
        <Ionicons name={iconaStato(a.stato)} size={20} color={coloreStato(a.stato, c)} />
        <Text style={[s.titolo, { color: chiusa(a.stato) ? c.testo2 : c.testo }]} numberOfLines={2}>
          {a.titolo}
        </Text>
        <Stelle valore={a.priorita} dimensione={13} colore={colorePriorita(a.priorita, c)} />
      </View>
      {sotto ? (
        <Text style={[s.sotto, { color: c.testo2 }]} numberOfLines={1}>
          {sotto}
        </Text>
      ) : null}
      <View style={s.piede}>
        {a.scadenza ? (
          <View style={s.pezzo}>
            <Ionicons name="calendar-outline" size={14} color={coloreScadenza(a.scadenza, a.stato, c)} />
            <Text style={[s.piccolo, { color: coloreScadenza(a.scadenza, a.stato, c) }]} numberOfLines={1}>
              {giornoScadenza(a.scadenza)}
            </Text>
          </View>
        ) : null}
        {a.sotto ? (
          <View style={s.pezzo}>
            <Ionicons name="git-branch-outline" size={14} color={c.testo2} />
            <Text style={[s.piccolo, { color: c.testo2 }]}>
              {a.sottoFatte}/{a.sotto}
            </Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        {!nelProgetto && a.fase ? (
          <View style={[s.fase, { backgroundColor: c.primarioTenue }]}>
            <Text style={[s.faseTesto, { color: c.primario }]} numberOfLines={1}>
              {a.fase}
            </Text>
          </View>
        ) : null}
        <View style={s.persone}>
          {a.assegnatari.slice(0, 3).map((u, i) => (
            <View key={u} style={i ? { marginLeft: -8 } : null}>
              <Avatar nome="" lato={24} url={urlAvatar(server, 'res.users', u)} />
            </View>
          ))}
          {a.assegnatari.length > 3 ? <Text style={[s.piccolo, { color: c.testo2, marginLeft: 4 }]}>+{a.assegnatari.length - 3}</Text> : null}
        </View>
      </View>
    </Pressable>
  )
}

const s = StyleSheet.create({
  riga: { marginHorizontal: spazio.l, marginBottom: spazio.s, padding: spazio.m, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, gap: 6 },
  testa: { flexDirection: 'row', alignItems: 'flex-start', gap: spazio.s },
  titolo: { flex: 1, fontSize: 16, fontWeight: '600', lineHeight: 21 },
  sotto: { fontSize: 14 },
  piede: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, minHeight: 24 },
  pezzo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  piccolo: { fontSize: 13, fontWeight: '600' },
  fase: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, maxWidth: 140 },
  faseTesto: { fontSize: 12, fontWeight: '700' },
  persone: { flexDirection: 'row', alignItems: 'center' },
})
