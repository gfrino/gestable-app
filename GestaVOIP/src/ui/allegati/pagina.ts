/**
 * La pagina dei tasti del menu «+» della chat: foto e video, fotocamera,
 * documento, posizione, contatto.
 *
 * E' una pagina web perche' un campo file apre la libreria, la fotocamera e i
 * documenti del telefono su iPhone e Android senza codice nativo nuovo, quindi
 * anche con un aggiornamento OTA. I tasti stanno nella pagina e non fuori:
 * il telefono apre la scelta di un file solo se il tocco avviene li' dentro.
 *
 * I file scelti restano nella pagina; all'invio l'app li chiede uno alla volta
 * e arrivano a pezzi (un video intero in un solo messaggio blocca il telefono).
 */

export type ComandoAllegati =
  | { fai: 'leggi'; id: number }
  | { fai: 'togli'; id: number }
  /** Android: dopo che l'app ha chiesto il permesso. */
  | { fai: 'posizione' }

export type EventoAllegati =
  | { ev: 'pronto' }
  | { ev: 'prepara' }
  | { ev: 'scelti'; file: FileScelto[]; troppoGrandi: string[]; nonLetti: string[]; troppi: boolean }
  | { ev: 'pezzo'; id: number; dati: string; ultimo: boolean }
  | { ev: 'erroreFile'; id: number; motivo: string }
  | { ev: 'cercaPosizione' }
  | { ev: 'posizione'; lat: number; lng: number }
  | { ev: 'errorePosizione'; codice: number }
  | { ev: 'contatto' }

export type FileScelto = { id: number; nome: string; tipo: string; peso: number; anteprima: string }

export type TestiAllegati = { foto: string; fotocamera: string; documento: string; posizione: string; contatto: string }

type Opzioni = {
  testi: TestiAllegati
  coloreTesto: string
  sfondo: string
  android: boolean
  posizione: boolean
  massimoByte: number
  massimoFile: number
}

const DISEGNI = {
  foto: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.7"/><path d="M4 18l5.5-5 3.5 3 3-2.5L20.5 17.5"/>',
  fotocamera: '<path d="M4 8h3l1.6-2.500h6.800L17 8h3a1.5 1.5 0 0 1 1.5 1.500v8A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.500v-8A1.5 1.5 0 0 1 4 8z"/><circle cx="12" cy="13" r="3.4"/>',
  documento: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 16.500h6"/>',
  posizione: '<path d="M12 21.500s7-6.3 7-11.500a7 7 0 0 0-14 0c0 5.2 7 11.5 7 11.500z"/><circle cx="12" cy="10" r="2.5"/>',
  contatto: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.500c.6-4 3.6-6 7.5-6s6.9 2 7.5 6"/>',
}

const COLORI = { foto: '#2F7BF6', fotocamera: '#E0417F', documento: '#7E57C2', posizione: '#159A56', contatto: '#0F8FB3' }

const COPIONE = `
(function () {
  var O = window.OPZIONI, file = {}, prossimo = 1, cerca = false
  function manda(x) { window.ReactNativeWebView.postMessage(JSON.stringify(x)) }
  function el(id) { return document.getElementById(id) }
  function apri(id) { var i = el(id); i.value = ''; i.click() }

  function immagine(f) {
    return new Promise(function (ok, no) {
      var u = URL.createObjectURL(f), i = new Image()
      i.onload = function () { ok({ i: i, chiudi: function () { URL.revokeObjectURL(u) } }) }
      i.onerror = function () { URL.revokeObjectURL(u); no(new Error('immagine')) }
      i.src = u
    })
  }
  function tela(i, lato) {
    var w = i.naturalWidth, h = i.naturalHeight, s = Math.min(1, lato / Math.max(w, h))
    var t = document.createElement('canvas')
    t.width = Math.max(1, Math.round(w * s)); t.height = Math.max(1, Math.round(h * s))
    var c = t.getContext('2d')
    // Il JPEG non ha la trasparenza: sotto ci va il bianco, non il nero.
    c.fillStyle = '#fff'; c.fillRect(0, 0, t.width, t.height)
    c.drawImage(i, 0, 0, t.width, t.height)
    return t
  }
  function jpeg(t, q) { return new Promise(function (ok) { t.toBlob(ok, 'image/jpeg', q) }) }

  // Le foto (anche HEIC) diventano JPEG a misura di chat; GIF e documenti restano com'erano.
  async function prepara(f, comeFile) {
    var r = { dati: f, nome: f.name || '', tipo: f.type || '', anteprima: '' }
    if (r.tipo.indexOf('image/') !== 0) return r
    var x
    try { x = await immagine(f) } catch (e) { return r }
    try {
      r.anteprima = tela(x.i, 240).toDataURL('image/jpeg', 0.7)
      if (!comeFile && r.tipo !== 'image/gif') {
        var b = await jpeg(tela(x.i, 2048), 0.85)
        if (b && (b.size < f.size || !/^image\\/(jpeg|png)$/.test(r.tipo))) {
          r.dati = b; r.tipo = 'image/jpeg'
          r.nome = (r.nome.replace(/\\.[^.]*$/, '') || 'foto') + '.jpg'
        }
      }
    } finally { x.chiudi() }
    return r
  }

  // Un file appena scelto a volte non si legge al primo colpo (selettore foto di Android).
  async function leggibile(f) {
    for (var n = 0; n < 4; n++) {
      try { await base64(f.slice(0, 1024)); return true } catch (e) {
        await new Promise(function (ok) { setTimeout(ok, 400) })
      }
    }
    return false
  }

  async function scelti(e, comeFile) {
    var tutti = Array.prototype.slice.call(e.target.files || [])
    if (!tutti.length) return
    manda({ ev: 'prepara' })
    var liberi = Math.max(0, O.massimoFile - Object.keys(file).length)
    var fuori = [], grandi = [], rotti = []
    for (var n = 0; n < tutti.length && fuori.length < liberi; n++) {
      if (!(await leggibile(tutti[n]))) { rotti.push(tutti[n].name || 'file'); continue }
      var r = await prepara(tutti[n], comeFile)
      if (r.dati.size > O.massimoByte) { grandi.push(r.nome); continue }
      var id = prossimo++
      file[id] = r.dati
      fuori.push({ id: id, nome: r.nome, tipo: r.tipo, peso: r.dati.size, anteprima: r.anteprima })
    }
    manda({ ev: 'scelti', file: fuori, troppoGrandi: grandi, nonLetti: rotti, troppi: tutti.length > fuori.length + grandi.length + rotti.length })
  }

  function base64(b) {
    return new Promise(function (ok, no) {
      var l = new FileReader()
      l.onload = function () { ok(String(l.result).split(',')[1] || '') }
      l.onerror = function () { no(l.error || new Error('lettura')) }
      l.readAsDataURL(b)
    })
  }
  async function leggi(id) {
    var f = file[id]
    try {
      if (!f) throw new Error('file non trovato')
      if (!f.size) throw new Error('file vuoto')
      // Multiplo di 3: i pezzi in base64 si uniscono senza riempimenti in mezzo.
      var passo = 3 * 256 * 1024
      for (var a = 0; a < f.size; a += passo) {
        var d = await base64(f.slice(a, a + passo))
        manda({ ev: 'pezzo', id: id, dati: d, ultimo: a + passo >= f.size })
      }
    } catch (e) { manda({ ev: 'erroreFile', id: id, motivo: String((e && e.message) || e) }) }
  }

  window.allegati = function (c) {
    if (c.fai === 'leggi') leggi(c.id)
    else if (c.fai === 'togli') delete file[c.id]
    else if (c.fai === 'posizione') trova()
  }

  el('foto').onclick = function () { apri('libreria') }
  el('documento').onclick = function () { apri('file') }
  el('fotocamera').onclick = function () { apri('camera') }
  el('contatto').onclick = function () { manda({ ev: 'contatto' }) }
  if (O.posizione) el('posizione').onclick = function () {
    manda({ ev: 'cercaPosizione' })
    if (!O.android) trova()
  }
  function trova() {
    if (cerca) return
    cerca = true
    navigator.geolocation.getCurrentPosition(
      function (p) { cerca = false; manda({ ev: 'posizione', lat: p.coords.latitude, lng: p.coords.longitude }) },
      function (e) { cerca = false; manda({ ev: 'errorePosizione', codice: e.code }) },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 })
  }
  el('libreria').onchange = function (e) { scelti(e, false) }
  el('camera').onchange = function (e) { scelti(e, false) }
  el('file').onchange = function (e) { scelti(e, true) }
  manda({ ev: 'pronto' })
})()
`

const pulito = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;')

export function paginaAllegati(o: Opzioni): string {
  const tasti = (Object.keys(DISEGNI) as (keyof typeof DISEGNI)[])
    .filter((k) => k !== 'posizione' || o.posizione)
    .map(
      (k) =>
        `<button id="${k}"><i style="background:${COLORI[k]}"><svg viewBox="0 0 24 24" aria-hidden="true">${DISEGNI[k]}</svg></i><span>${pulito(o.testi[k])}</span></button>`,
    )
    .join('')
  const { testi: _, ...opzioni } = o
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}
html,body{margin:0;height:100%;overflow:hidden;background:${o.sfondo}}
body{display:flex;align-items:center;justify-content:space-around;padding:0 6px;font-family:-apple-system,Roboto,sans-serif}
button{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:7px;padding:6px 0;border:0;background:none;color:${o.coloreTesto}}
button:active{opacity:.55}
i{width:54px;height:54px;border-radius:27px;display:flex;align-items:center;justify-content:center}
svg{width:27px;height:27px;fill:none;stroke:#fff;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
span{font-size:12px;font-weight:600;white-space:nowrap}
input{display:none}
</style></head><body>${tasti}
<input id="libreria" type="file" accept="image/*,video/*" multiple>
<input id="camera" type="file" ${
    // Android con «capture» cerca l'app della fotocamera e, senza <queries> nel manifest, non la vede:
    // il campo resterebbe bloccato. Senza, la scelta del telefono la propone lo stesso.
    o.android ? 'accept="image/*"' : 'accept="image/*,video/*" capture="environment"'
  }>
<input id="file" type="file" ${o.android ? '' : 'accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.pages,.numbers,.key,.txt,.csv,.rtf,.xml,.json,.zip,.vcf,.ics,.eml,.p7m"'} multiple>
<script>window.OPZIONI=${JSON.stringify(opzioni)};${COPIONE}</script></body></html>`
}
