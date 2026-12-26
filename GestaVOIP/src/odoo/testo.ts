/** Testo dei messaggi di Odoo (HTML) per una lista o una bolla di chat, e ritorno. */

import { lingua, loc, t } from '../i18n'

const ENTITA: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

export function testoDaHtml(html: string | false | null | undefined): string {
  if (!html) {
    return ''
  }
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[\da-f]+|[a-z]+);/gi, (tutto, e: string) => {
      if (e[0] === '#') {
        const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
        return Number.isFinite(n) ? String.fromCodePoint(n) : tutto
      }
      return ENTITA[e.toLowerCase()] ?? tutto
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Quello che si scrive nell'app diventa HTML sicuro per Odoo: niente tag, a capo come <br>. */
export function htmlDaTesto(testo: string): string {
  return testo
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '<br>')
}

/** Date di Odoo («2026-11-25 07:12:03», UTC) in un Date. */
export function dataOdoo(valore: string | false | null | undefined): Date | null {
  if (!valore) {
    return null
  }
  const d = new Date(valore.includes('T') ? valore : `${valore.replace(' ', 'T')}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** L'ora di un messaggio: «14:05» in italiano, «2:05 PM» in inglese. */
export function oraBreve(d: Date): string {
  return d.toLocaleTimeString(loc(), { hour: lingua() === 'it' ? '2-digit' : 'numeric', minute: '2-digit' })
}

/**
 * «14:05», «ieri», «lun», «12.11.» (in inglese «2:05 PM», «Yesterday», «Mon»,
 * «11/12»): come le liste dei messaggi del telefono.
 */
export function quandoBreve(d: Date | null): string {
  if (!d) {
    return ''
  }
  const oggi = new Date()
  const inizio = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const giorni = Math.round((inizio(oggi) - inizio(d)) / 86_400_000)
  if (giorni === 0) {
    return oraBreve(d)
  }
  if (giorni === 1) {
    return t('lavoro.ieriBreve')
  }
  if (giorni < 7) {
    return d.toLocaleDateString(loc(), { weekday: 'short' })
  }
  return d.toLocaleDateString(loc(), { day: '2-digit', month: '2-digit' })
}

/** Minuscole e senza accenti, lettera per lettera: la lunghezza resta quella del testo. */
function piatto(testo: string): string {
  let r = ''
  for (const ch of testo) {
    const p = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    r += p.length === ch.length ? p : ch
  }
  return r
}

/**
 * Le parole di una ricerca. Apostrofi e virgolette dividono: l'iPhone scrive
 * «l’altro», nel messaggio puo' esserci «l'altro».
 */
export function paroleCercate(testo: string): string[] {
  return testo.split(/[\s'’‘`´"“”«»]+/).filter(Boolean)
}

/** Ci sono tutte le parole, in qualunque ordine, senza badare a maiuscole e accenti. */
export function contieneParole(testo: string, parole: string[]): boolean {
  const dove = piatto(testo)
  return parole.every((p) => dove.includes(piatto(p)))
}

export type Pezzo = { testo: string; trovato: boolean }

/** Una riga del messaggio attorno alla prima parola trovata, a pezzi per metterla in grassetto. */
export function brano(testo: string, parole: string[]): Pezzo[] {
  const riga = testo.replace(/\s+/g, ' ').trim()
  const dove = piatto(riga)
  // Le parole di una lettera (la «l» di «l'altro») non si evidenziano.
  const cerca = parole.map(piatto).filter((p) => p.length > 1)
  const zone: [number, number][] = []
  for (const p of cerca) {
    for (let i = dove.indexOf(p); i >= 0; i = dove.indexOf(p, i + p.length)) {
      zone.push([i, i + p.length])
    }
  }
  zone.sort((a, b) => a[0] - b[0])
  let inizio = 0
  if (zone.length && zone[0][0] > 40) {
    // Si comincia da una parola intera, poco prima di quella trovata.
    const spazio = riga.indexOf(' ', zone[0][0] - 30)
    inizio = spazio >= 0 && spazio < zone[0][0] ? spazio + 1 : zone[0][0]
  }
  const pezzi: Pezzo[] = inizio ? [{ testo: '…', trovato: false }] : []
  let qui = inizio
  for (const [a, b] of zone) {
    if (b <= qui) {
      continue
    }
    if (a > qui) {
      pezzi.push({ testo: riga.slice(qui, a), trovato: false })
    }
    pezzi.push({ testo: riga.slice(Math.max(a, qui), b), trovato: true })
    qui = b
  }
  if (qui < riga.length) {
    pezzi.push({ testo: riga.slice(qui, qui + 300), trovato: false })
  }
  return pezzi
}

/**
 * La posizione in un messaggio che non contiene altro: quella mandata da
 * GestABLE (collegamento alla mappa) o ricevuta da WhatsApp («Lat: …, Lng: …»).
 */
export function posizioneDaHtml(html: string | false | null | undefined): { lat: number; lng: number; nome: string } | null {
  const testo = testoDaHtml(html)
  if (!testo.startsWith('📍') || testo.length > 600) {
    return null
  }
  const m =
    /^📍[^\n]{0,80}\s+https:\/\/maps\.google\.com\/\?q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(testo) ||
    /Lat: (-?\d+(?:\.\d+)?), Lng: (-?\d+(?:\.\d+)?)/.exec(testo)
  if (!m) {
    return null
  }
  return { lat: Number(m[1]), lng: Number(m[2]), nome: /^Name: (.+)$/m.exec(testo)?.[1] || '' }
}
