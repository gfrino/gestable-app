/**
 * CarPlay e Siri per GestABLE (iOS).
 *
 * - Siri «Chiama Mario con GestABLE» e i tocchi sulle chiamate nei Recenti del
 *   Telefono: INStartCallIntent, gestito dentro l'app (AppDelegate ->
 *   IntentiGestable del modulo gestable-nativo) e inoltrato a JS.
 * - CarPlay (app di comunicazione): scena CarPlay nel manifest delle scene e
 *   CarPlaySceneDelegate nel target dell'app, che collega i template
 *   (CarPlayPonte) e avvia il JavaScript senza finestra ("GestableAuto", vedi
 *   index.ts), cosi' funziona anche con l'app chiusa e il telefono bloccato.
 * - Entitlement com.apple.developer.carplay-communication: lo concede Apple su
 *   richiesta (store/carplay-entitlement-request.md). Finche' non e' sull'App
 *   ID la firma fallirebbe: si aggiunge solo con CARPLAY_ENTITLED=1 (eas.json
 *   dopo l'approvazione, o per il simulatore).
 *
 * La scena CarPlay si aggiunge al manifest; ./plugins/ciclo-scene-ios scrive solo
 * quella del telefono e tiene le altre.
 */

const fs = require('fs')
const path = require('path')
const {
  IOSConfig,
  withAppDelegate,
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} = require('expo/config-plugins')

const CARPLAY = 'com.apple.developer.carplay-communication'

const DELEGATO_AUTO = `import CarPlay
internal import EXUpdates
internal import Expo
internal import GestableNativo
import React

/// Scena CarPlay di GestABLE (generata da plugins/carplay-siri.js).
@objc(CarPlaySceneDelegate)
class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
  /// Superficie React Native senza finestra che manda all'auto recenti e frequenti.
  private static var radiceAuto: UIView?

  func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didConnect interfaceController: CPInterfaceController
  ) {
    CarPlayPonte.shared.collega(interfaceController, scena: templateApplicationScene)
    Self.avviaJavaScript()
  }

  func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didDisconnectInterfaceController interfaceController: CPInterfaceController
  ) {
    CarPlayPonte.shared.scollega()
    Self.radiceAuto = nil
  }

  /// Avvia (o riusa) il runtime JS dell'app e monta il componente "GestableAuto".
  ///
  /// Con il telefono chiuso e' CarPlay ad avviare l'app. Se expo-updates non e' ancora partito,
  /// il suo gestore monterebbe una vista provvisoria e poi la sostituirebbe nella finestra del
  /// telefono, che non c'e': fatalError("Cannot find the current window.") e l'app si chiude
  /// (GestaVOIP 1.5.0 build 16). Qui lo avviamo noi, senza delegato, e montiamo la vista quando
  /// il JavaScript da usare e' pronto: expo-updates allora la crea subito, senza finestre.
  private static func avviaJavaScript(tentativo: Int = 0) {
    guard radiceAuto == nil,
      let provider = UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider,
      let factory = provider.reactNativeFactory
    else { return }
    AppController.initializeWithoutStarting()
    let aggiornamenti = AppController.sharedInstance
    if aggiornamenti.isActiveController {
      if !aggiornamenti.isStarted && !ChiamateVoip.finestraCollegata() {
        aggiornamenti.start()
      }
      if aggiornamenti.launchAssetUrl() == nil {
        // Di solito pochi decimi di secondo (fallbackToCacheTimeout 0). Dopo 15 secondi si
        // rinuncia: CarPlay resta su «Caricamento» finche' l'auto non si ricollega.
        if tentativo < 60 {
          DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
            avviaJavaScript(tentativo: tentativo + 1)
          }
        }
        return
      }
    }
    radiceAuto = ChiamateVoip.vistaSenzaFinestra(factory, modulo: "GestableAuto")
  }
}
`

/**
 * Frasi d'esempio di Siri (AppIntentVocabulary.plist per lingua): senza quella
 * inglese App Store Connect segnala ITMS-90626 a ogni caricamento.
 */
const FRASI_SIRI = {
  en: ['Call Mario Rossi with GestABLE', 'Call the office with GestABLE'],
  it: ['Chiama Mario Rossi con GestABLE', "Chiama l'ufficio con GestABLE"],
}

function vocabolario(frasi) {
  const esempi = frasi.map((f) => `        <string>${f.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</string>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>IntentPhrases</key>
  <array>
    <dict>
      <key>IntentName</key>
      <string>INStartCallIntent</string>
      <key>IntentExamples</key>
      <array>
${esempi}
      </array>
    </dict>
  </array>
</dict>
</plist>
`
}

const GESTORE_SIRI = `
  // Siri: «Chiama ... con GestABLE» (plugins/carplay-siri.js).
  @objc func application(_ application: UIApplication, handlerFor intent: INIntent) -> Any? {
    return IntentiGestable.gestore(per: intent)
  }
`

function conInfoPlist(config) {
  return withInfoPlist(config, (cfg) => {
    const p = cfg.modResults
    // La scena CarPlay si dichiara solo con l'entitlement (stessa condizione di conEntitlement).
    if (process.env.CARPLAY_ENTITLED === '1') {
      const manifest = p.UIApplicationSceneManifest || { UIApplicationSupportsMultipleScenes: false, UISceneConfigurations: {} }
      manifest.UISceneConfigurations = {
        ...manifest.UISceneConfigurations,
        CPTemplateApplicationSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'CarPlay',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).CarPlaySceneDelegate',
          },
        ],
      }
      p.UIApplicationSceneManifest = manifest
    }
    p.NSUserActivityTypes = [...new Set([...(p.NSUserActivityTypes || []), 'INStartCallIntent'])]
    p.INIntentsSupported = [...new Set([...(p.INIntentsSupported || []), 'INStartCallIntent'])]
    p.NSSiriUsageDescription =
      p.NSSiriUsageDescription || 'Con Siri puoi chiamare i tuoi contatti con il numero dell’ufficio, anche in auto.'
    return cfg
  })
}

function conEntitlement(config) {
  return withEntitlementsPlist(config, (cfg) => {
    cfg.modResults['com.apple.developer.siri'] = true
    if (process.env.CARPLAY_ENTITLED === '1') {
      cfg.modResults[CARPLAY] = true
    } else {
      delete cfg.modResults[CARPLAY]
    }
    return cfg
  })
}

function conAppDelegate(config) {
  return withAppDelegate(config, (cfg) => {
    let codice = cfg.modResults.contents
    if (cfg.modResults.language !== 'swift' || codice.includes('IntentiGestable')) {
      return cfg
    }
    if (!codice.includes('  // Linking API')) {
      throw new Error('carplay-siri: AppDelegate diverso da quello atteso, controllare il plugin.')
    }
    codice = codice.replace('internal import Expo\n', 'internal import Expo\ninternal import GestableNativo\nimport Intents\n')
    codice = codice.replace('  // Linking API', `${GESTORE_SIRI.trimStart().replace(/^/, '  ')}\n  // Linking API`)
    cfg.modResults.contents = codice
    return cfg
  })
}

function conFile(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const nome = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot)
      await fs.promises.writeFile(path.join(cfg.modRequest.platformProjectRoot, nome, 'CarPlaySceneDelegate.swift'), DELEGATO_AUTO)
      for (const [lingua, frasi] of Object.entries(FRASI_SIRI)) {
        const cartella = path.join(cfg.modRequest.platformProjectRoot, nome, 'Supporting', `${lingua}.lproj`)
        await fs.promises.mkdir(cartella, { recursive: true })
        await fs.promises.writeFile(path.join(cartella, 'AppIntentVocabulary.plist'), vocabolario(frasi))
      }
      return cfg
    },
  ])
}

function conProgetto(config) {
  return withXcodeProject(config, (cfg) => {
    const progetto = cfg.modResults
    const nome = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot)
    const percorso = `${nome}/CarPlaySceneDelegate.swift`
    if (!progetto.hasFile(percorso)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath: percorso, groupName: nome, project: progetto })
    }
    // Come fa Expo per le traduzioni di Info.plist (Locales.js): gruppo «<lingua>.lproj»,
    // percorso relativo a Supporting.
    for (const lingua of Object.keys(FRASI_SIRI)) {
      const gruppo = `${nome}/Supporting/${lingua}.lproj`
      const nodo = IOSConfig.XcodeUtils.ensureGroupRecursively(progetto, gruppo)
      if (!nodo?.children.some(({ comment }) => comment === 'AppIntentVocabulary.plist')) {
        IOSConfig.XcodeUtils.addResourceFileToGroup({
          filepath: `${lingua}.lproj/AppIntentVocabulary.plist`,
          groupName: gruppo,
          project: progetto,
          isBuildFile: true,
        })
      }
    }
    return cfg
  })
}

module.exports = function carplaySiri(config) {
  return conProgetto(conFile(conAppDelegate(conEntitlement(conInfoPlist(config)))))
}
