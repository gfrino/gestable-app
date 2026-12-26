/**
 * Android: il task che riceve le notifiche di chiamata, con l'app aperta, in
 * secondo piano o chiusa (expo-notifications + expo-task-manager). Va definito
 * all'avvio del JavaScript, fuori dai componenti: si importa da index.ts.
 *
 * La notifica di Expo porta i dati di Odoo come JSON in `dataString`:
 * {"type":"voipai_call","call_id",…} o {"type":"voipai_cancel","call_id",…}.
 * Arriva qui anche «gestable_read», una chat letta al computer (notifiche/lette.ts).
 */

import { Platform } from 'react-native'
import { chatLetta, suChatLetta } from '../notifiche/lette'
import { segnalaErrore } from '../ui/crash'
import { avviaDaSalvato } from './avvioChiamate'
import { telefono, type DatiNotifica } from './telefono'

export const COMPITO_CHIAMATA = 'gestable-chiamata'

function leggiDati(grezzi: unknown): DatiNotifica | null {
  const d = (grezzi || {}) as Record<string, unknown>
  for (const testo of [d.dataString, d.body]) {
    if (typeof testo === 'string' && testo) {
      try {
        return JSON.parse(testo) as DatiNotifica
      } catch {
        // non e' JSON: si prova il prossimo
      }
    }
  }
  return typeof d.type === 'string' ? (d as DatiNotifica) : null
}

if (Platform.OS === 'android') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const TaskManager = require('expo-task-manager') as typeof import('expo-task-manager')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Notifiche = require('expo-notifications') as typeof import('expo-notifications')
    TaskManager.defineTask<{ data?: unknown }>(COMPITO_CHIAMATA, async ({ data, error }) => {
      if (error) {
        segnalaErrore(error, 'notifica di chiamata')
        return
      }
      const dati = leggiDati((data as { data?: unknown } | undefined)?.data)
      const letta = chatLetta(dati)
      if (letta) {
        await suChatLetta(letta).catch((e: unknown) => segnalaErrore(e, 'chat letta altrove'))
        return
      }
      if (!dati || (dati.type !== 'voipai_call' && dati.type !== 'voipai_cancel')) {
        return
      }
      try {
        if (await avviaDaSalvato()) {
          await telefono.suNotifica(dati)
        }
      } catch (e) {
        segnalaErrore(e, 'notifica di chiamata')
      }
    })
    Notifiche.registerTaskAsync(COMPITO_CHIAMATA).catch((e: unknown) => segnalaErrore(e, 'task delle chiamate'))
  } catch (e) {
    segnalaErrore(e, 'task delle chiamate')
  }
}
