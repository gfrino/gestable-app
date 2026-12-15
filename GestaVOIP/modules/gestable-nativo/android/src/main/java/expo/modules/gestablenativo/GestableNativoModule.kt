package expo.modules.gestablenativo

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * GestABLE nativo su Android: la chiamata in arrivo (ChiamataInArrivo.kt) e lo
 * scanner degli scontrini delle Spese (ScontrinoScanner.kt).
 * Siri, CarPlay e Apple Intelligence sono solo su iOS (il JavaScript lo sa).
 */
class GestableNativoModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("GestableNativo")

    Events("onRifiutaChiamata")

    OnStartObserving {
      ChiamataInArrivo.suRifiuto = { uuid -> sendEvent("onRifiutaChiamata", mapOf("uuid" to uuid)) }
    }

    OnActivityResult { _, risultato ->
      ScontrinoScanner.risultato(context, risultato.requestCode, risultato.resultCode, risultato.data)
    }

    OnStopObserving {
      ChiamataInArrivo.suRifiuto = null
    }

    Function("mostraChiamataInArrivo") { uuid: String, nome: String, numero: String ->
      ChiamataInArrivo.mostra(context, uuid, nome, numero)
    }

    Function("togliChiamataInArrivo") {
      ChiamataInArrivo.togli(context)
    }

    Function("microfonoInChiamata") {
      ChiamataInArrivo.microfono(context)
    }

    Function("schermoInteroConsentito") {
      ChiamataInArrivo.schermoInteroConsentito(context)
    }

    Function("apriPermessoSchermoIntero") {
      if (Build.VERSION.SDK_INT >= 34) {
        val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
      }
    }

    /** Durante una chiamata l'app si mostra sopra lo schermo bloccato; finita, non piu'. */
    Function("sopraBlocco") { attivo: Boolean ->
      val attivita = appContext.currentActivity ?: return@Function
      attivita.runOnUiThread {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
          attivita.setShowWhenLocked(attivo)
          attivita.setTurnScreenOn(attivo)
        }
      }
    }

    /** Spese: scanner degli scontrini di Google (o una foto dalla galleria dove non c'e'). */
    Function("scannerScontrini") {
      true
    }

    AsyncFunction("scansionaScontrino") { promise: Promise ->
      ScontrinoScanner.scansiona(appContext.currentActivity, promise)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("scegliFotoScontrino") { promise: Promise ->
      ScontrinoScanner.scegliFoto(appContext.currentActivity, promise)
    }.runOnQueue(Queues.MAIN)

    /** Testo degli scontrini (riconoscimento del testo di ML Kit, sul telefono). */
    AsyncFunction("leggiTestoScontrino") { pagine: List<String> ->
      ScontrinoScanner.righe(context, pagine)
    }
  }
}
