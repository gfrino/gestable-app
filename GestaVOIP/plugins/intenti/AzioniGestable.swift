import AppIntents
import Foundation
internal import GestableNativo

// Le azioni di GestABLE per Siri, Apple Intelligence, Spotlight e Comandi rapidi.
// Chi chiama apre l'app (la chiamata parte da JavaScript: VOIP AI o SIM); chi
// legge risponde senza aprirla; Mappe e le schede si aprono con OpenURLIntent.

// MARK: - Agenda

struct Appuntamento {
  let titolo: String
  let inizio: Date?
  let giornoIntero: Bool
  let luogo: String?
  let partecipanti: [Int]

  /// Gli appuntamenti dell'utente che toccano [da, a), in ordine di inizio.
  static func elenco(_ s: SessioneOdoo, da: Date, a: Date) async throws -> [Appuntamento] {
    let io = try await Odoo.mioPartner(s)
    // Un giorno di margine: gli eventi di tutto il giorno stanno in UTC a cavallo della mezzanotte.
    let righe = try await Odoo.righe(
      s, "calendar.event",
      dominio: [
        ["partner_ids", "in", [io]],
        ["start", "<", Odoo.utc(a.addingTimeInterval(86_400))],
        ["stop", ">", Odoo.utc(da.addingTimeInterval(-86_400))],
      ],
      campi: ["name", "start", "stop", "allday", "start_date", "stop_date", "location", "partner_ids"],
      ordine: "start asc", limite: 60)
    let primo = Odoo.giorno(da)
    let ultimo = Odoo.giorno(a.addingTimeInterval(-1))
    return righe.compactMap { r in
      let intero = r["allday"] as? Bool ?? false
      if intero {
        let inizio = (r["start_date"] as? String) ?? ""
        let fine = (r["stop_date"] as? String) ?? inizio
        guard inizio <= ultimo, fine >= primo else { return nil }
      } else {
        guard let inizio = Odoo.data(r["start"]), let fine = Odoo.data(r["stop"]), inizio < a, fine > da else { return nil }
      }
      let luogo = Odoo.testo(r["location"]).flatMap { $0.hasPrefix("http") ? nil : $0 }
      return Appuntamento(
        titolo: Odoo.testo(r["name"]) ?? "",
        inizio: intero ? nil : Odoo.data(r["start"]),
        giornoIntero: intero,
        luogo: luogo,
        partecipanti: ((r["partner_ids"] as? [Int]) ?? []).filter { $0 != io })
    }
  }

  /// Il prossimo appuntamento con un orario, da un quarto d'ora fa a domani sera.
  static func prossimo(_ s: SessioneOdoo) async throws -> Appuntamento {
    let adesso = Date()
    let fine = Calendar.current.date(byAdding: .day, value: 2, to: Calendar.current.startOfDay(for: adesso)) ?? adesso
    let tutti = try await elenco(s, da: adesso, a: fine)
    guard let primo = tutti.first(where: { !$0.giornoIntero && ($0.inizio ?? .distantPast) > adesso.addingTimeInterval(-900) })
    else { throw ErroreGestable.nessunAppuntamento }
    return primo
  }

  var riga: String {
    guard let inizio else { return T.f("agenda.giornoIntero", titolo) }
    return T.f("agenda.riga", T.ora(inizio), titolo)
  }
}

@available(iOS 18.0, *)
struct AgendaIntent: AppIntent {
  static let title: LocalizedStringResource = "Show my agenda"
  static let description = IntentDescription("Reads your GestABLE appointments for today or tomorrow.")

  @Parameter(title: "Day", default: .oggi)
  var giorno: GiornoAgenda

  static var parameterSummary: some ParameterSummary {
    Summary("Show my agenda for \(\.$giorno)")
  }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let s = try Odoo.sessione()
    let inizio = giorno.data
    let fine = Calendar.current.date(byAdding: .day, value: 1, to: inizio) ?? inizio
    let lista = try await Appuntamento.elenco(s, da: inizio, a: fine)
    let quando = T.s(giorno == .oggi ? "agenda.oggi" : "agenda.domani")
    guard !lista.isEmpty else {
      return .result(dialog: IntentDialog(stringLiteral: T.f("agenda.vuota", quando)))
    }
    let testo = lista.count == 1
      ? T.f("agenda.uno", quando, lista[0].riga)
      : T.f("agenda.piu", quando, lista.count, lista.prefix(8).map(\.riga).joined(separator: "; "))
    return .result(dialog: IntentDialog(stringLiteral: testo))
  }
}

// MARK: - Chiamate

/// Passa il numero a JavaScript, che chiama con VOIP AI o dalla SIM e lo annota nei Recenti.
@MainActor
private func chiamaDallApp(_ numero: String) {
  ChiamateEsterne.shared.arriva(numero)
}

@available(iOS 18.0, *)
struct ChiamaContattoIntent: AppIntent {
  static let title: LocalizedStringResource = "Call a contact"
  static let description = IntentDescription("Calls a GestABLE contact, with VOIP AI or with your mobile line.")
  static let openAppWhenRun = true

  @Parameter(title: "Contact", requestValueDialog: "Who do you want to call?")
  var contatto: ContattoEntity

  static var parameterSummary: some ParameterSummary {
    Summary("Call \(\.$contatto)")
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let numero = contatto.numero else { throw ErroreGestable.senzaNumero(contatto.nome) }
    chiamaDallApp(numero)
    return .result(dialog: IntentDialog(stringLiteral: T.f("chiama.via", contatto.nome)))
  }
}

@available(iOS 18.0, *)
struct ChiamaProssimoAppuntamentoIntent: AppIntent {
  static let title: LocalizedStringResource = "Call my next appointment"
  static let description = IntentDescription("Calls the person you meet next, from your GestABLE agenda.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let s = try Odoo.sessione()
    let appuntamento = try await Appuntamento.prossimo(s)
    let persone = try await ContattoEntity.leggi(s, appuntamento.partecipanti)
    guard let persona = persone.first(where: { $0.numero != nil }), let numero = persona.numero else {
      throw ErroreGestable.senzaNumero(appuntamento.titolo)
    }
    chiamaDallApp(numero)
    return .result(dialog: IntentDialog(stringLiteral: T.f("chiama.appuntamento", persona.nome, appuntamento.titolo)))
  }
}

@available(iOS 18.0, *)
struct ChiamatePerseIntent: AppIntent {
  static let title: LocalizedStringResource = "Check missed calls"
  static let description = IntentDescription("Tells you who called today and was not answered (VOIP AI).")

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let s = try Odoo.sessione()
    guard s.voip else {
      return .result(dialog: IntentDialog(stringLiteral: T.s("perse.senzaVoip")))
    }
    let oggi = Calendar.current.startOfDay(for: Date())
    let righe = try await Odoo.righe(
      s, "ai.telemarketing.call.log",
      dominio: [
        ["direction", "=", "inbound"], ["create_date", ">=", Odoo.utc(oggi)],
        "|", ["agent_user_id", "=", s.uid], ["agent_user_id", "=", false],
      ],
      campi: ["create_date", "caller_number", "partner_id", "duration", "status", "handled_by"],
      ordine: "id desc", limite: 40)
    // Come i Recenti dell'app: senza risposta o a cui ha risposto l'assistente.
    let perse = righe.filter { r in
      (r["status"] as? String) == "no-answer" || ((r["duration"] as? Int) ?? 0) == 0 || (r["handled_by"] as? String) == "ai"
    }
    guard !perse.isEmpty else {
      return .result(dialog: IntentDialog(stringLiteral: T.s("perse.nessuna")))
    }
    let voci = perse.prefix(6).map { r -> String in
      let chi = Odoo.nome(r["partner_id"]) ?? Odoo.testo(r["caller_number"]) ?? T.s("perse.sconosciuto")
      let ora = Odoo.data(r["create_date"]).map(T.ora) ?? ""
      let voce = T.f("perse.voce", chi, ora)
      return (r["handled_by"] as? String) == "ai" && ((r["duration"] as? Int) ?? 0) > 0 ? voce + T.s("perse.assistente") : voce
    }
    let testo = perse.count == 1 ? T.f("perse.una", voci[0]) : T.f("perse.piu", perse.count, T.elenco(voci))
    return .result(dialog: IntentDialog(stringLiteral: testo))
  }
}

// MARK: - Contatti e Mappe

private func urlMappe(_ indirizzo: String) -> URL? {
  var c = URLComponents(string: "maps://")
  c?.queryItems = [URLQueryItem(name: "daddr", value: indirizzo)]
  return c?.url
}

@available(iOS 18.0, *)
struct IndirizzoContattoIntent: AppIntent {
  static let title: LocalizedStringResource = "Get a contact's address"
  static let description = IntentDescription("Tells you the address of a GestABLE contact.")

  @Parameter(title: "Contact", requestValueDialog: "Which contact?")
  var contatto: ContattoEntity

  static var parameterSummary: some ParameterSummary {
    Summary("Get the address of \(\.$contatto)")
  }

  func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
    guard let indirizzo = contatto.indirizzo else { throw ErroreGestable.senzaIndirizzo(contatto.nome) }
    return .result(value: indirizzo, dialog: IntentDialog(stringLiteral: T.f("indirizzo.e", contatto.nome, indirizzo)))
  }
}

@available(iOS 18.0, *)
struct IndicazioniContattoIntent: AppIntent {
  static let title: LocalizedStringResource = "Get directions to a contact"
  static let description = IntentDescription("Opens Maps with directions to a GestABLE contact's address.")

  @Parameter(title: "Contact", requestValueDialog: "Where do you want to go?")
  var contatto: ContattoEntity

  static var parameterSummary: some ParameterSummary {
    Summary("Get directions to \(\.$contatto)")
  }

  func perform() async throws -> some IntentResult & OpensIntent & ProvidesDialog {
    guard let indirizzo = contatto.indirizzo, let url = urlMappe(indirizzo) else {
      throw ErroreGestable.senzaIndirizzo(contatto.nome)
    }
    return .result(opensIntent: OpenURLIntent(url), dialog: IntentDialog(stringLiteral: T.f("indicazioni.verso", contatto.nome, indirizzo)))
  }
}

@available(iOS 18.0, *)
struct IndicazioniProssimoAppuntamentoIntent: AppIntent {
  static let title: LocalizedStringResource = "Get directions to my next appointment"
  static let description = IntentDescription("Opens Maps with directions to your next GestABLE appointment.")

  func perform() async throws -> some IntentResult & OpensIntent & ProvidesDialog {
    let s = try Odoo.sessione()
    let appuntamento = try await Appuntamento.prossimo(s)
    // Il luogo dell'evento, altrimenti l'indirizzo della prima persona che si incontra.
    var dove = appuntamento.luogo
    if dove == nil {
      dove = try await ContattoEntity.leggi(s, appuntamento.partecipanti).first(where: { $0.indirizzo != nil })?.indirizzo
    }
    guard let dove, let url = urlMappe(dove) else { throw ErroreGestable.senzaIndirizzo(appuntamento.titolo) }
    return .result(opensIntent: OpenURLIntent(url), dialog: IntentDialog(stringLiteral: T.f("indicazioni.verso", appuntamento.titolo, dove)))
  }
}

@available(iOS 18.0, *)
struct ApriContattoIntent: AppIntent {
  static let title: LocalizedStringResource = "Open a contact"
  static let description = IntentDescription("Opens a contact's card in GestABLE.")

  @Parameter(title: "Contact", requestValueDialog: "Which contact?")
  var contatto: ContattoEntity

  static var parameterSummary: some ParameterSummary {
    Summary("Open \(\.$contatto)")
  }

  func perform() async throws -> some IntentResult & OpensIntent {
    guard let url = URL(string: "gestavoip://contatti/\(contatto.id)") else { throw ErroreGestable.nessunaSessione }
    return .result(opensIntent: OpenURLIntent(url))
  }
}

// MARK: - Messaggi

@available(iOS 18.0, *)
struct MessaggiNonLettiIntent: AppIntent {
  static let title: LocalizedStringResource = "Check unread messages"
  static let description = IntentDescription("Tells you who wrote to you in the Odoo chats.")

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let chat = try await ChatEntity.mie(Odoo.sessione()).filter { $0.nonLetti > 0 }.sorted { $0.nonLetti > $1.nonLetti }
    guard !chat.isEmpty else {
      return .result(dialog: IntentDialog(stringLiteral: T.s("messaggi.nessuno")))
    }
    let voci = chat.prefix(6).map { T.f("messaggi.voce", $0.nome, $0.nonLetti) }
    return .result(dialog: IntentDialog(stringLiteral: T.f("messaggi.da", T.elenco(voci))))
  }
}

@available(iOS 18.0, *)
struct ScriviMessaggioIntent: AppIntent {
  static let title: LocalizedStringResource = "Send a chat message"
  static let description = IntentDescription("Writes a message in an Odoo chat.")

  @Parameter(title: "Chat", requestValueDialog: "Who do you want to write to?")
  var chat: ChatEntity

  @Parameter(title: "Message", requestValueDialog: "What do you want to write?")
  var testo: String

  static var parameterSummary: some ParameterSummary {
    Summary("Send \(\.$testo) to \(\.$chat)")
  }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let messaggio = testo.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !messaggio.isEmpty else { throw $testo.needsValueError() }
    try await requestConfirmation(
      actionName: .send, dialog: IntentDialog(stringLiteral: T.f("messaggi.conferma", chat.nome, messaggio)))
    let html = messaggio
      .replacingOccurrences(of: "&", with: "&amp;")
      .replacingOccurrences(of: "<", with: "&lt;")
      .replacingOccurrences(of: ">", with: "&gt;")
      .replacingOccurrences(of: "\n", with: "<br>")
    _ = try await Odoo.rpc(Odoo.sessione(), "/mail/message/post", [
      "thread_model": "discuss.channel",
      "thread_id": chat.id,
      "post_data": ["body": html, "message_type": "comment", "subtype_xmlid": "mail.mt_comment"],
    ])
    return .result(dialog: IntentDialog(stringLiteral: T.f("messaggi.inviato", chat.nome)))
  }
}

@available(iOS 18.0, *)
struct ApriChatIntent: AppIntent {
  static let title: LocalizedStringResource = "Open a chat"
  static let description = IntentDescription("Opens an Odoo chat in GestABLE.")

  @Parameter(title: "Chat", requestValueDialog: "Which chat?")
  var chat: ChatEntity

  static var parameterSummary: some ParameterSummary {
    Summary("Open \(\.$chat)")
  }

  func perform() async throws -> some IntentResult & OpensIntent {
    guard let url = URL(string: "gestavoip://messaggi/\(chat.id)") else { throw ErroreGestable.nessunaSessione }
    return .result(opensIntent: OpenURLIntent(url))
  }
}
