/**
 * Le anteprime dei video in chat: prima immagine, durata e proporzioni.
 *
 * Odoo non ne ha una, e un video pesa anche 15 MB: si scarica solo l'inizio
 * (piu' l'indice, se sta in fondo) e il primo fotogramma lo ricava
 * MotoreAnteprima. Un video alla volta; il risultato resta sul telefono.
 */

import { File, Paths } from 'expo-file-system'
import { urlFileAllegato, type AllegatoChat } from '../../odoo/lavoro'
import type { Fotografa, Pezzo } from './MotoreAnteprima'
import { leggiIndice, trovaIndice } from './mp4'

/** `foto` e' un indirizzo «data:», vuoto se il telefono non sa leggere il video. */
export type AnteprimaVideo = { foto: string; durata: number; rapporto: number }

const TESTA = 512 * 1024
const INDICE_MASSIMO = 4 * 1024 * 1024
/** Oltre questa misura si mostrano solo durata e proporzioni. */
const VIDEO_MASSIMO = 150 * 1024 * 1024

const gia = new Map<string, AnteprimaVideo>()
/** In coda: `serve` di ogni bolla che l'ha chiesta (scorrendo, la stessa puo' tornare). */
const inCorso = new Map<string, { p: Promise<AnteprimaVideo | null>; serve: (() => boolean)[] }>()
/** Video di un formato che non si sa leggere: non si riscaricano a ogni passaggio. */
const illeggibili = new Set<string>()
/** Server che mandano sempre il file intero: li' niente anteprime, consumerebbero troppi dati. */
const senzaPezzi = new Set<string>()
let coda: Promise<unknown> = Promise.resolve()

const chiaveDi = (server: string, id: number) => `${server.replace(/^https?:\/\//, '').replace(/[^a-z0-9]/gi, '-')}-${id}`

function base64(u: Uint8Array): string {
  let s = ''
  for (let i = 0; i < u.length; i += 8192) {
    s += String.fromCharCode(...u.subarray(i, i + 8192))
  }
  return btoa(s)
}

async function pezzo(server: string, id: number, da: number, a: number): Promise<{ dati: Uint8Array; totale: number }> {
  const controllo = new AbortController()
  const timer = setTimeout(() => controllo.abort(), 30_000)
  try {
    const r = await fetch(urlFileAllegato(server, id), {
      credentials: 'include',
      headers: { Range: `bytes=${da}-${a - 1}` },
      signal: controllo.signal,
    })
    if (r.status !== 206) {
      if (r.status === 200 && !(r.headers.get('content-type') || '').includes('text/html')) {
        senzaPezzi.add(server)
      }
      throw new Error(`video ${id}: HTTP ${r.status}`)
    }
    const totale = Number(/\/(\d+)$/.exec(r.headers.get('content-range') || '')?.[1] || 0)
    return { dati: new Uint8Array(await r.arrayBuffer()), totale }
  } finally {
    clearTimeout(timer)
  }
}

/** Se la chat si chiude prima che la pagina sia pronta, la coda non resta ferma. */
function entro<T>(p: Promise<T>): Promise<T> {
  return new Promise((va, no) => {
    const timer = setTimeout(() => no(new Error('pagina non pronta')), 8000)
    void p.then((x) => {
      clearTimeout(timer)
      va(x)
    }, no)
  })
}

async function prepara(server: string, a: AllegatoChat, motore: () => Promise<Fotografa>): Promise<AnteprimaVideo | null> {
  const chiave = chiaveDi(server, a.id)
  const f = new File(Paths.cache, `anteprima-video-${chiave}.json`)
  if (f.exists) {
    try {
      const salvata = JSON.parse(await f.text()) as AnteprimaVideo
      gia.set(chiave, salvata)
      return salvata
    } catch {
      f.delete()
    }
  }
  if (senzaPezzi.has(server)) {
    return null
  }
  const testa = await pezzo(server, a.id, 0, TESTA)
  const totale = testa.totale || testa.dati.length
  const dove = trovaIndice(testa.dati, totale)
  if (!dove || dove.fine - dove.inizio > INDICE_MASSIMO) {
    illeggibili.add(chiave)
    return null
  }
  // L'indice intero: gia' nei primi byte, oppure si scarica quello che manca.
  const pezzi: Pezzo[] = [{ da: 0, dati: base64(testa.dati) }]
  let indice = testa.dati.subarray(dove.inizio)
  if (dove.fine > testa.dati.length) {
    const da = Math.max(dove.inizio, testa.dati.length)
    // Con l'indice all'inizio serve anche il primo fotogramma, subito dopo.
    const fine = dove.certo ? Math.min(totale, dove.fine + TESTA) : dove.fine
    const resto = (await pezzo(server, a.id, da, fine)).dati
    pezzi.push({ da, dati: base64(resto) })
    const unito = new Uint8Array(da - dove.inizio + resto.length)
    unito.set(testa.dati.subarray(dove.inizio, da))
    unito.set(resto, da - dove.inizio)
    indice = unito
  }
  const info = leggiIndice(indice)
  if (!info) {
    illeggibili.add(chiave)
    return null
  }
  const foto = totale <= VIDEO_MASSIMO ? await (await entro(motore())).fotografa(pezzi, totale, a.tipo.includes('quicktime') ? 'video/quicktime' : 'video/mp4') : ''
  const pronta = { ...info, foto }
  gia.set(chiave, pronta)
  if (foto) {
    if (f.exists) {
      f.delete()
    }
    f.create()
    f.write(JSON.stringify(pronta))
  }
  return pronta
}

/** L'anteprima gia' pronta, per non far cambiare misura alle bolle scorrendo. */
export function anteprimaPronta(server: string, id: number): AnteprimaVideo | null {
  return gia.get(chiaveDi(server, id)) || null
}

/** Prepara l'anteprima, una alla volta; `serve` dice se la bolla e' ancora sullo schermo quando tocca a lei. */
export function anteprimaVideo(server: string, a: AllegatoChat, motore: () => Promise<Fotografa>, serve: () => boolean): Promise<AnteprimaVideo | null> {
  const chiave = chiaveDi(server, a.id)
  const pronta = gia.get(chiave)
  if (pronta) {
    return Promise.resolve(pronta)
  }
  if (illeggibili.has(chiave)) {
    return Promise.resolve(null)
  }
  const attesa = inCorso.get(chiave)
  if (attesa) {
    attesa.serve.push(serve)
    return attesa.p
  }
  const chiedono = [serve]
  const p = coda.then(() => (chiedono.some((x) => x()) ? prepara(server, a, motore) : null)).catch(() => null)
  coda = p
  inCorso.set(chiave, { p, serve: chiedono })
  void p.then(() => inCorso.delete(chiave))
  return p
}
