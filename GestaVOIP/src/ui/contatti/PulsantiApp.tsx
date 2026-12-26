/**
 * I pulsanti delle app collegate a un contatto, come gli «smart button» di
 * Odoo: il fatturato in una scheda larga (con quanto resta da incassare e
 * quanto e' scaduto), gli altri a due per riga con il numero in evidenza.
 * Tutti si toccano; a zero restano leggibili ma in secondo piano.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { t } from '../../i18n'
import type { Riepilogo } from '../../odoo/fatturazione'
import { importo } from '../formatoVendite'
import { raggio, spazio, useColori } from '../tema'

export type PulsanteApp = { chiave: string; icona: keyof typeof Ionicons.glyphMap; testo: string; valore: number; apri: () => void }

type Props = {
  fatturato: { importo: number; valuta: string; apri: () => void } | null
  /** Quanto deve ancora pagare; null finche' non si sa (o se non si puo' leggere). */
  aperto: Riepilogo | null
  pulsanti: PulsanteApp[]
}

export function PulsantiApp({ fatturato, aperto, pulsanti }: Props) {
  const c = useColori()
  if (!fatturato && !pulsanti.length) {
    return null
  }
  const daIncassare = aperto && aperto.daIncassare > 0 ? importo(aperto.daIncassare, aperto.valuta) : ''
  const scaduto = aperto && aperto.scaduto > 0 ? importo(aperto.scaduto, aperto.valuta) : ''
  const totale = fatturato ? importo(fatturato.importo, fatturato.valuta) : ''
  return (
    <View style={s.blocco}>
      {fatturato ? (
        <Pressable
          onPress={fatturato.apri}
          style={({ pressed }) => [s.scheda, { backgroundColor: pressed ? c.superficie2 : c.superficie, borderColor: c.bordo }]}
          accessibilityRole="button"
          accessibilityLabel={[
            `${t('schede.fatturato')} ${totale}`,
            daIncassare && `${t('fatturazione.daIncassare')} ${daIncassare}`,
            scaduto && `${t('fatturazione.scaduto')} ${scaduto}`,
          ]
            .filter(Boolean)
            .join(', ')}
        >
          <View style={s.riga}>
            <View style={[s.icona, { backgroundColor: c.verdeTenue }]}>
              <Ionicons name="cash" size={20} color={c.verde} />
            </View>
            <View style={s.testi}>
              <Text style={[s.etichetta, { color: c.testo2 }]} numberOfLines={1}>
                {t('schede.fatturato')}
              </Text>
              <Text style={[s.importo, { color: c.testo }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {totale}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.testo3} />
          </View>
          {daIncassare || scaduto ? (
            <View style={s.pillole}>
              {daIncassare ? (
                <Text style={[s.pillola, { color: c.ambra, backgroundColor: c.ambraTenue }]}>
                  {t('fatturazione.daIncassare')} {daIncassare}
                </Text>
              ) : null}
              {scaduto ? (
                <Text style={[s.pillola, { color: c.rosso, backgroundColor: c.rossoTenue }]}>
                  {t('fatturazione.scaduto')} {scaduto}
                </Text>
              ) : null}
            </View>
          ) : null}
        </Pressable>
      ) : null}
      {pulsanti.length ? (
        <View style={s.griglia}>
          {pulsanti.map((x) => (
            <Pressable
              key={x.chiave}
              onPress={x.apri}
              style={({ pressed }) => [s.scheda, s.meta, { backgroundColor: pressed ? c.superficie2 : c.superficie, borderColor: c.bordo }]}
              accessibilityRole="button"
              accessibilityLabel={`${x.testo}, ${x.valore}`}
            >
              <View style={s.riga}>
                <View style={[s.icona, { backgroundColor: x.valore ? c.primarioTenue : c.superficie2 }]}>
                  <Ionicons name={x.icona} size={20} color={x.valore ? c.primario : c.testo3} />
                </View>
                <View style={s.testi}>
                  <View style={s.riga}>
                    <Text style={[s.numero, { color: x.valore ? c.testo : c.testo3 }]} numberOfLines={1}>
                      {x.valore}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color={c.testo3} />
                  </View>
                  <Text style={[s.etichetta, { color: c.testo2 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {x.testo}
                  </Text>
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  )
}

const s = StyleSheet.create({
  blocco: { gap: spazio.s },
  griglia: { flexDirection: 'row', flexWrap: 'wrap', gap: spazio.s },
  scheda: { borderWidth: 1, borderRadius: raggio.l, padding: spazio.m, gap: spazio.s },
  // Due per riga; uno da solo in fondo occupa tutta la larghezza.
  meta: { flexGrow: 1, flexBasis: '45%' },
  riga: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icona: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  testi: { flex: 1 },
  numero: { flex: 1, fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  importo: { fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  etichetta: { fontSize: 13, fontWeight: '600' },
  pillole: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pillola: { fontSize: 13, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
})
