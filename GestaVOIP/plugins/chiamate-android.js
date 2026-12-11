/**
 * Android: il servizio di chiamata di react-native-callkeep (ConnectionService
 * in modo «self-managed»), con cui Android tratta le chiamate di GestABLE come
 * telefonate: audio, Bluetooth, chiamate GSM che arrivano nel mezzo.
 *
 * Il servizio parte in primo piano con il tipo «phoneCall» quando squilla; il
 * microfono lo aggiunge il modulo gestable-nativo dopo la risposta. Non si usa
 * @config-plugins/react-native-callkeep: aggiunge permessi del telefono (stato,
 * numeri, chiamate dirette) che a un'app «self-managed» non servono.
 */

const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins')

const SERVIZIO = 'io.wazo.callkeep.VoiceConnectionService'

module.exports = function chiamateAndroid(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults)
    app.service = (app.service || []).filter((s) => s.$['android:name'] !== SERVIZIO)
    app.service.push({
      $: {
        'android:name': SERVIZIO,
        'android:label': 'GestABLE',
        'android:permission': 'android.permission.BIND_TELECOM_CONNECTION_SERVICE',
        'android:foregroundServiceType': 'phoneCall|microphone',
        'android:exported': 'true',
      },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.telecom.ConnectionService' } }] }],
    })
    return cfg
  })
}
