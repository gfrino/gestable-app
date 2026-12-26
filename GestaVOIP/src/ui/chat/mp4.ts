/**
 * Quello che serve di un video MP4/MOV senza scaricarlo tutto: dove sta
 * l'indice («moov»), quanto dura e che proporzioni ha.
 *
 * Il file e' una fila di blocchi [lunghezza, nome, contenuto]. L'indice sta
 * all'inizio (WhatsApp) o in fondo, dopo le immagini («mdat»): in quel caso si
 * scarica a parte, partendo da dove finisce l'ultimo blocco conosciuto.
 */

type Blocco = { nome: string; inizio: number; contenuto: number; fine: number }

export type InfoVideo = { durata: number; rapporto: number }

function vista(u: Uint8Array): DataView {
  return new DataView(u.buffer, u.byteOffset, u.byteLength)
}

/** I blocchi tra `da` e `a`; l'ultimo puo' finire oltre i byte scaricati. */
function blocchi(u: Uint8Array, da: number, a: number, totale: number): Blocco[] {
  const v = vista(u)
  const trovati: Blocco[] = []
  let p = da
  while (p + 8 <= Math.min(a, u.length)) {
    let lungo = v.getUint32(p)
    let testa = 8
    if (lungo === 1) {
      if (p + 16 > u.length) break
      lungo = v.getUint32(p + 8) * 4294967296 + v.getUint32(p + 12)
      testa = 16
    } else if (lungo === 0) {
      lungo = totale - p
    }
    if (lungo < testa) break
    trovati.push({ nome: String.fromCharCode(u[p + 4], u[p + 5], u[p + 6], u[p + 7]), inizio: p, contenuto: p + testa, fine: p + lungo })
    p += lungo
  }
  return trovati
}

/**
 * Dove sta l'indice, dai primi byte del file. `null`: non e' un MP4 leggibile.
 * Con `certo` a false si sa solo da dove cercarlo (dopo l'ultimo blocco).
 */
export function trovaIndice(testa: Uint8Array, totale: number): { inizio: number; fine: number; certo: boolean } | null {
  const b = blocchi(testa, 0, testa.length, totale)
  if (!b.length || !['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(b[0].nome)) {
    return null
  }
  const moov = b.find((x) => x.nome === 'moov')
  if (moov) {
    return { inizio: moov.inizio, fine: Math.min(moov.fine, totale), certo: true }
  }
  const dopo = b[b.length - 1].fine
  return dopo < totale ? { inizio: dopo, fine: totale, certo: false } : null
}

/** Durata e proporzioni dall'indice (`u` comincia con il blocco «moov», o poco prima). */
export function leggiIndice(u: Uint8Array): InfoVideo | null {
  const moov = blocchi(u, 0, u.length, u.length).find((x) => x.nome === 'moov')
  if (!moov) {
    return null
  }
  const v = vista(u)
  let durata = 0
  let rapporto = 0
  for (const x of blocchi(u, moov.contenuto, moov.fine, u.length)) {
    if (x.nome === 'mvhd' && x.contenuto + 32 <= u.length) {
      const lungo = v.getUint8(x.contenuto) === 1
      const scala = v.getUint32(x.contenuto + (lungo ? 20 : 12))
      const n = lungo ? v.getUint32(x.contenuto + 24) * 4294967296 + v.getUint32(x.contenuto + 28) : v.getUint32(x.contenuto + 16)
      durata = scala ? n / scala : 0
    }
    if (x.nome === 'trak' && !rapporto) {
      const tkhd = blocchi(u, x.contenuto, x.fine, u.length).find((y) => y.nome === 'tkhd')
      if (tkhd && tkhd.fine <= u.length) {
        // In fondo al blocco: la matrice (36 byte), poi larghezza e altezza in 16.16.
        const larga = v.getUint32(tkhd.fine - 8) / 65536
        const alta = v.getUint32(tkhd.fine - 4) / 65536
        // I video girati in verticale sono registrati di lato: la matrice li ruota.
        const ruotato = v.getInt32(tkhd.fine - 44) === 0 && v.getInt32(tkhd.fine - 40) !== 0
        if (larga && alta) {
          rapporto = ruotato ? alta / larga : larga / alta
        }
      }
    }
  }
  return { durata, rapporto }
}
