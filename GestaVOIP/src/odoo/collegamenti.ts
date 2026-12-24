/** Link, email e numeri di telefono dentro il testo dei messaggi, per renderli toccabili. */

import { testoDaHtml } from './testo'

export type Pezzo = { testo: string; apri?: string; genere?: 'link' | 'email' | 'telefono' }

// Domini scritti senza «https://»: solo le terminazioni comuni, se no «ok.grazie» diventa un link.
const TERMINAZIONI =
  'com|net|org|info|biz|ch|it|de|fr|at|es|eu|uk|li|io|me|app|dev|ai|online|shop|store|site|website|swiss|tv|be|nl|pt|pl|us|ca|co|gl|ly|to|link|page|cloud'

const TROVA = new RegExp(
  [
    '(?<email>[a-z0-9._%+-]+@[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.[a-z]{2,})',
    '(?<url>(?:https?:\\/\\/|www\\.)[^\\s<>"“”«»]+)',
    `(?<dominio>(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${TERMINAZIONI})(?![a-z0-9-]|\\.[a-z0-9])(?:[/?#][^\\s<>"“”«»]*)?)`,
    '(?<tel>(?:\\+[1-9]\\d|00(?:41|39|49|33|43|44))(?:[ .()\\/-]{0,2}\\d){7,12}(?!\\d)|0\\d{2}[ .]\\d{3}[ .]\\d{2}[ .]\\d{2}(?!\\d))',
  ].join('|'),
  'gi',
)

/** La punteggiatura in fondo e' della frase, non del link; una parentesi chiusa resta se e' stata aperta nel link. */
function senzaCoda(url: string): string {
  let u = url
  for (;;) {
    const ultimo = u[u.length - 1]
    if (/[.,;:!?'’*_~]/.test(ultimo)) {
      u = u.slice(0, -1)
    } else if (ultimo === ')' && u.split(')').length > u.split('(').length) {
      u = u.slice(0, -1)
    } else if (ultimo === ']' && !u.includes('[')) {
      u = u.slice(0, -1)
    } else {
      return u
    }
  }
}

function pezziDaTesto(testo: string): Pezzo[] {
  const pezzi: Pezzo[] = []
  let fatto = 0
  TROVA.lastIndex = 0
  for (let m = TROVA.exec(testo); m; m = TROVA.exec(testo)) {
    const { email, url, dominio, tel } = m.groups || {}
    const prima = testo[m.index - 1] || ''
    // A meta' di una parola o di un numero non e' un link.
    if (/[\p{L}\d@_/]/u.test(prima)) {
      continue
    }
    const preso = email || tel || senzaCoda(url || dominio)
    if (!preso || /^(https?:\/\/|www\.)$/i.test(preso)) {
      continue
    }
    if (m.index > fatto) {
      pezzi.push({ testo: testo.slice(fatto, m.index) })
    }
    if (email) {
      pezzi.push({ testo: preso, apri: `mailto:${preso}`, genere: 'email' })
    } else if (tel) {
      pezzi.push({ testo: preso, apri: preso.replace(/[^\d+]/g, ''), genere: 'telefono' })
    } else {
      pezzi.push({ testo: preso, apri: /^https?:/i.test(preso) ? preso : `https://${preso}`, genere: 'link' })
    }
    fatto = m.index + preso.length
    TROVA.lastIndex = fatto
  }
  if (fatto < testo.length) {
    pezzi.push({ testo: testo.slice(fatto) })
  }
  return pezzi
}

/** Un indirizzo scritto in un <a> di Odoo: solo web, email e telefono (mai altri schemi). */
function daHref(href: string, server: string): Pick<Pezzo, 'apri' | 'genere'> | null {
  if (/^https?:\/\//i.test(href)) return { apri: href, genere: 'link' }
  if (/^mailto:/i.test(href)) return { apri: href, genere: 'email' }
  if (/^tel:/i.test(href)) return { apri: href.slice(4).replace(/[^\d+]/g, ''), genere: 'telefono' }
  if (/^\/(?!\/)/.test(href)) return { apri: server + href, genere: 'link' }
  return null
}

/** Il testo di una bolla, diviso in pezzi: quelli con `apri` si toccano. */
export function pezziDaHtml(html: string | false | null | undefined, server: string): Pezzo[] {
  if (!html) {
    return []
  }
  const link: NonNullable<ReturnType<typeof daHref>>[] = []
  // I link di Odoo si segnano con caratteri di uso privato, che testoDaHtml lascia stare.
  const segnato = html.replace(/[\uE000-\uE002]/g, '').replace(/<a\s([^>]*)>([\s\S]*?)<\/a>/gi, (_, attributi: string, dentro: string) => {
    const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attributi)
    const dove = href && daHref(testoDaHtml(href[1] ?? href[2]), server)
    if (!dove || !testoDaHtml(dentro)) {
      return dentro
    }
    link.push(dove)
    return `\uE000${link.length - 1}\uE001${dentro}\uE002`
  })
  return testoDaHtml(segnato)
    .split(/(\uE000\d+\uE001[^\uE002]*\uE002)/)
    .flatMap((x) => {
      const m = /^\uE000(\d+)\uE001([^\uE002]*)\uE002$/.exec(x)
      return m ? [{ testo: m[2], ...link[Number(m[1])] }] : x ? pezziDaTesto(x) : []
    })
}

/** C'e' una pagina web di cui Odoo puo' aver preparato l'anteprima? */
export function haLink(html: string): boolean {
  return pezziDaHtml(html, 'https://odoo').some((p) => p.genere === 'link')
}

/** HTML per Odoo in cui i link sono collegamenti veri: cosi' Odoo ne prepara l'anteprima. */
export function collega(html: string): string {
  return html.replace(/(^|[\s>(])((?:https?:\/\/|www\.)[^\s<>"]+)/gi, (_, prima: string, trovato: string) => {
    // Nell'HTML «&quot;» e simili sono gia' codificati: il link si ferma prima.
    const intero = trovato.split(/&(?:quot|lt|gt);/)[0]
    const url = senzaCoda(intero)
    const href = /^https?:/i.test(url) ? url : `https://${url}`
    return `${prima}<a href="${href}" target="_blank" rel="noreferrer noopener">${url}</a>${trovato.slice(url.length)}`
  })
}
