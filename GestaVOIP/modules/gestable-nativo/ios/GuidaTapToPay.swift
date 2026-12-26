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
  /// Sempre sul thread principale: cerca da sola la schermata in primo piano.
  @MainActor
  static func mostra() async -> Bool {
    guard #available(iOS 18.0, *), PaymentCardReader.isSupported, let vc = schermataInAlto() else {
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

  @MainActor
  private static func schermataInAlto() -> UIViewController? {
    let scene = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .first { $0.activationState == .foregroundActive } ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
    var vc = scene?.windows.first { $0.isKeyWindow }?.rootViewController ?? scene?.windows.first?.rootViewController
    while let presentato = vc?.presentedViewController {
      vc = presentato
    }
    return vc
  }
}
