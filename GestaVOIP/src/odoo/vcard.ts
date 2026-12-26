/** Un contatto di Odoo come biglietto da visita (vCard 3.0), quello che WhatsApp mostra con «Salva contatto». */

import type { Contatto } from './contatti'

const pulito = (x: string) => x.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1')

export function vcardDi(c: Contatto): string {
  const numeri = [...new Set([c.cellulare, c.telefono].map((n) => n.trim()).filter(Boolean))]
  const [primo, ...altri] = c.eAzienda ? [''] : c.nome.trim().split(/\s+/)
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${pulito(altri.join(' '))};${pulito(primo)};;;`,
    `FN:${pulito(c.nome.trim())}`,
    c.eAzienda || c.azienda ? `ORG:${pulito(c.eAzienda ? c.nome : c.azienda)}` : '',
    c.funzione ? `TITLE:${pulito(c.funzione)}` : '',
    ...numeri.map((n) => {
      // Con «waid» WhatsApp mostra anche «Messaggio», se il numero ha WhatsApp.
      const cifre = n.replace(/\D/g, '')
      return `TEL;type=${n === c.cellulare.trim() ? 'CELL' : 'WORK'}${/^\s*(\+|00)/.test(n) ? `;waid=${cifre.replace(/^00/, '')}` : ''}:${n}`
    }),
    c.email ? `EMAIL:${pulito(c.email)}` : '',
    'END:VCARD',
    '',
  ]
    .filter((r, i, v) => r || i === v.length - 1)
    .join('\r\n')
}

/** Testo in base64 (UTF-8), come lo vuole Odoo per un allegato. */
export function base64DaTesto(testo: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(testo)))
}
