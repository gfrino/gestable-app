import Foundation
import Security

// Odoo per le azioni di Siri, Apple Intelligence e Comandi rapidi (plugins/intenti-apple.js).
//
// Le azioni girano nel processo dell'app anche quando JavaScript non e' avviato:
// leggono la sessione che l'app tiene nel portachiavi (expo-secure-store,
// src/odoo/sessione.ts) e parlano con Odoo con lo stesso cookie `session_id`
// che usa fetch di React Native (HTTPCookieStorage condiviso dell'app).

struct SessioneOdoo {
  let server: String
  let uid: Int
  /// false: Odoo senza VOIP AI, si chiama dalla SIM.
  let voip: Bool
}

enum ErroreGestable: Error, CustomLocalizedStringResourceConvertible {
  case nessunaSessione
  case sessioneScaduta
  case rete
  case server(String)
  case senzaNumero(String)
  case senzaIndirizzo(String)
  case nessunAppuntamento

  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .nessunaSessione:
      return LocalizedStringResource(stringLiteral: T.s("errore.accesso"))
    case .sessioneScaduta:
      return LocalizedStringResource(stringLiteral: T.s("errore.sessione"))
    case .rete:
      return LocalizedStringResource(stringLiteral: T.s("errore.rete"))
    case .server(let messaggio):
      return LocalizedStringResource(stringLiteral: T.f("errore.server", messaggio))
    case .senzaNumero(let nome):
      return LocalizedStringResource(stringLiteral: T.f("errore.senzaNumero", nome))
    case .senzaIndirizzo(let nome):
      return LocalizedStringResource(stringLiteral: T.f("errore.senzaIndirizzo", nome))
    case .nessunAppuntamento:
      return LocalizedStringResource(stringLiteral: T.s("errore.nessunAppuntamento"))
    }
  }
}

/// Testi delle risposte (Localizable.strings di en.lproj e it.lproj, chiavi «sezione.voce»).
enum T {
  static func s(_ chiave: String) -> String {
    NSLocalizedString(chiave, comment: "")
  }

  static func f(_ chiave: String, _ valori: CVarArg...) -> String {
    String(format: s(chiave), arguments: valori)
  }

  static func ora(_ data: Date) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: Bundle.main.preferredLocalizations.first ?? "it")
    f.timeStyle = .short
    f.dateStyle = .none
    return f.string(from: data)
  }

  /// «A, B e C» nella lingua dell'app.
  static func elenco(_ voci: [String]) -> String {
    guard voci.count > 1 else { return voci.first ?? "" }
    return voci.dropLast().joined(separator: ", ") + s("elenco.e") + voci[voci.count - 1]
  }
}

enum Odoo {
  private static let chiaveSessione = "gestavoip.sessione"

  /// La sessione salvata dall'app. uid 0: accesso fatto dalla pagina di Odoo (Google,
  /// Microsoft), che vale solo nella vista web: le schermate native chiedono di accedere.
  static func sessione() throws -> SessioneOdoo {
    guard let testo = leggiPortachiavi(chiaveSessione),
      let dati = testo.data(using: .utf8),
      let json = try? JSONSerialization.jsonObject(with: dati) as? [String: Any],
      let server = json["server"] as? String, !server.isEmpty,
      let utente = json["utente"] as? [String: Any],
      let uid = utente["uid"] as? Int, uid > 0
    else { throw ErroreGestable.nessunaSessione }
    return SessioneOdoo(server: server, uid: uid, voip: (json["voip"] as? Bool) ?? true)
  }

  /// Come expo-secure-store: servizio «app:no-auth» (o «app» per le voci vecchie), chiave in UTF-8.
  private static func leggiPortachiavi(_ chiave: String) -> String? {
    for servizio in ["app:no-auth", "app"] {
      let codificata = Data(chiave.utf8)
      let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: servizio,
        kSecAttrGeneric as String: codificata,
        kSecAttrAccount as String: codificata,
        kSecMatchLimit as String: kSecMatchLimitOne,
        kSecReturnData as String: kCFBooleanTrue as Any,
      ]
      var risultato: CFTypeRef?
      if SecItemCopyMatching(query as CFDictionary, &risultato) == errSecSuccess,
        let dati = risultato as? Data,
        let testo = String(data: dati, encoding: .utf8)
      {
        return testo
      }
    }
    return nil
  }

  static func rpc(_ s: SessioneOdoo, _ percorso: String, _ params: [String: Any]) async throws -> Any? {
    guard let url = URL(string: s.server + percorso) else { throw ErroreGestable.nessunaSessione }
    var richiesta = URLRequest(url: url, timeoutInterval: 15)
    richiesta.httpMethod = "POST"
    richiesta.setValue("application/json", forHTTPHeaderField: "Content-Type")
    richiesta.setValue("application/json", forHTTPHeaderField: "Accept")
    richiesta.httpBody = try JSONSerialization.data(withJSONObject: [
      "jsonrpc": "2.0", "method": "call", "id": Int(Date().timeIntervalSince1970), "params": params,
    ])
    let dati: Data
    let risposta: URLResponse
    do {
      (dati, risposta) = try await URLSession.shared.data(for: richiesta)
    } catch {
      throw ErroreGestable.rete
    }
    if let http = risposta as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
      throw ErroreGestable.server("HTTP \(http.statusCode)")
    }
    guard let corpo = try? JSONSerialization.jsonObject(with: dati) as? [String: Any] else {
      throw ErroreGestable.server(T.s("errore.risposta"))
    }
    if let errore = corpo["error"] as? [String: Any] {
      let dettaglio = errore["data"] as? [String: Any]
      let nome = dettaglio?["name"] as? String ?? ""
      if nome.contains("SessionExpired") {
        throw ErroreGestable.sessioneScaduta
      }
      throw ErroreGestable.server(dettaglio?["message"] as? String ?? errore["message"] as? String ?? "")
    }
    return corpo["result"]
  }

  static func callKw(
    _ s: SessioneOdoo, _ modello: String, _ metodo: String, _ args: [Any] = [], _ kwargs: [String: Any] = [:]
  ) async throws -> Any? {
    try await rpc(s, "/web/dataset/call_kw/\(modello)/\(metodo)", [
      "model": modello, "method": metodo, "args": args, "kwargs": kwargs,
    ])
  }

  static func righe(
    _ s: SessioneOdoo, _ modello: String, dominio: [Any], campi: [String], ordine: String? = nil, limite: Int? = nil
  ) async throws -> [[String: Any]] {
    var kwargs: [String: Any] = ["domain": dominio, "fields": campi]
    if let ordine { kwargs["order"] = ordine }
    if let limite { kwargs["limit"] = limite }
    return try await callKw(s, modello, "search_read", [], kwargs) as? [[String: Any]] ?? []
  }

  static func leggi(_ s: SessioneOdoo, _ modello: String, _ ids: [Int], campi: [String]) async throws -> [[String: Any]] {
    guard !ids.isEmpty else { return [] }
    return try await callKw(s, modello, "read", [ids, campi]) as? [[String: Any]] ?? []
  }

  /// Il contatto (res.partner) dell'utente collegato.
  static func mioPartner(_ s: SessioneOdoo) async throws -> Int {
    let utente = try await leggi(s, "res.users", [s.uid], campi: ["partner_id"]).first
    return id(utente?["partner_id"]) ?? 0
  }

  /// I campi di un modello che esistono su questo server (es. `mobile` non c'e' piu' da Odoo 19).
  static func campi(_ s: SessioneOdoo, _ modello: String) async throws -> Set<String> {
    let tutti = try await callKw(s, modello, "fields_get", [], ["attributes": ["type"]]) as? [String: Any] ?? [:]
    return Set(tutti.keys)
  }

  // MARK: - Valori di Odoo

  /// Un Many2one `[id, "nome"]` o `false`.
  static func id(_ valore: Any?) -> Int? {
    (valore as? [Any])?.first as? Int
  }

  static func nome(_ valore: Any?) -> String? {
    (valore as? [Any])?.dropFirst().first as? String
  }

  /// I campi testo vuoti di Odoo arrivano come `false`.
  static func testo(_ valore: Any?) -> String? {
    guard let t = (valore as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty else { return nil }
    return t
  }

  /// «2026-12-12 08:30:00» (UTC) di Odoo.
  static func data(_ valore: Any?) -> Date? {
    guard let t = valore as? String else { return nil }
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.timeZone = TimeZone(identifier: "UTC")
    f.dateFormat = t.count > 10 ? "yyyy-MM-dd HH:mm:ss" : "yyyy-MM-dd"
    return f.date(from: String(t.prefix(19)))
  }

  static func utc(_ data: Date) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.timeZone = TimeZone(identifier: "UTC")
    f.dateFormat = "yyyy-MM-dd HH:mm:ss"
    return f.string(from: data)
  }

  /// Giorno locale «yyyy-MM-dd», per gli eventi di tutto il giorno.
  static func giorno(_ data: Date) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: data)
  }
}
