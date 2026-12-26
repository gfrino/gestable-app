/**
 * Chiamate in arrivo su iPhone con l'app chiusa (Asterisk, vedi docs/MOBILE_SIP.md di VOIP AI).
 *
 * Il centralino manda una notifica VoIP di Apple (PushKit, topic
 * com.ticinoweb.gestavoip.voip) con chi chiama e il numero della chiamata
 * (call_id). iOS obbliga a mostrare SUBITO la chiamata con CallKit, dentro
 * didReceiveIncomingPush e prima di tornare: anche per un annullamento o una
 * chiamata gia' scaduta, altrimenti dopo poche volte smette di consegnare le
 * notifiche all'app. Per questo lo fa il codice nativo, non il JavaScript.
 *
 * Il plugin aggiunge al target dell'app ChiamateVoip.swift e lo avvia
 * dall'AppDelegate:
 * - CallKit (react-native-callkeep) configurato prima del JavaScript;
 * - PushKit: il token VoIP va in UserDefaults e a JS (modulo gestable-nativo,
 *   tokenVoip / onTokenVoip), che lo manda a Odoo (/mobile/call_device);
 * - alla notifica: la chiamata si mostra con un UUID ricavato dal call_id
 *   (stessa formula in src/voip/sistema.ts), cosi' notifica e INVITE SIP della
 *   stessa chiamata non fanno mai due schermate; poi parte il JavaScript, anche
 *   senza finestra (telefono bloccato), che si registra su Asterisk.
 *
 * Il JavaScript si avvia come fa CarPlay (plugins/carplay-siri.js): una vista
 * React Native senza finestra, componente "GestableChiamate" (index.ts).
 */

const fs = require('fs')
const path = require('path')
const { IOSConfig, withAppDelegate, withDangerousMod, withXcodeProject } = require('expo/config-plugins')

const NOME_FILE = 'ChiamateVoip.swift'

const CODICE = `import CallKit
import CryptoKit
import Foundation
import PushKit
import RNCallKeep
import React
import UIKit
internal import EXUpdates
internal import Expo

/// Notifiche VoIP di Apple e CallKit (generato da plugins/chiamate-voip-ios.js).
@objc(ChiamateVoip)
final class ChiamateVoip: NSObject, PKPushRegistryDelegate {
  static let shared = ChiamateVoip()

  /// Le stesse chiavi le legge il modulo gestable-nativo (tokenVoip, onTokenVoip).
  static let chiaveToken = "gestable.voip.token"
  static let avvisoToken = Notification.Name("GestableTokenVoip")
  /// Chiamata chiusa da un annullamento: il modulo gestable-nativo lo inoltra a JS (onChiamataChiusa).
  static let avvisoChiusa = Notification.Name("GestableChiamataChiusa")

  private var registro: PKPushRegistry?
  @MainActor private static var radice: UIView?

  /// Da application(_:didFinishLaunchingWithOptions:): anche quando e' la notifica ad avviare l'app.
  func avvia() {
    RNCallKeep.setup([
      "appName": "GestABLE",
      "supportsVideo": false,
      "maximumCallGroups": "1",
      "maximumCallsPerCallGroup": "1",
      "includesCallsInRecents": true,
      "handleType": "number",
      // Modalita' VoIP per la sessione audio che CallKeep imposta quando si risponde o si chiama
      // (senza, Default: chi ascolta sentiva la voce «strozzata»). Stesse impostazioni di
      // src/voip/sistema.ts (IOS), anche quando si risponde prima che parta il JavaScript.
      "audioSession": ["mode": "AVAudioSessionModeVoiceChat"],
    ])
    let r = PKPushRegistry(queue: .main)
    r.delegate = self
    r.desiredPushTypes = [.voIP]
    registro = r
  }

  // MARK: - Token

  func pushRegistry(_ registry: PKPushRegistry, didUpdate credentials: PKPushCredentials, for type: PKPushType) {
    guard type == .voIP else { return }
    let token = credentials.token.map { String(format: "%02x", $0) }.joined()
    UserDefaults.standard.set(token, forKey: Self.chiaveToken)
    NotificationCenter.default.post(name: Self.avvisoToken, object: nil, userInfo: ["token": token])
  }

  func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
    guard type == .voIP else { return }
    UserDefaults.standard.removeObject(forKey: Self.chiaveToken)
    NotificationCenter.default.post(name: Self.avvisoToken, object: nil, userInfo: ["token": ""])
  }

  // MARK: - Notifica di chiamata

  func pushRegistry(
    _ registry: PKPushRegistry,
    didReceiveIncomingPushWith payload: PKPushPayload,
    for type: PKPushType,
    completion: @escaping () -> Void
  ) {
    var dati: [String: Any] = [:]
    for (chiave, valore) in payload.dictionaryPayload {
      if let k = chiave as? String, k != "aps" { dati[k] = valore }
    }
    let tipo = dati["type"] as? String ?? ""
    let callId = Self.testo(dati["call_id"])
    let numero = Self.testo(dati["caller"])
    let nome = Self.testo(dati["caller_name"])
    let scadenza = (dati["expires"] as? NSNumber)?.doubleValue ?? Double(Self.testo(dati["expires"])) ?? 0
    let scaduta = scadenza > 0 && scadenza < Date().timeIntervalSince1970
    let uuid = Self.uuid(callId.isEmpty ? UUID().uuidString : callId)
    let esiste = Self.chiamata(uuid) != nil

    if tipo == "voipai_call" && !scaduta && !callId.isEmpty {
      RNCallKeep.reportNewIncomingCall(
        uuid, handle: numero.isEmpty ? "?" : numero, handleType: "number", hasVideo: false,
        localizedCallerName: nome.isEmpty ? numero : nome, supportsHolding: true, supportsDTMF: true,
        supportsGrouping: false, supportsUngrouping: false, fromPushKit: true, payload: dati,
        withCompletionHandler: completion)
      // PushKit consegna sulla coda principale (PKPushRegistry(queue: .main)).
      Task { @MainActor in Self.avviaJavaScript() }
      return
    }

    // Annullamento (risposto altrove, chi chiama ha riagganciato) o chiamata scaduta.
    // iOS vuole comunque una chiamata: con la stessa UUID di una chiamata che c'e' gia'
    // CallKit non mostra nulla; altrimenti la si mostra e la si chiude subito.
    // Risposta su questo telefono: l'annullamento arriva a tutti, qui si ignora.
    let daChiudere = !(esiste && RNCallKeep.isCallActive(uuid))
    // 4 = risposto altrove (CXCallEndedReason.answeredElsewhere), 2 = chi chiama ha chiuso.
    let motivo: Int32 = tipo == "voipai_cancel" ? 4 : 2
    RNCallKeep.reportNewIncomingCall(
      uuid, handle: numero.isEmpty ? "?" : numero, handleType: "number", hasVideo: false,
      localizedCallerName: nome.isEmpty ? numero : nome, supportsHolding: false, supportsDTMF: false,
      supportsGrouping: false, supportsUngrouping: false, fromPushKit: true, payload: dati,
      withCompletionHandler: {
        // Chiusa appena CallKit l'ha registrata, senza ritardo: prima squillava per un attimo.
        if daChiudere {
          RNCallKeep.endCall(withUUID: uuid, reason: motivo)
          // CallKeep non lo dice al JavaScript (nessuna azione dell'utente): lo inoltra gestable-nativo.
          NotificationCenter.default.post(name: Self.avvisoChiusa, object: nil, userInfo: ["uuid": uuid])
        }
        completion()
      })
  }

  // MARK: - Utilita'

  private static func testo(_ valore: Any?) -> String {
    if let s = valore as? String { return s }
    if let n = valore as? NSNumber { return n.stringValue }
    return ""
  }

  private static func chiamata(_ uuid: String) -> CXCall? {
    let cercata = UUID(uuidString: uuid)
    return CXCallObserver().calls.first { $0.uuid == cercata }
  }

  /// UUID della chiamata dal suo call_id: SHA-256 di "voipai:<call_id>", primi 16 byte,
  /// versione 5 e variante RFC 4122. Stessa formula in src/voip/sistema.ts (uuidChiamata).
  static func uuid(_ callId: String) -> String {
    var b = Array(SHA256.hash(data: Data("voipai:\\(callId)".utf8)).prefix(16))
    b[6] = (b[6] & 0x0f) | 0x50
    b[8] = (b[8] & 0x3f) | 0x80
    let h = b.map { String(format: "%02x", $0) }.joined()
    let i = h.startIndex
    func p(_ da: Int, _ a: Int) -> Substring { h[h.index(i, offsetBy: da)..<h.index(i, offsetBy: a)] }
    return "\\(p(0, 8))-\\(p(8, 12))-\\(p(12, 16))-\\(p(16, 20))-\\(p(20, 32))"
  }

  /// Avvia (o riusa) il JavaScript dell'app senza finestra: con il telefono bloccato iOS non
  /// apre nessuna scena, ma il JavaScript deve registrarsi su Asterisk per ricevere la
  /// chiamata. Come CarPlaySceneDelegate.avviaJavaScript (plugins/carplay-siri.js).
  @MainActor static func avviaJavaScript(tentativo: Int = 0) {
    guard radice == nil,
      let provider = UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider,
      let factory = provider.reactNativeFactory
    else { return }
    AppController.initializeWithoutStarting()
    let aggiornamenti = AppController.sharedInstance
    if aggiornamenti.isActiveController {
      if !aggiornamenti.isStarted && !finestraCollegata() {
        aggiornamenti.start()
      }
      if aggiornamenti.launchAssetUrl() == nil {
        if tentativo < 120 {
          DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
            avviaJavaScript(tentativo: tentativo + 1)
          }
        }
        return
      }
    }
    radice = vistaSenzaFinestra(factory, modulo: "GestableChiamate")
  }

  /// Vista React senza finestra, senza passare da customizeRootView: li' expo-splash-screen
  /// si sposta sull'ultima vista creata. Creata dopo la finestra dell'app, la schermata
  /// d'avvio della finestra non si toglieva piu' (app ferma sulla «G» dopo una chiamata).
  @MainActor static func vistaSenzaFinestra(_ factory: RCTReactNativeFactory, modulo: String) -> UIView {
    let configurazione = factory.rootViewFactory.value(forKey: "_configuration") as? RCTRootViewFactoryConfiguration
    let personalizza = configurazione?.customizeRootView
    configurazione?.customizeRootView = nil
    defer { configurazione?.customizeRootView = personalizza }
    return factory.rootViewFactory.view(withModuleName: modulo)
  }

  /// Una finestra dell'app e' gia' collegata: gli aggiornamenti li avvia Expo per lei. Avviarli
  /// da qui le farebbe aspettare per sempre (resterebbe sulla schermata d'avvio).
  @MainActor static func finestraCollegata() -> Bool {
    UIApplication.shared.connectedScenes.contains { $0 is UIWindowScene }
  }
}
`

const IMPORT_BRIDGE = '#import <React/RCTBridge.h>'

const AVVIO = '    ChiamateVoip.shared.avvia()\n'

function conAppDelegate(config) {
  return withAppDelegate(config, (cfg) => {
    let codice = cfg.modResults.contents
    if (cfg.modResults.language !== 'swift' || codice.includes('ChiamateVoip.shared.avvia()')) {
      return cfg
    }
    const ritorno = '    return super.application(application, didFinishLaunchingWithOptions: launchOptions)'
    if (!codice.includes(ritorno)) {
      throw new Error('chiamate-voip-ios: AppDelegate diverso da quello atteso, controllare il plugin.')
    }
    codice = codice.replace(
      ritorno,
      `    // Notifiche VoIP e CallKit prima di tutto: anche quando e' una chiamata ad avviare l'app.\n${AVVIO}\n${ritorno}`,
    )
    cfg.modResults.contents = codice
    return cfg
  })
}

function conFile(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const nome = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot)
      await fs.promises.writeFile(path.join(cfg.modRequest.platformProjectRoot, nome, NOME_FILE), CODICE)
      // Il modello di Expo usa RCTBridge in AppDelegate (sourceURL(for:)). Con React precompilato
      // «import React» non lo porta: prima lo rendeva visibile la libreria Twilio. Senza, la
      // build si ferma con «cannot find type 'RCTBridge' in scope».
      const ponte = path.join(cfg.modRequest.platformProjectRoot, nome, `${nome}-Bridging-Header.h`)
      if (fs.existsSync(ponte)) {
        const testo = await fs.promises.readFile(ponte, 'utf8')
        if (!testo.includes(IMPORT_BRIDGE)) {
          await fs.promises.writeFile(ponte, `${testo.replace(/\n*$/, '\n')}${IMPORT_BRIDGE}\n`)
        }
      }
      return cfg
    },
  ])
}

function conProgetto(config) {
  return withXcodeProject(config, (cfg) => {
    const progetto = cfg.modResults
    const nome = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot)
    const percorso = `${nome}/${NOME_FILE}`
    if (!progetto.hasFile(percorso)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath: percorso, groupName: nome, project: progetto })
    }
    // CallKit e PushKit sono framework di sistema: si collegano da soli con «import».
    return cfg
  })
}

module.exports = function chiamateVoipIos(config) {
  return conProgetto(conFile(conAppDelegate(config)))
}
