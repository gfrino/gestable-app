/**
 * Tono di chiamata su iPhone.
 *
 * Mentre l'altro non ha ancora risposto, la libreria di Twilio suona da sola
 * un tono (TwilioVoiceReactNative+CallKit.m, playRingback) leggendo
 * «ringtone.wav» dal bundle dell'app. Su Android il file e' nella libreria; su
 * iOS no: senza questo plugin non suona niente e, sulle linee che non mandano
 * lo squillo (VoipTel), si sente silenzio fino alla risposta.
 *
 * Il plugin copia il file della libreria nel progetto iOS e lo aggiunge alle
 * risorse dell'app. Non cambia il codice JavaScript: resta fuori dall'impronta
 * per gli OTA (fingerprint.config.js), cosi' le build 1.5.0 continuano a
 * ricevere gli aggiornamenti.
 */

const fs = require('fs')
const path = require('path')
const { IOSConfig, withDangerousMod, withXcodeProject } = require('expo/config-plugins')

const NOME = 'ringtone.wav'

function origine(projectRoot) {
  const pacchetto = require.resolve('@twilio/voice-react-native-sdk/package.json', { paths: [projectRoot] })
  const file = path.join(path.dirname(pacchetto), 'android', 'src', 'main', 'res', 'raw', NOME)
  if (!fs.existsSync(file)) {
    throw new Error(`tono-chiamata-ios: ${file} non c'e' piu', controllare la libreria Twilio.`)
  }
  return file
}

function conFile(config) {
  return withDangerousMod(config, [
    'ios',
    (cfg) => {
      const nome = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot)
      fs.copyFileSync(origine(cfg.modRequest.projectRoot), path.join(cfg.modRequest.platformProjectRoot, nome, NOME))
      return cfg
    },
  ])
}

function conProgetto(config) {
  return withXcodeProject(config, (cfg) => {
    const progetto = cfg.modResults
    const nome = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot)
    const percorso = `${nome}/${NOME}`
    if (!progetto.hasFile(percorso)) {
      IOSConfig.XcodeUtils.addResourceFileToGroup({ filepath: percorso, groupName: nome, project: progetto, isBuildFile: true })
    }
    return cfg
  })
}

module.exports = function tonoChiamataIos(config) {
  return conProgetto(conFile(config))
}
