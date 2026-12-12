import AppIntents

// Le frasi per Siri, pronte senza configurare niente (al massimo 10 per app).
// Ogni frase contiene il nome dell'app. Le frasi italiane sono in
// it.lproj/AppShortcuts.strings: le chiavi sono queste frasi inglesi.
// Le frasi sono un contratto con gli utenti: aggiungere va bene, cambiarle no.

@available(iOS 18.0, *)
struct ScorciatoieGestable: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: ChiamaContattoIntent(),
      phrases: [
        "Call a contact with \(.applicationName)",
        "Call \(\.$contatto) with \(.applicationName)",
      ],
      shortTitle: "Call a contact",
      systemImageName: "phone.fill")
    AppShortcut(
      intent: AgendaIntent(),
      phrases: [
        "What's on my \(.applicationName) agenda",
        "Show my \(.applicationName) agenda \(\.$giorno)",
        "My appointments in \(.applicationName)",
      ],
      shortTitle: "Agenda",
      systemImageName: "calendar")
    AppShortcut(
      intent: IndicazioniContattoIntent(),
      phrases: [
        "Directions to a contact with \(.applicationName)",
        "Take me to \(\.$contatto) with \(.applicationName)",
      ],
      shortTitle: "Directions to a contact",
      systemImageName: "map.fill")
    AppShortcut(
      intent: IndicazioniProssimoAppuntamentoIntent(),
      phrases: [
        "Directions to my next \(.applicationName) appointment",
        "Take me to my next appointment with \(.applicationName)",
      ],
      shortTitle: "Directions to next appointment",
      systemImageName: "car.fill")
    AppShortcut(
      intent: IndirizzoContattoIntent(),
      phrases: [
        "Get an address in \(.applicationName)",
        "What's the address of \(\.$contatto) in \(.applicationName)",
      ],
      shortTitle: "Contact's address",
      systemImageName: "mappin.and.ellipse")
    AppShortcut(
      intent: ChiamaProssimoAppuntamentoIntent(),
      phrases: [
        "Call my next appointment with \(.applicationName)",
      ],
      shortTitle: "Call next appointment",
      systemImageName: "phone.arrow.up.right")
    AppShortcut(
      intent: MessaggiNonLettiIntent(),
      phrases: [
        "Who wrote to me in \(.applicationName)",
        "Check my \(.applicationName) messages",
      ],
      shortTitle: "Unread messages",
      systemImageName: "message.fill")
    AppShortcut(
      intent: ScriviMessaggioIntent(),
      phrases: [
        "Send a message with \(.applicationName)",
        "Write to \(\.$chat) with \(.applicationName)",
      ],
      shortTitle: "Send a message",
      systemImageName: "square.and.pencil")
    AppShortcut(
      intent: ChiamatePerseIntent(),
      phrases: [
        "Who called me in \(.applicationName)",
        "Check missed calls in \(.applicationName)",
      ],
      shortTitle: "Missed calls",
      systemImageName: "phone.arrow.down.left")
    AppShortcut(
      intent: ApriContattoIntent(),
      phrases: [
        "Open a contact in \(.applicationName)",
        "Open \(\.$contatto) in \(.applicationName)",
      ],
      shortTitle: "Open a contact",
      systemImageName: "person.crop.circle")
  }
}
