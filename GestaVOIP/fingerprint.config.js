/**
 * Impronta del codice nativo per gli aggiornamenti OTA (runtimeVersion
 * "fingerprint" in app.config.js).
 *
 * Versione e numero di build non sono codice nativo: senza questa esclusione
 * ogni build nuova cambierebbe l'impronta e gli aggiornamenti pubblicati per
 * le build precedenti non arriverebbero piu'.
 *
 * Firebase per Android (google-services.json e plugins/firebase-android) c'e' solo dove c'e' il file
 * (in questa cartella, fuori da git; su EAS arriva con .easignore nella radice del repository). Non tocca
 * iOS, quindi resta fuori dall'impronta: altrimenti gli aggiornamenti iOS
 * pubblicati con il file presente non arriverebbero alle build iOS (fatte
 * senza). Le build Android si fanno sempre con Firebase.
 */

const PLUGIN_FUORI_IMPRONTA = ['./plugins/firebase-android']

function senzaFirebaseAndroid(testo) {
  const config = JSON.parse(testo)
  if (config.android) {
    delete config.android.googleServicesFile
  }
  // extra.firebase dice all'app se Firebase c'e': per l'impronta conta solo iOS.
  if (config.extra && 'firebase' in config.extra) {
    config.extra.firebase = !!(config.ios && config.ios.googleServicesFile)
  }
  if (Array.isArray(config.plugins)) {
    config.plugins = config.plugins.filter((p) => !PLUGIN_FUORI_IMPRONTA.includes(Array.isArray(p) ? p[0] : p))
  }
  // L'originale e' gia' ordinato: JSON.parse conserva l'ordine delle chiavi.
  return JSON.stringify(config)
}

/** @type {import('expo/fingerprint').Config} */
module.exports = {
  sourceSkips: ['ExpoConfigVersions'],
  // Il codice Swift delle azioni di Siri: lo copia nel progetto plugins/intenti-apple.js.
  // Lo stesso per l'estensione delle notifiche (plugins/notifiche-ios.js).
  extraSources: [
    { type: 'dir', filePath: 'plugins/intenti', reasons: ['plugins/intenti-apple'] },
    { type: 'dir', filePath: 'plugins/notifiche-ios', reasons: ['plugins/notifiche-ios'] },
  ],
  // .easignore decide solo cosa caricare su EAS (serve a portarci google-services.json).
  ignorePaths: ['plugins/firebase-android.js', '.easignore', '../.easignore'],
  fileHookTransform: (source, chunk) => {
    if (source.type === 'contents' && source.id === 'expoConfig' && typeof chunk === 'string') {
      return senzaFirebaseAndroid(chunk)
    }
    return chunk
  },
}
