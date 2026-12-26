import { Pressable, StyleSheet, Text, View } from 'react-native'
import { t } from '../i18n'
import { useTelefono } from '../voip/Contesto'
import { apriPermessoSchermoIntero } from '../../modules/gestable-nativo'
import { raggio, spazio, useColori } from './tema'

/**
 * Una riga che dice se il telefono squilla davvero, e se no perche'. Con
 * «cellulare» (Odoo senza VOIP AI) dice solo che si chiama con la SIM.
 */
export function StatoLinea({ cellulare = false }: { cellulare?: boolean }) {
  const c = useColori()
  const { registrazione, motivo, tentativo, occupato, disponibile, uscita, schermoIntero } = useTelefono()

  if (cellulare) {
    return (
      <View style={s.colonna}>
        <View style={[s.riga, { backgroundColor: c.superficie2 }]} accessibilityRole="text">
          <View style={[s.punto, { backgroundColor: c.testo2 }]} />
          <Text style={[s.testo, { color: c.testo2 }]} numberOfLines={2}>
            {t('telefono.linea.cellulare')}
          </Text>
        </View>
      </View>
    )
  }

  let testo = uscita ? t('telefono.linea.pronto') : t('telefono.linea.soloEntrata')
  let colore = c.verde
  let sfondo = c.verdeTenue
  if (registrazione === 'senza-sip') {
    testo = t('telefono.linea.senzaSip')
    colore = c.ambra
    sfondo = c.ambraTenue
  } else if (!disponibile) {
    testo = t('telefono.linea.nonDisponibile')
    colore = c.ambra
    sfondo = c.ambraTenue
  } else if (registrazione === 'collegamento' || registrazione === 'spento') {
    testo = t('telefono.linea.collegamento')
    colore = c.testo2
    sfondo = c.superficie2
  } else if (registrazione === 'guasto' && occupato) {
    // Odoo si sta riavviando: passa da solo, niente codici d'errore all'operatore.
    testo = t('telefono.linea.serverOccupato')
    colore = c.ambra
    sfondo = c.ambraTenue
  } else if (registrazione === 'guasto') {
    // Il numero del tentativo si scrive qui, nella lingua scelta ora.
    const dettaglio = tentativo ? t('telefono.linea.tentativo', { motivo, n: tentativo }) : motivo
    testo = motivo || tentativo ? t('telefono.linea.guasto', { motivo: dettaglio }) : t('telefono.linea.guastoRiprovo')
    colore = c.rosso
    sfondo = c.rossoTenue
  }

  return (
    <View style={s.colonna}>
      <View style={[s.riga, { backgroundColor: sfondo }]} accessibilityRole="text">
        <View style={[s.punto, { backgroundColor: colore }]} />
        <Text style={[s.testo, { color: colore }]} numberOfLines={2}>
          {testo}
        </Text>
      </View>
      {/* Android 14+: senza questo permesso la chiamata a telefono bloccato e' solo una notifica. */}
      {!schermoIntero && disponibile && registrazione !== 'senza-sip' ? (
        <Pressable
          onPress={apriPermessoSchermoIntero}
          style={({ pressed }) => [s.riga, { backgroundColor: c.ambraTenue, opacity: pressed ? 0.7 : 1 }]}
          accessibilityRole="button"
        >
          <Text style={[s.testo, { color: c.ambra }]} numberOfLines={2}>
            {t('telefono.schermoIntero')}
          </Text>
          <Text style={[s.testo, s.azione, { color: c.ambra }]} numberOfLines={1}>
            {t('telefono.schermoInteroApri')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const s = StyleSheet.create({
  colonna: { alignItems: 'center', gap: spazio.s, maxWidth: '100%' },
  riga: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spazio.s,
    paddingHorizontal: spazio.m,
    paddingVertical: spazio.s,
    borderRadius: raggio.tondo,
    alignSelf: 'center',
    maxWidth: '100%',
  },
  punto: { width: 8, height: 8, borderRadius: 4 },
  testo: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  azione: { textDecorationLine: 'underline', flexShrink: 0 },
})
