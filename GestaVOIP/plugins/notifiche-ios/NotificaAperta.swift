import UIKit
import UserNotifications
import UserNotificationsUI

/// Notifica tenuta premuta: una fascia bassa con il logo del modulo a destra, sotto l'ora. Senza, iOS
/// mostrerebbe l'immagine allegata a tutta larghezza. Titolo e testo li mette iOS, sotto la fascia.
class NotificaAperta: UIViewController, UNNotificationContentExtension {
  private static let lato: CGFloat = 48
  private let logo = UIImageView()

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .clear
    preferredContentSize = CGSize(width: view.bounds.width, height: Self.lato)
    logo.contentMode = .scaleAspectFit
    view.addSubview(logo)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    // Il centro dell'ora, che sta a destra nell'intestazione della notifica.
    let centro = view.bounds.width * 0.9225
    logo.frame = CGRect(x: centro - Self.lato / 2, y: 0, width: Self.lato, height: Self.lato)
  }

  func didReceive(_ notification: UNNotification) {
    guard let allegato = notification.request.content.attachments.first(where: { $0.identifier == "modulo" })
    else { return }
    let permesso = allegato.url.startAccessingSecurityScopedResource()
    defer {
      if permesso {
        allegato.url.stopAccessingSecurityScopedResource()
      }
    }
    if let dati = try? Data(contentsOf: allegato.url) {
      logo.image = UIImage(data: dati)
    }
  }
}
