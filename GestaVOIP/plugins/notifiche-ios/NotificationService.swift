import CoreGraphics
import UserNotifications

/// Notifiche dei messaggi con il logo del modulo da cui arrivano (WhatsApp, calendario, helpdesk...).
///
/// iOS non lascia toccare l'icona dell'app: il logo e' un'immagine allegata, a destra. Il server mette
/// solo «mutable-content»; il modulo si ricava dai dati della notifica (moduli.json, lo stesso di
/// Android) e i loghi sono qui dentro: niente rete. Se qualcosa non va, la notifica esce com'e'.
class NotificationService: UNNotificationServiceExtension {
  private var consegna: ((UNNotificationContent) -> Void)?
  private var originale: UNNotificationContent?

  override func didReceive(
    _ request: UNNotificationRequest,
    withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
  ) {
    consegna = contentHandler
    originale = request.content
    if let contenuto = request.content.mutableCopy() as? UNMutableNotificationContent,
      contenuto.attachments.isEmpty,
      let modulo = Self.modulo(request.content.userInfo),
      let logo = Self.logo(modulo)
    {
      contenuto.attachments = [logo]
      contentHandler(contenuto)
    } else {
      contentHandler(request.content)
    }
    consegna = nil
  }

  override func serviceExtensionTimeWillExpire() {
    if let consegna, let originale {
      consegna(originale)
    }
  }

  /// Expo mette i dati di Odoo in «body».
  static func modulo(_ userInfo: [AnyHashable: Any]) -> String? {
    guard let dati = userInfo["body"] as? [String: Any],
      let url = Bundle.main.url(forResource: "moduli", withExtension: "json"),
      let letto = try? Data(contentsOf: url),
      let tabella = (try? JSONSerialization.jsonObject(with: letto)) as? [String: [String: String]]
    else { return nil }
    if dati["channel_type"] as? String == "whatsapp" {
      return "whatsapp"
    }
    if let tipo = dati["kind"] as? String, let nome = tabella["tipi"]?[tipo] {
      return nome
    }
    return (dati["model"] as? String).flatMap { tabella["modelli"]?[$0] }
  }

  /// Le immagini sono una striscia trasparente 8:1 con il logo al centro, piccolo: a destra della notifica
  /// si vede solo il quadrato centrale, tenendola premuta una striscia bassa invece di un logo enorme
  /// (scripts/genera-loghi-notifiche-ios.py).
  static func logo(_ modulo: String) -> UNNotificationAttachment? {
    guard let origine = Bundle.main.url(forResource: "modulo-\(modulo)", withExtension: "png") else { return nil }
    // iOS sposta il file allegato: si allega una copia.
    let copia = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).png")
    do {
      try FileManager.default.copyItem(at: origine, to: copia)
      let ritaglio = CGRect(x: 0.4375, y: 0, width: 0.125, height: 1).dictionaryRepresentation
      return try UNNotificationAttachment(
        identifier: "modulo",
        url: copia,
        options: [UNNotificationAttachmentOptionsThumbnailClippingRectKey: ritaglio]
      )
    } catch {
      return nil
    }
  }
}
