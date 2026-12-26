/** Una conversazione nella lista dei Messaggi o nei risultati della ricerca. */

import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { t } from '../../i18n'
import type { MessaggioTrovato } from '../../odoo/cercaMessaggi'
import { coloreAccount, urlAvatar, type Conversazione } from '../../odoo/lavoro'
import { brano, quandoBreve, testoDaHtml } from '../../odoo/testo'
import { Avatar } from '../Avatar'
import { ConBadgeWhatsapp, PillolaAccount } from '../BadgeWhatsapp'
import { spazio, useColori } from '../tema'

type Props = {
  item: Conversazione
  server: string
  /** Dalla ricerca: al posto dell'ultimo messaggio quello trovato, e la chat si apre li'. */
  trovato?: { messaggio: MessaggioTrovato; parole: string[] }
}

export function RigaChat({ item, server, trovato }: Props) {
  const c = useColori()
  const router = useRouter()
  const ultimo = trovato ? trovato.messaggio : item.ultimo
  const nonLetti = trovato ? 0 : item.nonLetti
  const aDue = item.tipo === 'chat' || (!!item.whatsapp && !item.whatsapp.gruppo)
  const chi = !ultimo ? '' : ultimo.mio ? `${t('lavoro.messaggi.tu')}: ` : aDue ? '' : `${nomeBreve(ultimo.autore)}: `
  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: '/messaggi/[id]',
          params: {
            id: String(item.id),
            nome: item.nome,
            tipo: item.tipo,
            ...(trovato ? { messaggio: String(trovato.messaggio.id) } : {}),
          },
        })
      }
      style={({ pressed }) => [s.riga, { backgroundColor: pressed ? c.superficie : 'transparent' }]}
    >
      <ConBadgeWhatsapp attivo={!!item.whatsapp} lato={50}>
        <Avatar
          url={item.partnerId ? urlAvatar(server, 'res.partner', item.partnerId) : undefined}
          nome={item.nome}
          icona={aDue ? undefined : 'people'}
          lato={50}
        />
      </ConBadgeWhatsapp>
      <View style={s.corpo}>
        <View style={s.sopra}>
          <Text style={[s.titolo, { color: c.testo, fontWeight: nonLetti ? '800' : '600' }]} numberOfLines={1}>
            {item.tipo === 'chat' || item.whatsapp ? item.nome : `# ${item.nome}`}
          </Text>
          {item.whatsapp?.account ? (
            <View style={s.account}>
              <PillolaAccount nome={item.whatsapp.account} colore={coloreAccount(item.whatsapp.account)} />
            </View>
          ) : null}
          <Text style={[s.ora, { color: nonLetti ? c.primario : c.testo3 }]}>{quandoBreve(ultimo?.data || null)}</Text>
        </View>
        <View style={s.sopra}>
          <Text style={[s.anteprima, { color: nonLetti ? c.testo : c.testo2 }]} numberOfLines={2}>
            {trovato ? (
              <>
                {chi}
                {brano(trovato.messaggio.testo, trovato.parole).map((p, i) =>
                  p.trovato ? (
                    <Text key={i} style={{ color: c.primario, fontWeight: '800' }}>
                      {p.testo}
                    </Text>
                  ) : (
                    p.testo
                  ),
                )}
              </>
            ) : ultimo ? (
              `${chi}${testoDaHtml(ultimo.testo).replace(/\s+/g, ' ')}`
            ) : (
              ' '
            )}
          </Text>
          {nonLetti ? (
            <View style={[s.badge, { backgroundColor: c.primario }]}>
              <Text style={[s.badgeTesto, { color: c.primarioTesto }]}>{nonLetti > 99 ? '99+' : nonLetti}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  )
}

/** Il nome breve di chi scrive in un gruppo: «ticinoWEB, Rita Ispan» → «Rita», «+41 78 …» resta il numero. */
function nomeBreve(autore: string): string {
  const persona = autore.includes(', ') ? autore.split(', ').pop() || autore : autore
  return /^\+?\d/.test(persona) ? persona : persona.split(' ')[0]
}

const s = StyleSheet.create({
  riga: { flexDirection: 'row', gap: spazio.m, paddingHorizontal: spazio.l, paddingVertical: spazio.m, alignItems: 'center' },
  corpo: { flex: 1, gap: 3 },
  sopra: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  titolo: { flex: 1, fontSize: 16 },
  ora: { fontSize: 12, fontVariant: ['tabular-nums'] },
  account: { maxWidth: '42%' },
  anteprima: { flex: 1, fontSize: 14, lineHeight: 19 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeTesto: { fontSize: 12, fontWeight: '800' },
})
