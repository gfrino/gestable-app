/**
 * Il telefono acceso senza schermata: una notifica di chiamata ha svegliato
 * l'app chiusa (task Android, o la radice «GestableChiamate» che il codice
 * nativo dell'iPhone avvia dopo PushKit). Serve registrarsi su Asterisk con lo
 * schermo bloccato, prima che l'utente apra l'app.
 */

import { useEffect } from 'react'
import { caricaLingua } from '../i18n'
import { conTelefono, leggiSessione } from '../odoo/sessione'
import { segnalaErrore } from '../ui/crash'
import { telefono } from './telefono'

/** Accende il telefono con la sessione salvata; false se non c'e' (uscito, o server senza VOIP AI). */
export async function avviaDaSalvato(): Promise<boolean> {
  await caricaLingua().catch(() => undefined)
  const sessione = await leggiSessione()
  if (!sessione || !conTelefono(sessione) || !sessione.utente.uid) {
    return false
  }
  await telefono.avvia(sessione)
  return true
}

/** iPhone: radice JavaScript senza schermata, avviata da ChiamateVoip.swift. */
export function RadiceChiamate() {
  useEffect(() => {
    // Si parte solo per una notifica di chiamata: la registrazione resta accesa anche se
    // l'evento di CallKit con il call_id arriva tardi (o non arriva), finche' c'e' l'INVITE.
    telefono.svegliatoDaNotifica()
    avviaDaSalvato().catch((e) => segnalaErrore(e, 'avvio dalla notifica di chiamata'))
  }, [])
  return null
}
