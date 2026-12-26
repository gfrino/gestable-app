/**
 * La pagina (invisibile) che suona e registra i vocali.
 *
 * I vocali di WhatsApp sono OGG/Opus: iOS non li legge in modo affidabile e non
 * li sa registrare. Una pagina web con le librerie Opus dentro fa entrambe le
 * cose nello stesso modo su iPhone e Android, senza codice nativo nuovo.
 *
 * App -> pagina: window.motore(comando). Pagina -> app: EventoMotore.
 */

import { CODIFICATORE, DECODIFICATORE, REGISTRATORE } from './librerie'

export type ComandoMotore =
  | { fai: 'carica'; id: number; dati: string; tipo: string; velocita: number }
  | { fai: 'suona' | 'pausa' | 'ferma' }
  | { fai: 'vai'; a: number }
  | { fai: 'velocita'; velocita: number }
  | { fai: 'registra' | 'concludi' | 'scarta' }

export type EventoMotore =
  | { ev: 'pronto' }
  /** Il telefono ha chiuso la pagina per liberare memoria: quello che era in corso e' perso. */
  | { ev: 'riavviato' }
  | { ev: 'ascolto'; id: number; suona: boolean; ora: number; durata: number }
  | { ev: 'erroreAscolto'; id: number; motivo: string }
  | { ev: 'registra'; secondi: number; livello: number }
  | { ev: 'registrato'; secondi: number; dati: string }
  | { ev: 'erroreRegistrazione'; nome: string; motivo: string }

const MOTORE = `
(function () {
  function manda(x) { window.ReactNativeWebView.postMessage(JSON.stringify(x)) }
  function byte(b64) {
    var s = atob(b64), u = new Uint8Array(s.length)
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i)
    return u
  }
  function base64(u) {
    var s = ''
    for (var i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768))
    return btoa(s)
  }
  // iOS: «playback» si sente anche con l'interruttore del silenzioso; con il microfono serve l'altro.
  function sessione(tipo) {
    try { if (navigator.audioSession) navigator.audioSession.type = tipo } catch (e) {}
  }

  // --- Ascolto -------------------------------------------------------------
  var audio = document.createElement('audio')
  audio.preload = 'auto'
  audio.preservesPitch = true
  audio.webkitPreservesPitch = true
  var attuale = 0, indirizzo = '', durata = 0, giro = 0, orologio = 0

  function stato() {
    if (!attuale) return
    var d = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durata
    manda({ ev: 'ascolto', id: attuale, suona: !audio.paused && !audio.ended, ora: audio.ended ? 0 : audio.currentTime, durata: d || 0 })
  }
  function ritmo() {
    clearInterval(orologio)
    if (!audio.paused && !audio.ended) orologio = setInterval(stato, 200)
    stato()
  }
  ;['play', 'pause', 'ended', 'seeked', 'loadedmetadata'].forEach(function (n) { audio.addEventListener(n, ritmo) })

  function libera() {
    giro++
    clearInterval(orologio)
    attuale = 0
    durata = 0
    audio.pause()
    audio.removeAttribute('src')
    if (indirizzo) URL.revokeObjectURL(indirizzo)
    indirizzo = ''
  }

  // Il lettore vuole un indirizzo da cui essere caricato: non funziona scritto dentro la pagina.
  var lettore = null
  function decodificatore() {
    if (!lettore) {
      lettore = new Promise(function (va, no) {
        var s = document.createElement('script')
        s.onload = function () { va(window['ogg-opus-decoder'].OggOpusDecoder) }
        s.onerror = function () { lettore = null; no(new Error('lettore Opus non caricato')) }
        s.src = URL.createObjectURL(new Blob([window.DECODIFICATORE], { type: 'application/javascript' }))
        document.head.appendChild(s)
      })
    }
    return lettore
  }

  function wav(canali, n, hz) {
    var b = new ArrayBuffer(44 + n * 2), v = new DataView(b)
    function scrivi(p, s) { for (var i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)) }
    scrivi(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); scrivi(8, 'WAVEfmt ')
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
    v.setUint32(24, hz, true); v.setUint32(28, hz * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
    scrivi(36, 'data'); v.setUint32(40, n * 2, true)
    for (var i = 0; i < n; i++) {
      var x = 0
      for (var c = 0; c < canali.length; c++) x += canali[c][i]
      x = Math.max(-1, Math.min(1, x / canali.length))
      v.setInt16(44 + i * 2, x * 32767, true)
    }
    return b
  }

  async function carica(c) {
    libera()
    var mio = giro
    attuale = c.id
    try {
      var u = byte(c.dati), blob
      if (u[0] === 0x4f && u[1] === 0x67 && u[2] === 0x67 && u[3] === 0x53) {
        var D = await decodificatore()
        var d = new D({ sampleRate: 24000 })
        await d.ready
        var r = await d.decodeFile(u)
        d.free()
        if (!r.samplesDecoded) throw new Error('nessun suono nel file')
        durata = r.samplesDecoded / r.sampleRate
        blob = new Blob([wav(r.channelData, r.samplesDecoded, r.sampleRate)], { type: 'audio/wav' })
      } else {
        blob = new Blob([u], { type: c.tipo || 'audio/mpeg' })
      }
      if (mio !== giro) return
      indirizzo = URL.createObjectURL(blob)
      sessione('playback')
      audio.src = indirizzo
      audio.defaultPlaybackRate = c.velocita
      audio.playbackRate = c.velocita
      await audio.play()
    } catch (e) {
      // Fermato o cambiato vocale prima che partisse: non e' un guasto.
      if (mio !== giro) return
      libera()
      manda({ ev: 'erroreAscolto', id: c.id, motivo: String((e && e.message) || e) })
    }
  }

  // --- Registrazione -------------------------------------------------------
  var rec = null, tentativo = 0, inizio = 0, battito = 0, codificatore = ''

  function smonta(r) {
    clearInterval(battito)
    if (rec === r) rec = null
    try { r.close().catch(function () {}) } catch (e) {}
    sessione('auto')
  }

  async function registra() {
    if (rec) return
    libera()
    var mio = ++tentativo, r = null
    try {
      sessione('play-and-record')
      if (!codificatore) codificatore = URL.createObjectURL(new Blob([window.CODIFICATORE], { type: 'application/javascript' }))
      r = rec = new Recorder({
        encoderPath: codificatore,
        encoderApplication: 2048,
        encoderSampleRate: 48000,
        encoderBitRate: 24000,
        numberOfChannels: 1,
        mediaTrackConstraints: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      r.ondataavailable = function (u) { r.dati = u }
      await r.start()
      if (mio !== tentativo) { smonta(r); return }
      var occhio = r.audioContext.createAnalyser(), onda = new Uint8Array(256)
      occhio.fftSize = 256
      r.sourceNode.connect(occhio)
      inizio = Date.now()
      battito = setInterval(function () {
        occhio.getByteTimeDomainData(onda)
        var m = 0
        for (var i = 0; i < onda.length; i++) m = Math.max(m, Math.abs(onda[i] - 128))
        manda({ ev: 'registra', secondi: (Date.now() - inizio) / 1000, livello: Math.min(1, m / 64) })
      }, 150)
      manda({ ev: 'registra', secondi: 0, livello: 0 })
    } catch (e) {
      if (r) smonta(r)
      sessione('auto')
      if (mio === tentativo) manda({ ev: 'erroreRegistrazione', nome: String((e && e.name) || ''), motivo: String((e && e.message) || e) })
    }
  }

  async function concludi() {
    var r = rec
    if (!r || r.state !== 'recording') return
    var secondi = (Date.now() - inizio) / 1000
    clearInterval(battito)
    try {
      await r.stop()
      if (!r.dati || !r.dati.length) throw new Error('registrazione vuota')
      manda({ ev: 'registrato', secondi: secondi, dati: base64(r.dati) })
    } catch (e) {
      manda({ ev: 'erroreRegistrazione', nome: '', motivo: String((e && e.message) || e) })
    }
    smonta(r)
  }

  function scarta() {
    tentativo++
    if (rec) smonta(rec)
  }

  window.motore = function (c) {
    if (c.fai === 'carica') carica(c)
    else if (c.fai === 'suona') { sessione('playback'); audio.play().catch(function () {}) }
    else if (c.fai === 'pausa') audio.pause()
    else if (c.fai === 'ferma') libera()
    else if (c.fai === 'vai') { audio.currentTime = c.a; stato() }
    else if (c.fai === 'velocita') { audio.defaultPlaybackRate = c.velocita; audio.playbackRate = c.velocita }
    else if (c.fai === 'registra') registra()
    else if (c.fai === 'concludi') concludi()
    else if (c.fai === 'scarta') scarta()
  }
  manda({ ev: 'pronto' })
})()
`

/** Un testo JavaScript come valore dentro uno <script>. */
const valore = (s: string) => JSON.stringify(s).replace(/<\/script/gi, '<\\/script')

export function paginaMotore(): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<script>${REGISTRATORE}</script>
<script>window.CODIFICATORE = ${valore(CODIFICATORE)}; window.DECODIFICATORE = ${valore(DECODIFICATORE)}</script>
<script>${MOTORE}</script>
</body></html>`
}
