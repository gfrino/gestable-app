/**
 * Chiamare un numero da qualsiasi schermata: con VOIP AI dal telefono
 * dell'app (o dalla SIM, con «Chiama con il cellulare»), altrimenti dal
 * telefono di sistema, annotando la chiamata per la scheda Recenti.
 */

import { Alert, Linking } from 'react-native'
import { t } from '../i18n'
import { conTelefono, type Sessione } from '../odoo/sessione'
import { annotaChiamataCellulare } from '../voip/registroCellulare'
import { telefono } from '../voip/telefono'

export function chiamaNumero(sessione: Sessione | null, numero: string, nome = '') {
  if (!numero) {
    return
  }
  if (conTelefono(sessione)) {
    telefono.chiamaDaApp(numero, nome).catch((e) => Alert.alert(t('telefono.nonPartita'), e instanceof Error ? e.message : String(e)))
  } else {
    const pulito = numero.replace(/[^\d+*#]/g, '')
    if (!pulito) {
      return
    }
    Linking.openURL(`tel:${pulito}`)
      .then(() => {
        if (sessione) {
          annotaChiamataCellulare(sessione.server, sessione.utente.uid, pulito, nome)
        }
      })
      .catch(() => undefined)
  }
}
