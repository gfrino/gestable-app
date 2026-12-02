/**
 * Apre un indirizzo nelle mappe: su iPhone in Google Maps se e' installato
 * (comgooglemaps:// e' fra gli LSApplicationQueriesSchemes di app.config.js),
 * altrimenti in Mappe di Apple; su Android con geo:, che apre Google Maps.
 */

import { Linking, Platform } from 'react-native'

export async function apriMappa(indirizzo: string): Promise<void> {
  const q = encodeURIComponent(indirizzo.trim())
  if (!q) {
    return
  }
  if (Platform.OS === 'android') {
    await Linking.openURL(`geo:0,0?q=${q}`).catch(() => undefined)
    return
  }
  const google = `comgooglemaps://?q=${q}`
  if (await Linking.canOpenURL(google).catch(() => false)) {
    await Linking.openURL(google).catch(() => undefined)
    return
  }
  await Linking.openURL(`http://maps.apple.com/?q=${q}`).catch(() => undefined)
}
