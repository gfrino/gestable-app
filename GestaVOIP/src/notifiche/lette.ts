/**
 * Chat lette altrove: la loro notifica sparisce anche dal telefono.
 *
 * Quando una chat si legge in Odoo sul computer (o su un altro telefono) il server
 * (tw_gestable_mobile 1.8) manda una notifica silenziosa di soli dati:
 * {"type":"gestable_read","res_id":<chat>,"message_id":<fin dove>,"title":<titolo delle sue notifiche>}.
 * Android la consegna al task di compitoChiamata.ts, iPhone a quello qui sotto (iOS puo'
 * ritardarla o saltarla: percio' si controlla anche quando si torna nell'app).
 */

import { requireOptionalNativeModule } from 'expo'
import { Platform } from 'react-native'
import { callKw } from '../odoo/client'
import { segnalaErrore } from '../ui/crash'
import { avvisaAscoltatori, type DatiNotifica } from './push'

type ModuloNotifiche = typeof import('expo-notifications')

const COMPITO_LETTE = 'gestable-lette'

export type ChatLetta = { type: 'gestable_read'; res_id: number; message_id: number; title?: string }

function carica(): ModuloNotifiche | null {
  if (!requireOptionalNativeModule('ExpoPushTokenManager')) {
    return null
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as ModuloNotifiche
  } catch {
    return null
  }
}

/** I dati della notifica silenziosa, se e' una chat letta altrove. */
export function chatLetta(grezzi: unknown): ChatLetta | null {
  const d = (grezzi || {}) as Partial<ChatLetta>
  return d.type === 'gestable_read' && Number(d.res_id) > 0 && Number(d.message_id) > 0
    ? { type: d.type, res_id: Number(d.res_id), message_id: Number(d.message_id), title: d.title }
    : null
}

/** Toglie dal telefono le notifiche di una chat, fino al messaggio dato. */
export async function togliNotificheChat(canale: number, ultimo: number, titolo?: string): Promise<void> {
  const N = carica()
  if (!N) {
    return
  }
  const presenti = await N.getPresentedNotificationsAsync()
  const via = presenti.filter((n) => {
    const d = (n.request.content.data || {}) as DatiNotifica
    if (d.model) {
      return d.model === 'discuss.channel' && d.res_id === canale && (d.message_id || 0) <= ultimo
    }
    // Android, app chiusa: la notifica la mostra il sistema e i dati non si leggono, resta il titolo.
    return Platform.OS === 'android' && !!titolo && n.request.content.title === titolo
  })
  await Promise.all(via.map((n) => N.dismissNotificationAsync(n.request.identifier)))
}

/** La chat e' stata letta altrove: via le sue notifiche, e l'elenco aperto si aggiorna. */
export async function suChatLetta(c: ChatLetta): Promise<void> {
  avvisaAscoltatori({ type: c.type })
  await togliNotificheChat(c.res_id, c.message_id, c.title)
}

/** Tornando nell'app: via le notifiche delle chat gia' lette (se quella silenziosa non e' arrivata). */
export async function pulisciNotificheLette(server: string): Promise<void> {
  const N = carica()
  if (!N) {
    return
  }
  const presenti = await N.getPresentedNotificationsAsync()
  const chat = new Set(
    presenti
      .map((n) => (n.request.content.data || {}) as DatiNotifica)
      .filter((d) => d.model === 'discuss.channel' && !!d.res_id)
      .map((d) => d.res_id as number),
  )
  if (!chat.size) {
    return
  }
  const righe = await callKw<{ channel_id: [number, string] | false; seen_message_id: [number, string] | false }[]>(
    server,
    'discuss.channel.member',
    'search_read',
    [],
    { domain: [['is_self', '=', true], ['channel_id', 'in', [...chat]]], fields: ['channel_id', 'seen_message_id'] },
  )
  for (const r of righe) {
    if (r.channel_id && r.seen_message_id) {
      await togliNotificheChat(r.channel_id[0], r.seen_message_id[0])
    }
  }
}

if (Platform.OS === 'ios') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const TaskManager = require('expo-task-manager') as typeof import('expo-task-manager')
    const N = carica()
    if (N) {
      TaskManager.defineTask<{ data?: { dataString?: string } }>(COMPITO_LETTE, async ({ data }) => {
        try {
          const letta = chatLetta(JSON.parse(data?.data?.dataString || '{}'))
          if (letta) {
            await suChatLetta(letta)
          }
        } catch (e) {
          segnalaErrore(e, 'chat letta altrove')
        }
      })
      N.registerTaskAsync(COMPITO_LETTE).catch((e: unknown) => segnalaErrore(e, 'task delle chat lette'))
    }
  } catch (e) {
    segnalaErrore(e, 'task delle chat lette')
  }
}
