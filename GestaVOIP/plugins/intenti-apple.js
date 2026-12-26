/**
 * Azioni di GestABLE per Siri, Apple Intelligence, Spotlight e Comandi rapidi (iOS 18+).
 *
 * Le App Intents devono stare nel target dell'app (lo strumento che estrae i
 * metadati non legge i pod): i file Swift sono in ./plugins/intenti e qui si
 * copiano in ios/<app>/Intenti, con le frasi e le risposte in inglese e italiano
 * (<lingua>.lproj/Localizable.strings e AppShortcuts.strings).
 *
 * Le azioni leggono Odoo da Swift con la sessione dell'app (portachiavi e cookie):
 * vedi plugins/intenti/OdooIntenti.swift.
 */

const fs = require('fs')
const path = require('path')
const { IOSConfig, withDangerousMod, withXcodeProject } = require('expo/config-plugins')

const ORIGINE = path.join(__dirname, 'intenti')
const SWIFT = ['OdooIntenti.swift', 'EntitaGestable.swift', 'AzioniGestable.swift', 'ScorciatoieGestable.swift']
const TESTI = {
  en: ['Localizable.strings'],
  it: ['Localizable.strings', 'AppShortcuts.strings'],
}

function conFile(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const nome = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot)
      const app = path.join(cfg.modRequest.platformProjectRoot, nome)
      await fs.promises.mkdir(path.join(app, 'Intenti'), { recursive: true })
      for (const file of SWIFT) {
        await fs.promises.copyFile(path.join(ORIGINE, file), path.join(app, 'Intenti', file))
      }
      for (const [lingua, files] of Object.entries(TESTI)) {
        const cartella = path.join(app, 'Supporting', `${lingua}.lproj`)
        await fs.promises.mkdir(cartella, { recursive: true })
        for (const file of files) {
          await fs.promises.copyFile(path.join(ORIGINE, `${lingua}.lproj`, file), path.join(cartella, file))
        }
      }
      return cfg
    },
  ])
}

function conProgetto(config) {
  return withXcodeProject(config, (cfg) => {
    const progetto = cfg.modResults
    const nome = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot)
    IOSConfig.XcodeUtils.ensureGroupRecursively(progetto, `${nome}/Intenti`)
    for (const file of SWIFT) {
      const percorso = `${nome}/Intenti/${file}`
      if (!progetto.hasFile(percorso)) {
        IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath: percorso, groupName: `${nome}/Intenti`, project: progetto })
      }
    }
    // Stesso schema di plugins/carplay-siri.js (AppIntentVocabulary.plist).
    for (const [lingua, files] of Object.entries(TESTI)) {
      const gruppo = `${nome}/Supporting/${lingua}.lproj`
      const nodo = IOSConfig.XcodeUtils.ensureGroupRecursively(progetto, gruppo)
      for (const file of files) {
        if (!nodo?.children.some(({ comment }) => comment === file)) {
          IOSConfig.XcodeUtils.addResourceFileToGroup({
            filepath: `${lingua}.lproj/${file}`,
            groupName: gruppo,
            project: progetto,
            isBuildFile: true,
          })
        }
      }
    }
    // L'italiano fra le lingue del progetto, perche' Xcode compili le sue frasi di Siri.
    const radice = progetto.pbxProjectSection()[progetto.getFirstProject().uuid]
    if (radice && Array.isArray(radice.knownRegions) && !radice.knownRegions.includes('it')) {
      radice.knownRegions.push('it')
    }
    return cfg
  })
}

module.exports = function intentiApple(config) {
  return conProgetto(conFile(config))
}
