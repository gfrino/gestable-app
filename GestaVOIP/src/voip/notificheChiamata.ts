/**
 * Android: le notifiche di chiamata arrivano da Expo (FCM, priorita' alta, solo
 * dati). Qui il token Expo da dare a Odoo e il permesso delle notifiche; il
 * task che le riceve, anche ad app chiusa, e' in compitoChiamata.ts.
 *
 * Su iPhone le chiamate arrivano con PushKit (ChiamateVoip.swift): niente da fare qui.
 */

import Constants from 'expo-constants'
import { Platform } from 'react-native'
import { segnalaErrore } from '../ui/crash'

type ModuloNotifiche = typeof import('expo-notifications')

function notifiche(): ModuloNotifiche | null {
  if (Platform.OS !== 'android') {
    return null
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as ModuloNotifiche
  } catch {
    return null
  }
}

/**
 * Token Expo di questo telefono (ExponentPushToken[...]); null senza rete.
 * `chiedi`: con l'app davanti si chiede anche il permesso delle notifiche.
 */
export async function tokenExpo(chiedi: boolean): Promise<string | null> {
  const N = notifiche()
  if (!N) {
    return null
  }
  try {
    let p = await N.getPermissionsAsync()
    if (chiedi && !p.granted && p.canAskAgain) {
      // Android 13+: senza il permesso delle notifiche la chiamata non si vede.
      p = await N.requestPermissionsAsync()
    }
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId
    const t = await N.getExpoPushTokenAsync(projectId ? { projectId } : undefined)
    return t.data || null
  } catch (e) {
    segnalaErrore(e, 'token Expo delle chiamate')
    return null
  }
}
