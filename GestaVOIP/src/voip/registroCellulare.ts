/**
 * Le chiamate fatte dall'app con la linea del cellulare quando l'Odoo
 * dell'utente non ha VOIP AI: non c'e' un registro sul server, quindi la
 * scheda Recenti le legge da qui. Restano su questo telefono, per server e
 * utente, le piu' recenti per prime.
 */

import { leggi, scrivi } from '../odoo/archivio'

export type ChiamataCellulare = {
  id: string
  numero: string
  /** Il nome del contatto, se la chiamata e' partita da un contatto. */
  nome: string
  data: Date
}

const NOME = 'recenti-cellulare'
const MASSIMO = 100

// La scrittura su file e' differita: la copia in memoria e' quella giusta.
const memoria = new Map<string, ChiamataCellulare[]>()

function chiave(server: string, uid: number) {
  return `${server}|${uid}`
}

export function chiamateCellulare(server: string, uid: number): ChiamataCellulare[] {
  const k = chiave(server, uid)
  let voci = memoria.get(k)
  if (!voci) {
    voci = (leggi<ChiamataCellulare[]>(server, uid, NOME) || []).map((v) => ({
      ...v,
      data: v.data instanceof Date ? v.data : new Date(v.data),
    }))
    memoria.set(k, voci)
  }
  return voci
}

export function annotaChiamataCellulare(server: string, uid: number, numero: string, nome = '') {
  const voce: ChiamataCellulare = { id: `${Date.now()}`, numero, nome, data: new Date() }
  const voci = [voce, ...chiamateCellulare(server, uid)].slice(0, MASSIMO)
  memoria.set(chiave(server, uid), voci)
  scrivi(server, uid, NOME, voci)
}
