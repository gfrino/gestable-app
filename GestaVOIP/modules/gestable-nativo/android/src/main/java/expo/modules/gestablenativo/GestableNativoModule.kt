package expo.modules.gestablenativo

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * GestABLE nativo su Android: solo la chiamata in arrivo (ChiamataInArrivo.kt).
 * Siri, CarPlay e lo scanner degli scontrini sono solo su iOS (il JavaScript lo sa).
 */
class GestableNativoModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("GestableNativo")

    Events("onRifiutaChiamata")

    OnStartObserving {
      ChiamataInArrivo.suRifiuto = { uuid -> sendEvent("onRifiutaChiamata", mapOf("uuid" to uuid)) }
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
  }
}
