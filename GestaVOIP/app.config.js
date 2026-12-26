/**
 * Configurazione di GestABLE (prima GestaVOIP: identificativo, schema e progetto EAS restano quelli).
 *
 * Permessi e capacita' native si dichiarano QUI: `ios/` e `android/` vengono
 * rigenerati da `expo prebuild` e ogni modifica fatta a mano andrebbe persa.
 * Finche' l'identificativo e l'insieme dei permessi non cambiano, iOS e
 * Android ricordano i permessi concessi attraverso gli aggiornamenti.
 */

const fs = require('fs')
const path = require('path')

// Non cambiare mai: e' l'identita' con cui iOS e Android ricordano i
// permessi, e con cui sono emessi il certificato VoIP e il progetto Firebase.
const IDENTIFICATIVO = 'com.ticinoweb.gestavoip'

// I file di Firebase arrivano dal progetto Firebase e non stanno nel repo
// (che e' pubblico). Senza, l'app si compila lo stesso: le chiamate in uscita
// funzionano, mancano solo le notifiche di chiamata su Android (Expo usa FCM)
// e i report dei crash.
// google-services.json sta in questa cartella (fuori da git, copia in
// ~/.config/gestavoip/) e arriva su EAS grazie a ../.easignore (radice del repository): stesso file in
// locale e nella build, quindi la stessa impronta OTA.
const esiste = (file) => fs.existsSync(path.join(__dirname, file))
// Una build iOS su EAS lo ignora: su iOS Firebase non c'e' (vedi plugins/firebase-android.js).
const buildIos = process.env.EAS_BUILD_PLATFORM === 'ios'
const fileAndroid = !buildIos && esiste('google-services.json') ? './google-services.json' : ''
const firebaseAndroid = !!fileAndroid
const firebaseIos = esiste('GoogleService-Info.plist')
const firebase = firebaseAndroid || firebaseIos

// "production" per TestFlight e App Store: con "development" il token VoIP
// finisce nella sandbox di Apple e le chiamate in arrivo non arrivano, senza
// nessun errore da nessuna parte. Le build di sviluppo lo sovrascrivono.
// Odoo lo sa dal telefono (apns_env in /ai_telemarketing/mobile/call_device).
const APS = process.env.GESTAVOIP_APS_ENV || 'production'

// Progetto EAS @ticinoweb/gestavoip: build, invio agli store e aggiornamenti OTA.
const PROGETTO_EAS = '50258e2e-5fcb-4605-8ca9-20e39875236d'

const MICROFONO = 'GestABLE usa il microfono per le telefonate.'

module.exports = {
  expo: {
    name: 'GestABLE',
    slug: 'gestavoip',
    owner: 'ticinoweb',
    scheme: 'gestavoip',
    version: '2.3.2',
    orientation: 'portrait',

    // Aggiornamenti OTA (EAS Update): il JavaScript nuovo arriva senza una
    // build. La versione del runtime e' l'impronta del codice nativo: un
    // aggiornamento va solo alle build con lo stesso nativo, e ogni modifica
    // nativa (librerie, permessi, plugin, SDK) chiede una build nuova.
    runtimeVersion: { policy: 'fingerprint' },
    updates: {
      url: `https://u.expo.dev/${PROGETTO_EAS}`,
      // All'avvio non si aspetta: parte la versione gia' scaricata, quella
      // nuova si scarica dietro e vale dall'avvio successivo (prima si
      // aspettavano fino a 3 secondi a ogni apertura).
      fallbackToCacheTimeout: 0,
    },
    icon: './assets/icona-gestable.png',
    userInterfaceStyle: 'automatic',

    ios: {
      bundleIdentifier: IDENTIFICATIVO,
      buildNumber: '30',
      // La «G» di GestABLE: chiara, scura (sfondo del sistema) e tinta.
      icon: {
        light: './assets/icona-gestable.png',
        dark: './assets/icona-gestable-scura.png',
        tinted: './assets/icona-gestable-tinta.png',
      },
      supportsTablet: false,
      ...(firebaseIos ? { googleServicesFile: './GoogleService-Info.plist' } : {}),
      infoPlist: {
        NSMicrophoneUsageDescription: MICROFONO,
        NSCameraUsageDescription: 'GestABLE usa la fotocamera per scansionare gli scontrini delle spese.',
        // Senza queste modalita' la chiamata si interrompe appena l'app va in
        // secondo piano o lo schermo si spegne.
        UIBackgroundModes: ['audio', 'voip', 'remote-notification'],
        ITSAppUsesNonExemptEncryption: false,
        // Indirizzi dei contatti e degli appuntamenti in Google Maps, se c'e' (app e CarPlay).
        LSApplicationQueriesSchemes: ['comgooglemaps'],
      },
      entitlements: {
        // PushKit: il canale che sveglia l'app chiusa per una chiamata.
        'aps-environment': APS,
        // Tap to Pay su iPhone (Stripe Terminal): Apple l'ha concesso il 16.12.2026 solo per lo
        // sviluppo; i profili App Store non lo includono finche' Apple non concede la distribuzione.
        // Fino ad allora solo con TAP_TO_PAY=1 (build di sviluppo), altrimenti la build store fallisce.
        ...(process.env.TAP_TO_PAY === '1' ? { 'com.apple.developer.proximity-reader.payment.acceptance': true } : {}),
      },
    },

    android: {
      package: IDENTIFICATIVO,
      versionCode: 12,
      ...(firebaseAndroid ? { googleServicesFile: fileAndroid } : {}),
      adaptiveIcon: {
        backgroundColor: '#FFFFFF',
        foregroundImage: './assets/android-g-primo-piano.png',
        backgroundImage: './assets/android-g-sfondo.png',
        monochromeImage: './assets/android-g-monocromo.png',
      },
      permissions: [
        // Chiamate SIP (WebRTC verso Asterisk).
        'android.permission.INTERNET',
        'android.permission.ACCESS_NETWORK_STATE',
        'android.permission.RECORD_AUDIO',
        'android.permission.MODIFY_AUDIO_SETTINGS',
        // Le chiamate di GestABLE sono telefonate per Android (ConnectionService «self-managed»).
        'android.permission.MANAGE_OWN_CALLS',
        // Android 13+: senza, la notifica della chiamata in arrivo non compare.
        'android.permission.POST_NOTIFICATIONS',
        // Android 12+: auricolari e vivavoce Bluetooth durante la chiamata.
        'android.permission.BLUETOOTH_CONNECT',
        'android.permission.FOREGROUND_SERVICE',
        'android.permission.FOREGROUND_SERVICE_MICROPHONE',
        'android.permission.FOREGROUND_SERVICE_PHONE_CALL',
        'android.permission.WAKE_LOCK',
        // Schermata di chiamata a tutto schermo con il telefono bloccato.
        'android.permission.USE_FULL_SCREEN_INTENT',
      ],
      // react-native-callkeep li dichiara per il modo «gestito», che qui non si usa:
      // GestABLE non legge lo stato del telefono e non fa chiamate con la SIM.
      blockedPermissions: [
        'android.permission.CALL_PHONE',
        'android.permission.READ_PHONE_STATE',
        'android.permission.READ_PHONE_NUMBERS',
      ],
      predictiveBackGestureEnabled: false,
    },

    plugins: [
      'expo-router',
      'expo-secure-store',
      // Stripe Terminal: incasso con carta sui preventivi. iPad: lettore Stripe
      // Bluetooth; iPhone: Tap to Pay, che vuole anche l'entitlement Apple
      // com.apple.developer.proximity-reader.payment.acceptance (vedi entitlements sopra).
      [
        '@stripe/stripe-terminal-react-native',
        {
          // Obbligatorio: senza bluetooth-central in UIBackgroundModes lo SDK Stripe
          // chiude l'app (abort) appena cerca un lettore, anche quello simulato.
          bluetoothBackgroundMode: true,
          locationWhenInUsePermission: 'GestABLE usa la posizione solo durante un incasso con carta, come chiede Stripe.',
          bluetoothPeripheralPermission: 'GestABLE si collega al lettore di carte Stripe via Bluetooth.',
          bluetoothAlwaysUsagePermission: 'GestABLE si collega al lettore di carte Stripe via Bluetooth.',
          tapToPayCheck: true,
          // Android: lo SDK Stripe vuole TerminalApplicationDelegate.onCreate nell'Application.
          // Solo fuori dalle build iOS: cosi' l'impronta iOS (OTA) resta quella della build 26
          // (per un OTA iOS: EAS_BUILD_PLATFORM=ios).
          ...(buildIos ? {} : { appDelegate: true }),
        },
      ],
      [
        'expo-build-properties',
        {
          // React Native Firebase 27 vuole i framework dinamici: "static" fa
          // fallire pod install. Le versioni minime di iOS (16.4) e Android
          // le decide la SDK 57 di Expo.
          ios: { useFrameworks: 'dynamic' },
          // Android: lo SDK Stripe Terminal 6 e' compilato con Kotlin 2.3 (il default
          // di Expo 57 legge solo i metadati fino a 2.1). Solo fuori dalle build iOS,
          // cosi' l'impronta iOS resta quella della build 26.
          ...(buildIos ? {} : { android: { kotlinVersion: '2.3.20', minSdkVersion: 26 } }),
        },
      ],
      ...(buildIos ? [] : [['./plugins/kotlin-android', { version: '2.3.20' }]]),
      // Firebase: su Android per le notifiche di chiamata (FCM, via Expo) e i crash; su iOS
      // solo se un giorno ci sara' anche GoogleService-Info.plist.
      ...(firebaseIos ? ['@react-native-firebase/app'] : []),
      ...(firebaseAndroid ? ['./plugins/firebase-android'] : []),
      // iOS 27 vuole le scene: senza, l'app si chiude all'avvio.
      './plugins/ciclo-scene-ios',
      // Siri, Recenti di iOS e CarPlay (dopo ciclo-scene-ios, che riscrive il manifest delle scene).
      './plugins/carplay-siri',
      // Siri, Apple Intelligence e Comandi rapidi: chiamate, agenda, contatti, Mappe, chat (iOS 18+).
      './plugins/intenti-apple',
      // Chiamate SIP: PushKit e CallKit su iPhone (anche ad app chiusa), servizio di chiamata su Android.
      './plugins/chiamate-voip-ios',
      './plugins/chiamate-android',
      // iPhone: notifiche dei messaggi (modulo tw_gestable_mobile). Android: notifiche
      // di chiamata (Expo, solo dati, task src/voip/compitoChiamata.ts).
      ['expo-notifications', { mode: APS }],
      // iPhone: il logo del modulo (WhatsApp, calendario...) a destra della notifica.
      './plugins/notifiche-ios',
      // Avvio: la «G» al centro; in app si ingrandisce fino a scoprire la prima schermata (ui/Apertura.tsx).
      [
        'expo-splash-screen',
        {
          image: './assets/splash-g.png',
          imageWidth: 120,
          resizeMode: 'contain',
          backgroundColor: '#F6F7FB',
          dark: { image: './assets/splash-g.png', backgroundColor: '#0E1018' },
        },
      ],
    ],

    experiments: { typedRoutes: true },

    extra: {
      firebase,
      // Ambiente APNs del token VoIP, per Odoo: sandbox nelle build di sviluppo.
      apnsEnv: APS === 'development' ? 'sandbox' : 'production',
      // Progetto EAS @ticinoweb/gestavoip (organizzazione ticinoweb, login @gfrino).
      eas: { projectId: PROGETTO_EAS },
    },
  },
}
