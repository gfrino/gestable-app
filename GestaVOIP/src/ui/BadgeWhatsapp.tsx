/**
 * Il piccolo marchio verde di WhatsApp sull'angolo della foto: dice a colpo
 * d'occhio che la conversazione passa da WhatsApp e non dalla chat di Odoo.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { t } from '../i18n'
import { useColori } from './tema'

export const VERDE_WHATSAPP = '#25D366'

export function ConBadgeWhatsapp({ children, lato = 50, attivo = true }: { children: ReactNode; lato?: number; attivo?: boolean }) {
  const c = useColori()
  if (!attivo) {
    return <>{children}</>
  }
  const d = Math.round(lato * 0.42)
  return (
    <View style={{ width: lato, height: lato }}>
      {children}
      <View
        style={[s.badge, { width: d, height: d, borderRadius: d / 2, borderColor: c.sfondo, backgroundColor: VERDE_WHATSAPP }]}
        accessible
        accessibilityLabel={t('lavoro.whatsapp.app')}
      >
        <Ionicons name="logo-whatsapp" size={Math.round(d * 0.62)} color="#FFFFFF" />
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  badge: { position: 'absolute', right: -3, bottom: -3, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
})

/** Il numero WhatsApp di Odoo da cui passa una chat, in una pillola del suo colore. */
export function PillolaAccount({ nome, colore, piena = false }: { nome: string; colore: string; piena?: boolean }) {
  return (
    <View style={[sp.pillola, { backgroundColor: piena ? colore : `${colore}22`, borderColor: `${colore}55` }]}>
      <Text style={[sp.pillolaTesto, { color: piena ? '#FFFFFF' : colore }]} numberOfLines={1}>
        {nome}
      </Text>
    </View>
  )
}

const sp = StyleSheet.create({
  pillola: { flexShrink: 1, paddingHorizontal: 8, height: 20, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  pillolaTesto: { fontSize: 11, fontWeight: '700' },
})
