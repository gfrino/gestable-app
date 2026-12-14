/**
 * Password di Odoo (modulo «Password Manager» di faOtools, odoo_password_manager):
 * le password (password.key) stanno in cassette (password.bundle) con i loro
 * permessi; chi ha accesso lo decide Odoo con le sue regole.
 *
 * Sicurezza:
 * - Odoo cifra la password nel database e la decifra solo quando si chiede il
 *   campo `password` con `read` (e registra chi l'ha letta, se il registro e'
 *   attivo). Gli elenchi non chiedono mai quel campo: la password arriva solo
 *   quando l'utente tocca «mostra» o «copia», e non si salva sul telefono.
 * - Una cassetta puo' avere una seconda password (extra_password_security):
 *   finche' non la si inserisce, Odoo non da' le password di quella cassetta
 *   (`read` torna vuoto). Si entra con `action_login_bundle`, che vale per la
 *   sessione per i minuti scelti nella cassetta, come nel browser.
 * - Niente di quello che arriva da qui va nei log o nei report dei crash.
 */

import { callKw, ErroreOdoo } from "./client";
import { testoDaHtml } from "./testo";

type Id = number;
type M2o = [number, string] | false;

export const MODELLO_PASSWORD = "password.key";
export const MODELLO_CASSETTA = "password.bundle";

/** Icona dell'app Passwords di Odoo. */
export function iconaPassword(server: string): string {
  return `${server}/odoo_password_manager/static/description/icon.png`;
}

export type Cassetta = {
  id: Id;
  nome: string;
  conta: number;
  /** Ha la seconda password (si entra una volta per sessione). */
  protetta: boolean;
  /** L'utente puo' aggiungere e cambiare le password di questa cassetta. */
  scrittura: boolean;
};

/** Le cassette che l'utente puo' aprire, in ordine di nome. */
export async function cassette(
  server: string,
  uid: number,
): Promise<Cassetta[]> {
  const righe = await callKw<
    {
      id: Id;
      name: string;
      passwords_count: number;
      extra_password_security: boolean;
      has_full_right_to: number[];
    }[]
  >(server, MODELLO_CASSETTA, "search_read", [], {
    domain: [["has_read_right_to", "=", uid]],
    fields: [
      "name",
      "passwords_count",
      "extra_password_security",
      "has_full_right_to",
    ],
    order: "name",
  });
  return righe.map((r) => ({
    id: r.id,
    nome: r.name || "",
    conta: r.passwords_count || 0,
    protetta: !!r.extra_password_security,
    scrittura: (r.has_full_right_to || []).includes(uid),
  }));
}

export type Forza = 0 | 1 | 2 | 3 | 4 | null;

export type VocePassword = {
  id: Id;
  nome: string;
  utente: string;
  email: string;
  url: string;
  cassetta: string;
  cassettaId: Id | null;
  partner: string;
  preferita: boolean;
  forza: Forza;
};

type Riga = {
  id: Id;
  name: string | false;
  user_name: string | false;
  email: string | false;
  link_url: string | false;
  bundle_id: M2o;
  partner_id: M2o;
  favourite_user_ids: number[];
  password_streng: string | false;
};

/** Campi degli elenchi: mai `password` qui. */
const CAMPI_ELENCO = [
  "name",
  "user_name",
  "email",
  "link_url",
  "bundle_id",
  "partner_id",
  "favourite_user_ids",
  "password_streng",
];

function forzaDa(x: string | false): Forza {
  if (x === false || x === "" || x === null || x === undefined) return null;
  const n = Number(x);
  return n >= 0 && n <= 4 ? (n as Forza) : null;
}

function daRiga(r: Riga, uid: number): VocePassword {
  return {
    id: r.id,
    nome: r.name || "",
    utente: r.user_name || "",
    email: r.email || "",
    url: r.link_url || "",
    cassetta: r.bundle_id ? r.bundle_id[1] : "",
    cassettaId: r.bundle_id ? r.bundle_id[0] : null,
    partner: r.partner_id ? r.partner_id[1] : "",
    preferita: (r.favourite_user_ids || []).includes(uid),
    forza: forzaDa(r.password_streng),
  };
}

/** 'preferite', 'tutte' o l'id di una cassetta. */
export type FiltroPassword = "preferite" | "tutte" | number;

export const PAGINA_PASSWORD = 60;

/** Una pagina di password, in ordine di nome, con la ricerca su nome, utente, email, sito, cliente. */
export async function elencoPassword(
  server: string,
  uid: number,
  filtro: FiltroPassword,
  testo: string,
  offset = 0,
): Promise<VocePassword[]> {
  const dominio: unknown[] = [];
  if (filtro === "preferite") {
    dominio.push(["favourite_user_ids", "in", [uid]]);
  } else if (typeof filtro === "number") {
    dominio.push(["bundle_id", "=", filtro]);
  }
  const q = testo.trim();
  if (q) {
    dominio.push(
      "|",
      "|",
      "|",
      "|",
      ["name", "ilike", q],
      ["user_name", "ilike", q],
      ["email", "ilike", q],
      ["link_url", "ilike", q],
      ["partner_id", "ilike", q],
    );
  }
  const righe = await callKw<Riga[]>(
    server,
    MODELLO_PASSWORD,
    "search_read",
    [],
    {
      domain: dominio,
      fields: CAMPI_ELENCO,
      order: "name, id",
      limit: PAGINA_PASSWORD,
      offset,
    },
  );
  return righe.map((r) => daRiga(r, uid));
}

export type DettaglioPassword = VocePassword & {
  telefono: string;
  partnerId: Id | null;
  etichette: string[];
  note: string;
  /** Data dell'ultimo cambio della password (AAAA-MM-GG). */
  aggiornata: string;
  nonServeAggiornare: boolean;
};

/** Una password senza la password (quella si chiede a parte); null se non c'e' o non si vede. */
export async function dettaglioPassword(
  server: string,
  uid: number,
  id: Id,
): Promise<DettaglioPassword | null> {
  const righe = await callKw<
    (Riga & {
      phone: string | false;
      tag_ids: number[];
      notes: string | false;
      password_update_date: string | false;
      no_update_required: boolean;
    })[]
  >(server, MODELLO_PASSWORD, "search_read", [], {
    domain: [["id", "=", id]],
    fields: [
      ...CAMPI_ELENCO,
      "phone",
      "tag_ids",
      "notes",
      "password_update_date",
      "no_update_required",
    ],
    limit: 1,
  });
  const r = righe[0];
  if (!r) {
    return null;
  }
  let etichette: string[] = [];
  if (r.tag_ids?.length) {
    try {
      const tag = await callKw<{ id: Id; name: string }[]>(
        server,
        "password.tag",
        "read",
        [r.tag_ids, ["name"]],
      );
      etichette = tag.map((x) => x.name).filter(Boolean);
    } catch {
      etichette = [];
    }
  }
  return {
    ...daRiga(r, uid),
    telefono: r.phone || "",
    partnerId: r.partner_id ? r.partner_id[0] : null,
    etichette,
    note: testoDaHtml(r.notes),
    aggiornata: r.password_update_date || "",
    nonServeAggiornare: !!r.no_update_required,
  };
}

/** La cassetta e' protetta e la sessione non e' entrata (o e' scaduta). */
export class CassettaChiusa extends Error {
  cassettaId: Id | null;
  constructor(cassettaId: Id | null) {
    super("cassetta");
    this.cassettaId = cassettaId;
  }
}

/**
 * La password in chiaro, letta da Odoo in questo momento (Odoo registra la
 * lettura). Lancia CassettaChiusa se serve la seconda password della cassetta.
 */
export async function leggiPassword(
  server: string,
  id: Id,
  cassettaId: Id | null,
): Promise<string> {
  const r = await callKw<{ id: Id; password: string | false }[]>(
    server,
    MODELLO_PASSWORD,
    "read",
    [[id], ["password"]],
  );
  if (!r.length) {
    throw new CassettaChiusa(cassettaId);
  }
  return r[0].password || "";
}

/** Entra in una cassetta protetta con la sua password: vale per la sessione, come nel browser. */
export async function entraCassetta(
  server: string,
  cassettaId: Id,
  password: string,
): Promise<boolean> {
  try {
    return !!(await callKw<boolean>(
      server,
      MODELLO_CASSETTA,
      "action_login_bundle",
      [[cassettaId], password],
    ));
  } catch (e) {
    if (
      e instanceof ErroreOdoo &&
      (e.tipo === "rete" || e.tipo === "sessione" || e.tipo === "occupato")
    )
      throw e;
    return false;
  }
}

/** Aggiunge o toglie la password dai preferiti dell'utente. */
export async function cambiaPreferita(server: string, id: Id): Promise<void> {
  await callKw(server, MODELLO_PASSWORD, "action_toggle_favorite", [[id]]);
}

/** Una password nuova generata da Odoo: lettere, cifre e qualche segno. */
export async function generaPassword(
  server: string,
  lunghezza = 16,
): Promise<string> {
  return callKw<string>(
    server,
    MODELLO_PASSWORD,
    "action_generate_new_password",
    [lunghezza, "ascii_72"],
  );
}

export type DatiPassword = {
  nome: string;
  cassettaId: Id;
  utente: string;
  /** null = non cambiare la password. */
  password: string | null;
  url: string;
  email: string;
  telefono: string;
};

/** Crea (id null) o salva una password; Odoo la cifra con la chiave della cassetta. Torna l'id. */
export async function salvaPassword(
  server: string,
  id: Id | null,
  d: DatiPassword,
): Promise<Id> {
  const valori: Record<string, unknown> = {
    name: d.nome.trim(),
    bundle_id: d.cassettaId,
    user_name: d.utente.trim() || false,
    link_url: d.url.trim() || false,
    email: d.email.trim() || false,
    phone: d.telefono.trim() || false,
  };
  if (d.password !== null) {
    valori.password = d.password;
    valori.confirm_password = d.password;
  }
  if (id) {
    await callKw(server, MODELLO_PASSWORD, "write", [[id], valori]);
    return id;
  }
  return callKw<Id>(server, MODELLO_PASSWORD, "create", [valori]);
}

/** Indirizzo apribile nel browser (Odoo lo salva anche senza https://). */
export function urlApribile(url: string): string {
  const u = url.trim();
  if (!u) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : `https://${u}`;
}
