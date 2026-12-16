import ExpoModulesCore
import ProximityReader
import UIKit

/// Tap to Pay on iPhone: la guida ufficiale di Apple (ProximityReaderDiscovery, iOS 18+),
/// richiesta da Apple dopo l'accettazione dei termini e raggiungibile dalle Impostazioni.
enum GuidaTapToPay {
  static var disponibile: Bool {
    if #available(iOS 18.0, *) {
      return PaymentCardReader.isSupported
    }
    return false
  }

  /// true se la guida si e' aperta; false se non c'e' (iOS vecchio, telefono non adatto): l'app mostra la sua.
  @MainActor
  static func mostra(da vc: UIViewController?) async -> Bool {
    guard #available(iOS 18.0, *), PaymentCardReader.isSupported, let vc else {
      return false
    }
    do {
      let guida = ProximityReaderDiscovery()
      let contenuto = try await guida.content(for: .payment(.howToTap))
      try await guida.presentContent(contenuto, from: vc)
      return true
    } catch {
      return false
    }
  }
}
