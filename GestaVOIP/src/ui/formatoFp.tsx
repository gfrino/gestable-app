/** Pezzi comuni delle schermate FP: colori degli stati, pillola di un importo, icona di un'allocation. */

import Ionicons from '@expo/vector-icons/Ionicons'
import { StyleSheet, Text, View } from 'react-native'
import { t } from '../i18n'
import type { StatoFp } from '../odoo/fp'
import { importo } from './formatoVendite'
import { type Colori, useColori } from './tema'

export function testoStatoFp(stato: StatoFp): string {
  return t(`fp.stato.${stato}`)
}

export function coloreStatoFp(c: Colori, stato: StatoFp): { sfondo: string; testo: string } {
  switch (stato) {
    case 'confirmed':
      return { sfondo: c.verdeTenue, testo: c.verde }
    case 'calculated':
      return { sfondo: c.ambraTenue, testo: c.ambra }
    case 'cancelled':
      return { sfondo: c.rossoTenue, testo: c.rosso }
    default:
      return { sfondo: c.superficie2, testo: c.testo2 }
  }
}

export function PillolaStato({ stato }: { stato: StatoFp }) {
  const c = useColori()
  const colore = coloreStatoFp(c, stato)
  return (
    <View style={[s.pillola, { backgroundColor: colore.sfondo }]}>
      <Text style={[s.pillolaTesto, { color: colore.testo }]} numberOfLines={1}>
        {testoStatoFp(stato)}
      </Text>
    </View>
  )
}

/**
 * Il saldo di un'allocation: verde se c'e' denaro (e basta per gli impegni),
 * ambra se non basta per gli impegni, rosso se e' vuota o in negativo.
 */
export function PillolaSaldo({ saldo, impegnato = 0, valuta }: { saldo: number; impegnato?: number; valuta: string }) {
  const c = useColori()
  const [sfondo, testo] = saldo <= 0 ? [c.rossoTenue, c.rosso] : saldo < impegnato ? [c.ambraTenue, c.ambra] : [c.verdeTenue, c.verde]
  return (
    <View style={[s.pillola, { backgroundColor: sfondo }]}>
      <Text style={[s.pillolaTesto, { color: testo }]} numberOfLines={1}>
        {importo(saldo, valuta)}
      </Text>
    </View>
  )
}

/** L'icona dell'allocation in un cerchio tenue. */
export function IconaAllocazione({ nome, lato = 36, privata }: { nome: string; lato?: number; privata?: boolean }) {
  const c = useColori()
  return (
    <View style={[s.cerchio, { width: lato, height: lato, borderRadius: lato / 2, backgroundColor: privata ? c.superficie2 : c.primarioTenue }]}>
      <Ionicons name={nome as keyof typeof Ionicons.glyphMap} size={lato * 0.5} color={privata ? c.testo2 : c.primario} />
    </View>
  )
}

const s = StyleSheet.create({
  pillola: { paddingHorizontal: 10, height: 26, borderRadius: 13, justifyContent: 'center', flexShrink: 0 },
  pillolaTesto: { fontSize: 13, fontWeight: '700' },
  cerchio: { alignItems: 'center', justifyContent: 'center' },
})
