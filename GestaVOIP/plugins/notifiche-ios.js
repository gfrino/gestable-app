/**
 * iPhone: il logo del modulo a destra delle notifiche, con due estensioni.
 *  - «NotificheGestable» (Notification Service Extension) allega il logo alla notifica.
 *  - «NotificaAperta» (Notification Content Extension) lo mostra piccolo quando la notifica
 *    si tiene premuta; senza, iOS lo metterebbe a tutta larghezza.
 * Il codice e' in ./notifiche-ios, i loghi e la tabella dei moduli in
 * modules/gestable-nativo/loghi (la stessa tabella di Android, NotificheConLogo.kt).
 *
 * Ogni estensione ha un suo identificativo e un suo profilo: EAS li crea leggendo
 * extra.eas.build.experimental.ios.appExtensions, che si dichiara qui sotto.
 */

const fs = require('fs')
const path = require('path')
const { withDangerousMod, withXcodeProject } = require('expo/config-plugins')

const SWIFT = path.join(__dirname, 'notifiche-ios')
const LOGHI = path.join(__dirname, '..', 'modules', 'gestable-nativo', 'loghi')
const IOS_MINIMO = '16.4'

const immagini = () => fs.readdirSync(path.join(LOGHI, 'ios')).filter((f) => f.endsWith('.png')).sort()

const ESTENSIONI = [
  {
    nome: 'NotificheGestable',
    suffisso: 'notifiche',
    swift: 'NotificationService.swift',
    punto: 'com.apple.usernotifications.service',
    classe: 'NotificationService',
    risorse: () => ['moduli.json', ...immagini()],
  },
  {
    nome: 'NotificaAperta',
    suffisso: 'notifica-aperta',
    swift: 'NotificaAperta.swift',
    punto: 'com.apple.usernotifications.content-extension',
    classe: 'NotificaAperta',
    // La categoria la mette NotificationService.swift.
    attributi: `
    <key>NSExtensionAttributes</key>
    <dict>
      <key>UNNotificationExtensionCategory</key>
      <string>gestable-modulo</string>
      <key>UNNotificationExtensionInitialContentSizeRatio</key>
      <real>0.13</real>
    </dict>`,
    risorse: () => [],
    // Va collegata a mano: il codice ne usa solo il protocollo, quindi il linker la scarterebbe e iOS
    // non riuscirebbe ad aprire l'estensione (notifica aperta con la fascia vuota).
    librerie: ['UserNotificationsUI'],
  },
]

const info = ({ punto, classe, attributi = '' }) => `<?xml version="1.0" encoding="UTF-8"?>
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
  <dict>${attributi}
    <key>NSExtensionPointIdentifier</key>
    <string>${punto}</string>
    <key>NSExtensionPrincipalClass</key>
    <string>$(PRODUCT_MODULE_NAME).${classe}</string>
  </dict>
</dict>
</plist>
`

function conFile(config, estensione) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const { nome, swift, risorse } = estensione
      const cartella = path.join(cfg.modRequest.platformProjectRoot, nome)
      await fs.promises.mkdir(cartella, { recursive: true })
      await fs.promises.writeFile(path.join(cartella, `${nome}-Info.plist`), info(estensione))
      await fs.promises.copyFile(path.join(SWIFT, swift), path.join(cartella, swift))
      for (const file of risorse()) {
        const origine = file.endsWith('.png') ? path.join(LOGHI, 'ios', file) : path.join(LOGHI, file)
        await fs.promises.copyFile(origine, path.join(cartella, file))
      }
      return cfg
    },
  ])
}

function conTarget(config, { nome, swift, risorse, librerie = [] }, identificativo) {
  return withXcodeProject(config, (cfg) => {
    const progetto = cfg.modResults
    if (progetto.pbxTargetByName(nome) || progetto.pbxTargetByName(`"${nome}"`)) {
      return cfg
    }
    // Senza queste sezioni la libreria xcode non collega la dipendenza dell'app dall'estensione.
    const oggetti = progetto.hash.project.objects
    oggetti.PBXTargetDependency = oggetti.PBXTargetDependency || {}
    oggetti.PBXContainerItemProxy = oggetti.PBXContainerItemProxy || {}

    const gruppo = progetto.addPbxGroup([`${nome}-Info.plist`], nome, nome)
    progetto.addToPbxGroup(gruppo.uuid, progetto.getFirstProject().firstProject.mainGroup)

    const target = progetto.addTarget(nome, 'app_extension', nome, identificativo)
    progetto.addBuildPhase([], 'PBXSourcesBuildPhase', 'Sources', target.uuid)
    progetto.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid)
    progetto.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid)
    progetto.addSourceFile(swift, { target: target.uuid }, gruppo.uuid)
    for (const file of risorse()) {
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
        ...(librerie.length && {
          OTHER_LDFLAGS: `"$(inherited) ${librerie.map((l) => `-framework ${l}`).join(' ')}"`,
        }),
      })
    }
    return cfg
  })
}

module.exports = function notificheIos(config) {
  const estensioni = ESTENSIONI.map((e) => ({
    ...e,
    identificativo: `${config.ios.bundleIdentifier}.${e.suffisso}`,
  }))
  const eas = (config.extra = config.extra || {}).eas || {}
  const altre = (eas.build?.experimental?.ios?.appExtensions || []).filter(
    (a) => !estensioni.some((e) => e.nome === a.targetName),
  )
  config.extra.eas = {
    ...eas,
    build: {
      ...eas.build,
      experimental: {
        ...eas.build?.experimental,
        ios: {
          ...eas.build?.experimental?.ios,
          appExtensions: [
            ...altre,
            ...estensioni.map((e) => ({ targetName: e.nome, bundleIdentifier: e.identificativo })),
          ],
        },
      },
    },
  }
  return estensioni.reduce((cfg, e) => conTarget(conFile(cfg, e), e, e.identificativo), config)
}
