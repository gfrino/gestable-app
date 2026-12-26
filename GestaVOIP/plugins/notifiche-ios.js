/**
 * iPhone: estensione «NotificheGestable» (Notification Service Extension), che aggiunge
 * a destra delle notifiche il logo del modulo da cui arrivano. Il codice e' in
 * ./notifiche-ios, i loghi e la tabella dei moduli in modules/gestable-nativo/loghi
 * (la stessa tabella di Android, NotificheConLogo.kt).
 *
 * L'estensione ha un suo identificativo e un suo profilo: EAS li crea leggendo
 * extra.eas.build.experimental.ios.appExtensions, che si dichiara qui sotto.
 */

const fs = require('fs')
const path = require('path')
const { withDangerousMod, withXcodeProject } = require('expo/config-plugins')

const NOME = 'NotificheGestable'
const SWIFT = path.join(__dirname, 'notifiche-ios', 'NotificationService.swift')
const LOGHI = path.join(__dirname, '..', 'modules', 'gestable-nativo', 'loghi')
const IOS_MINIMO = '16.4'

const immagini = () => fs.readdirSync(path.join(LOGHI, 'ios')).filter((f) => f.endsWith('.png')).sort()

const INFO = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key>
  <string>GestABLE</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
  <key>CFBundleShortVersionString</key>
  <string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key>
  <string>$(CURRENT_PROJECT_VERSION)</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.usernotifications.service</string>
    <key>NSExtensionPrincipalClass</key>
    <string>$(PRODUCT_MODULE_NAME).NotificationService</string>
  </dict>
</dict>
</plist>
`

function conFile(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const cartella = path.join(cfg.modRequest.platformProjectRoot, NOME)
      await fs.promises.mkdir(cartella, { recursive: true })
      await fs.promises.writeFile(path.join(cartella, `${NOME}-Info.plist`), INFO)
      await fs.promises.copyFile(SWIFT, path.join(cartella, 'NotificationService.swift'))
      await fs.promises.copyFile(path.join(LOGHI, 'moduli.json'), path.join(cartella, 'moduli.json'))
      for (const file of immagini()) {
        await fs.promises.copyFile(path.join(LOGHI, 'ios', file), path.join(cartella, file))
      }
      return cfg
    },
  ])
}

function conTarget(config, identificativo) {
  return withXcodeProject(config, (cfg) => {
    const progetto = cfg.modResults
    if (progetto.pbxTargetByName(NOME) || progetto.pbxTargetByName(`"${NOME}"`)) {
      return cfg
    }
    // Senza queste sezioni la libreria xcode non collega la dipendenza dell'app dall'estensione.
    const oggetti = progetto.hash.project.objects
    oggetti.PBXTargetDependency = oggetti.PBXTargetDependency || {}
    oggetti.PBXContainerItemProxy = oggetti.PBXContainerItemProxy || {}

    const risorse = ['moduli.json', ...immagini()]
    const gruppo = progetto.addPbxGroup([`${NOME}-Info.plist`], NOME, NOME)
    progetto.addToPbxGroup(gruppo.uuid, progetto.getFirstProject().firstProject.mainGroup)

    const target = progetto.addTarget(NOME, 'app_extension', NOME, identificativo)
    progetto.addBuildPhase([], 'PBXSourcesBuildPhase', 'Sources', target.uuid)
    progetto.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid)
    progetto.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid)
    progetto.addSourceFile('NotificationService.swift', { target: target.uuid }, gruppo.uuid)
    for (const file of risorse) {
      const f = progetto.addFile(file, gruppo.uuid, {
        target: target.uuid,
        lastKnownFileType: file.endsWith('.png') ? 'image.png' : 'text.json',
      })
      f.uuid = progetto.generateUuid()
      f.target = target.uuid
      progetto.addToPbxBuildFileSection(f)
      progetto.addToPbxResourcesBuildPhase(f)
    }

    const lista = progetto.pbxXCConfigurationList()[target.pbxNativeTarget.buildConfigurationList]
    const configurazioni = progetto.pbxXCBuildConfigurationSection()
    for (const { value } of lista.buildConfigurations) {
      Object.assign(configurazioni[value].buildSettings, {
        APPLICATION_EXTENSION_API_ONLY: 'YES',
        CLANG_ENABLE_MODULES: 'YES',
        CODE_SIGN_STYLE: 'Automatic',
        CURRENT_PROJECT_VERSION: `"${cfg.ios?.buildNumber || '1'}"`,
        GENERATE_INFOPLIST_FILE: 'NO',
        IPHONEOS_DEPLOYMENT_TARGET: IOS_MINIMO,
        MARKETING_VERSION: `"${cfg.version || '1.0'}"`,
        SWIFT_VERSION: '5.0',
        TARGETED_DEVICE_FAMILY: '"1"',
      })
    }
    return cfg
  })
}

module.exports = function notificheIos(config) {
  const identificativo = `${config.ios.bundleIdentifier}.notifiche`
  const eas = (config.extra = config.extra || {}).eas || {}
  const estensioni = eas.build?.experimental?.ios?.appExtensions || []
  config.extra.eas = {
    ...eas,
    build: {
      ...eas.build,
      experimental: {
        ...eas.build?.experimental,
        ios: {
          ...eas.build?.experimental?.ios,
          appExtensions: [
            ...estensioni.filter((e) => e.targetName !== NOME),
            { targetName: NOME, bundleIdentifier: identificativo },
          ],
        },
      },
    },
  }
  return conTarget(conFile(config), identificativo)
}
