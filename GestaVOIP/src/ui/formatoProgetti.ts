/** Stati e scadenze delle attivita' di progetto, uguali in elenco e scheda. */

import type Ionicons from '@expo/vector-icons/Ionicons'
import { chiusa, FATTA, gruppoDi, IN_ATTESA } from '../odoo/progetti'
import { giornoIso, quando } from './formatoCrm'
import type { Colori } from './tema'

export function iconaStato(stato: string): keyof typeof Ionicons.glyphMap {
  switch (stato) {
    case FATTA:
      return 'checkmark-circle'
    case '1_canceled':
      return 'close-circle'
    case '03_approved':
      return 'thumbs-up'
    case '02_changes_requested':
      return 'alert-circle'
    case IN_ATTESA:
      return 'hourglass'
    default:
      return 'ellipse-outline'
  }
}

/** I colori dei pallini di Odoo: verde fatta e approvata, arancio modifiche, rosso annullata. */
export function coloreStato(stato: string, c: Colori): string {
  switch (stato) {
    case FATTA:
    case '03_approved':
      return c.verde
    case '1_canceled':
      return c.rosso
    case '02_changes_requested':
    case IN_ATTESA:
      return c.ambra
    default:
      return c.testo3
  }
}

/** «Oggi», «Domani», «3 giorni fa», «12 gen»: il giorno della scadenza sul telefono. */
export function giornoScadenza(scadenza: string): string {
  return scadenza ? quando(giornoIso(new Date(scadenza))) : ''
}

export function coloreScadenza(scadenza: string, stato: string, c: Colori): string {
  if (!scadenza || chiusa(stato)) {
    return c.testo2
  }
  const g = gruppoDi(scadenza)
  return g === 'ritardo' ? c.rosso : g === 'oggi' ? c.ambra : c.testo2
}
