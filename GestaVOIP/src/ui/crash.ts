/**
 * Report degli errori e dei crash.
 *
 * - Expo Observe, su iPhone e Android: errori JS non gestiti (da soli), errori
 *   gestiti (segnalaErrore) e crash nativi (MetricKit su iOS). Si legge dal
 *   pannello di Expo e dal connettore Expo.
 * - Firebase Crashlytics, se il progetto Firebase c'e' (oggi solo Android).
 *
 * Un report che manca non deve mai far cadere una telefonata. Nei messaggi
 * niente numeri di telefono: le cifre lunghe si tolgono prima dell'invio.
 */

import Constants from 'expo-constants'
import * as Crypto from 'expo-crypto'
import { Observe } from 'expo-observe'

type ModuloCrashlytics = typeof import('@react-native-firebase/crashlytics')
type Istanza = ReturnType<ModuloCrashlytics['getCrashlytics']>

let modulo: ModuloCrashlytics | null | undefined
let istanza: Istanza | null = null

function crashlytics(): { m: ModuloCrashlytics; c: Istanza } | null {
  if (modulo === undefined) {
    modulo = null
    if (Constants.expoConfig?.extra?.firebase) {
      try {
        // Caricato solo se Firebase e' configurato: senza il file di
        // configurazione l'app nativa non ha il modulo inizializzato.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        modulo = require('@react-native-firebase/crashlytics') as ModuloCrashlytics
        istanza = modulo.getCrashlytics()
      } catch {
        modulo = null
      }
    }
  }
  return modulo && istanza ? { m: modulo, c: istanza } : null
}

/** Toglie numeri di telefono e simili (6 cifre o piu', anche con + e spazi). */
function senzaNumeri(testo: string) {
  return testo.replace(/\+?\d[\d\s().-]{4,}\d/g, '#')
}

export function segnalaErrore(e: unknown, dove: string) {
  const errore = e instanceof Error ? e : new Error(String(e))
  console.warn(`[GestABLE] ${dove}:`, errore.message)
  try {
    const perObserve = new Error(`${dove}: ${senzaNumeri(errore.message)}`)
    perObserve.name = errore.name
    // Lo stack resta com'e': ha solo posizioni nel codice e serve alle source map.
    perObserve.stack = errore.stack
    Observe.reportError(perObserve)
  } catch {
    // niente: il report e' un accessorio
  }
  try {
    const fb = crashlytics()
    if (fb) {
      fb.m.log(fb.c, dove)
      fb.m.recordError(fb.c, errore, dove)
    }
  } catch {
    // niente: il report e' un accessorio
  }
}

export function utenteCrash(id: string) {
  // Su Observe solo un'impronta: ne' il nome del database ne' l'utente in chiaro.
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, id)
    .then((h) => Observe.setGlobalAttributes({ 'gestable.utente': h.slice(0, 16) }))
    .catch(() => {})
  try {
    const fb = crashlytics()
    if (fb) {
      void fb.m.setUserId(fb.c, id)
    }
  } catch {
    // niente
  }
}
