/**
 * Scrive src/ui/vocale/librerie.ts: le librerie che leggono e registrano i
 * vocali (OGG/Opus, il formato di WhatsApp) dentro la pagina del motore.
 * Stanno nel codice dell'app, cosi' funzionano senza rete e arrivano via OTA.
 *
 * Uso: in una cartella vuota `npm i opus-recorder@8.0.5 ogg-opus-decoder@1.7.5`,
 * poi `node scripts/genera-librerie-vocali.mjs <cartella>/node_modules`.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const moduli = process.argv[2]
if (!moduli) {
  throw new Error('Manca la cartella node_modules')
}
const leggi = (f) => readFileSync(join(moduli, f), 'utf8').replace(/\n?\/\/# sourceMappingURL=.*\s*$/, '')
const versione = (p) => JSON.parse(readFileSync(join(moduli, p, 'package.json'), 'utf8')).version
const testo = (s) => JSON.stringify(s).replace(/<\/script/gi, '<\\\\/script').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

writeFileSync(
  new URL('../src/ui/vocale/librerie.ts', import.meta.url),
  `// File generato da scripts/genera-librerie-vocali.mjs: non modificarlo a mano.
// opus-recorder ${versione('opus-recorder')} (MIT, con libopus e speexdsp: BSD) e ogg-opus-decoder ${versione('ogg-opus-decoder')} (MIT, con libopus: BSD).

/** Registratore: microfono -> pagine OGG/Opus. */
export const REGISTRATORE = ${testo(leggi('opus-recorder/dist/recorder.min.js'))}

/** Codificatore Opus del registratore (gira come AudioWorklet o Worker). */
export const CODIFICATORE = ${testo(leggi('opus-recorder/dist/encoderWorker.min.js'))}

/** Lettore OGG/Opus: iOS da solo non lo legge su tutte le versioni. */
export const DECODIFICATORE = ${testo(leggi('ogg-opus-decoder/dist/ogg-opus-decoder.min.js'))}
`,
)
