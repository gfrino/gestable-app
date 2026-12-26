// Android: il Kotlin che compila i moduli nativi. React Native 0.8x fissa il plugin Gradle di Kotlin
// alla 2.1.20, ma lo SDK Stripe Terminal 6 e' compilato con Kotlin 2.3 e il compilatore 2.1
// non sa leggerlo («Internal compiler error»). Qui fissiamo il plugin alla stessa versione di
// android.kotlinVersion (expo-build-properties), che Expo accetta da 2.3 in su.
const { withProjectBuildGradle } = require('expo/config-plugins');

module.exports = function withKotlinAndroid(config, { version }) {
  return withProjectBuildGradle(config, (cfg) => {
    const vecchio = "classpath('org.jetbrains.kotlin:kotlin-gradle-plugin')";
    if (cfg.modResults.contents.includes(vecchio)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        vecchio,
        `classpath('org.jetbrains.kotlin:kotlin-gradle-plugin:${version}')`,
      );
    }
    return cfg;
  });
};
