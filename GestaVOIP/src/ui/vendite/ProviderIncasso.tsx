/**
 * Stripe Terminal per tutta l'app: il provider vuole stare in cima all'albero.
 * Il token di connessione lo chiede al server Odoo collegato (mai una chiave
 * Stripe nell'app); il server e l'ordine li imposta il foglio di incasso prima
 * di collegarsi.
 */

import { StripeTerminalProvider } from '@stripe/stripe-terminal-react-native'
import type { ReactElement } from 'react'
import { connessione } from '../../odoo/incasso'

const stato: { server: string; ordine?: number; location: string; test: boolean | null } = {
  server: '',
  location: '',
  test: null,
}

/** Da chiamare prima di collegarsi: su quale server e per quale ordine. */
export function preparaIncasso(server: string, ordine: number) {
  stato.server = server
  stato.ordine = ordine
}

/** Dove (Terminal location) e in che modo (prova o vero) e' collegato l'ultimo token. */
export function luogoIncasso() {
  return { location: stato.location, test: stato.test }
}

async function token(): Promise<string> {
  const c = await connessione(stato.server, stato.ordine)
  stato.location = c.location
  stato.test = c.test_mode
  return c.secret
}

/** Dato al provider senza ricaricare l'albero: una sola funzione per tutta la vita dell'app. */
export async function leggiConnessione() {
  const c = await connessione(stato.server, stato.ordine)
  stato.location = c.location
  return c
}

export function ProviderIncasso({ children }: { children: ReactElement }) {
  return (
    <StripeTerminalProvider tokenProvider={token} logLevel="error" localeConfig={{ type: 'cardLanguagePreferenceIfAvailable' }}>
      {children}
    </StripeTerminalProvider>
  )
}
