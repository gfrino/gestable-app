import AppIntents
import Foundation

// Cio' di cui si parla con Siri: contatti e chat di Odoo, e il giorno dell'agenda.
// Gli `id` sono quelli di Odoo (res.partner, discuss.channel): non cambiano, e i
// comandi rapidi salvati dagli utenti ci contano.

@available(iOS 18.0, *)
struct ContattoEntity: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Contact"
  static let defaultQuery = ContattoQuery()

  let id: Int
  let nome: String
  let azienda: String?
  let telefono: String?
  let cellulare: String?
  /// «Via Cantonale 1, 6900 Lugano», o nil se il contatto non ha un indirizzo.
  let indirizzo: String?

  /// Il numero da chiamare: prima il cellulare, poi il fisso.
  var numero: String? { cellulare ?? telefono }

  var displayRepresentation: DisplayRepresentation {
    if let azienda {
      return DisplayRepresentation(title: "\(nome)", subtitle: "\(azienda)")
    }
    return DisplayRepresentation(title: "\(nome)")
  }

  static func campi(_ s: SessioneOdoo) async throws -> [String] {
    let esistenti = try await Odoo.campi(s, "res.partner")
    return ["name", "parent_id", "phone", "mobile", "street", "zip", "city"].filter { esistenti.contains($0) }
  }

  init(riga r: [String: Any]) {
    id = r["id"] as? Int ?? 0
    nome = Odoo.testo(r["name"]) ?? ""
    azienda = Odoo.nome(r["parent_id"])
    telefono = Odoo.testo(r["phone"])
    cellulare = Odoo.testo(r["mobile"])
    let citta = [Odoo.testo(r["zip"]), Odoo.testo(r["city"])].compactMap { $0 }.joined(separator: " ")
    let parti = [Odoo.testo(r["street"]), citta.isEmpty ? nil : citta].compactMap { $0 }
    indirizzo = parti.isEmpty ? nil : parti.joined(separator: ", ")
  }

  static func leggi(_ s: SessioneOdoo, _ ids: [Int]) async throws -> [ContattoEntity] {
    let righe = try await Odoo.leggi(s, "res.partner", ids, campi: try await campi(s))
    return righe.map(ContattoEntity.init(riga:))
  }
}

@available(iOS 18.0, *)
struct ContattoQuery: EntityStringQuery {
  func entities(for identifiers: [Int]) async throws -> [ContattoEntity] {
    try await ContattoEntity.leggi(Odoo.sessione(), identifiers)
  }

  func entities(matching string: String) async throws -> [ContattoEntity] {
    let s = try Odoo.sessione()
    let cerca = string.trimmingCharacters(in: .whitespacesAndNewlines)
    let righe = try await Odoo.righe(
      s, "res.partner", dominio: [["name", "ilike", cerca]], campi: try await ContattoEntity.campi(s), ordine: "name asc", limite: 12)
    return righe.map(ContattoEntity.init(riga:))
  }

  /// Senza un nome: i contatti con un telefono toccati di recente.
  func suggestedEntities() async throws -> [ContattoEntity] {
    let s = try Odoo.sessione()
    let campi = try await ContattoEntity.campi(s)
    let conNumero: [Any] = campi.contains("mobile") ? ["|", ["phone", "!=", false], ["mobile", "!=", false]] : [["phone", "!=", false]]
    let righe = try await Odoo.righe(s, "res.partner", dominio: conNumero, campi: campi, ordine: "write_date desc", limite: 15)
    return righe.map(ContattoEntity.init(riga:))
  }
}

@available(iOS 18.0, *)
struct ChatEntity: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Chat"
  static let defaultQuery = ChatQuery()

  let id: Int
  /// La persona per le chat a due, il nome del canale per le altre.
  let nome: String
  let nonLetti: Int

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(nome)") }

  /// Le mie chat e i miei canali (quelli fissati in Discuss, come li mostra Odoo).
  static func mie(_ s: SessioneOdoo) async throws -> [ChatEntity] {
    let io = try await Odoo.mioPartner(s)
    let campi = ["channel_id", "message_unread_counter"]
    var membri: [[String: Any]]
    do {
      membri = try await Odoo.righe(s, "discuss.channel.member", dominio: [["partner_id", "=", io], ["is_pinned", "=", true]], campi: campi)
    } catch ErroreGestable.sessioneScaduta {
      throw ErroreGestable.sessioneScaduta
    } catch {
      membri = try await Odoo.righe(s, "discuss.channel.member", dominio: [["partner_id", "=", io]], campi: campi)
    }
    let ids = membri.compactMap { Odoo.id($0["channel_id"]) }
    guard !ids.isEmpty else { return [] }
    async let canali = Odoo.leggi(s, "discuss.channel", ids, campi: ["name", "channel_type"])
    async let altri = Odoo.righe(
      s, "discuss.channel.member", dominio: [["channel_id", "in", ids], ["partner_id", "!=", io]], campi: ["channel_id", "partner_id"])
    let (c, a) = try await (canali, altri)
    var nonLetti: [Int: Int] = [:]
    for m in membri {
      if let id = Odoo.id(m["channel_id"]) { nonLetti[id] = m["message_unread_counter"] as? Int ?? 0 }
    }
    return c.compactMap { canale in
      guard let id = canale["id"] as? Int else { return nil }
      var nome = Odoo.testo(canale["name"]) ?? ""
      if (canale["channel_type"] as? String) == "chat",
        let altro = a.first(where: { Odoo.id($0["channel_id"]) == id }),
        let persona = Odoo.nome(altro["partner_id"])
      {
        nome = persona
      }
      return ChatEntity(id: id, nome: nome, nonLetti: nonLetti[id] ?? 0)
    }
  }
}

@available(iOS 18.0, *)
struct ChatQuery: EntityStringQuery {
  func entities(for identifiers: [Int]) async throws -> [ChatEntity] {
    try await ChatEntity.mie(Odoo.sessione()).filter { identifiers.contains($0.id) }
  }

  func entities(matching string: String) async throws -> [ChatEntity] {
    let cerca = string.trimmingCharacters(in: .whitespacesAndNewlines)
    return try await ChatEntity.mie(Odoo.sessione()).filter { $0.nome.localizedCaseInsensitiveContains(cerca) }
  }

  func suggestedEntities() async throws -> [ChatEntity] {
    try await ChatEntity.mie(Odoo.sessione()).sorted { $0.nonLetti > $1.nonLetti }
  }
}

@available(iOS 18.0, *)
enum GiornoAgenda: String, AppEnum {
  case oggi
  case domani

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Day"
  static let caseDisplayRepresentations: [GiornoAgenda: DisplayRepresentation] = [
    .oggi: "Today",
    .domani: "Tomorrow",
  ]

  var data: Date {
    let oggi = Calendar.current.startOfDay(for: Date())
    return self == .oggi ? oggi : Calendar.current.date(byAdding: .day, value: 1, to: oggi) ?? oggi
  }
}
