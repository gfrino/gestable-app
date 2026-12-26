package expo.modules.gestablenativo

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.os.SystemClock
import android.util.Log
import expo.modules.notifications.service.ExpoFirebaseMessagingService
import org.json.JSONObject
import kotlin.concurrent.thread

/**
 * Notifiche dei messaggi con il logo del modulo da cui arrivano: a destra la «G» di GestABLE
 * con il logo piccolo nell'angolo (WhatsApp, calendario, helpdesk...).
 *
 * Prende il posto del servizio di expo-notifications e gli lascia fare tutto (chiamate, chat
 * lette, tocco): ad app chiusa la notifica la mostra Firebase, ad app aperta Expo. Qui si
 * aggiunge solo il logo alla notifica gia' comparsa, senza suonare di nuovo. L'immagine non
 * passa dal server (`richContent`): Firebase la mostrerebbe a tutta larghezza al posto del testo.
 * Se qualcosa non va, la notifica resta com'e'.
 */
class NotificheConLogo : ExpoFirebaseMessagingService() {
  override fun handleIntent(intent: Intent) {
    val titolo = intent.getStringExtra("gcm.notification.title") ?: intent.getStringExtra("gcm.n.title")
      ?: intent.getStringExtra("title")
    val testo = intent.getStringExtra("gcm.notification.body") ?: intent.getStringExtra("gcm.n.body")
      ?: intent.getStringExtra("message")
    val dati = intent.getStringExtra("body")
    val inPrimoPiano = inPrimoPiano()
    super.handleIntent(intent)
    if (titolo == null || dati == null) {
      return
    }
    val modulo = LogoModulo.modulo(this, dati) ?: return
    if (inPrimoPiano) {
      // Se mostrarla lo decide il JavaScript (fino a 3 secondi): si aspetta senza bloccare le altre.
      val app = applicationContext
      thread { LogoModulo.aggiungi(app, modulo, titolo, testo, 3500) }
    } else {
      LogoModulo.aggiungi(this, modulo, titolo, testo, 1500)
    }
  }

  private fun inPrimoPiano(): Boolean {
    val stato = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(stato)
    return stato.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }
}

internal object LogoModulo {
  private const val PAUSA = 60L

  /** Il modulo della notifica (nome del logo in loghi/android), o null se non ne ha uno. */
  fun modulo(context: Context, dati: String): String? = try {
    val tabella = JSONObject(context.assets.open("moduli.json").bufferedReader().use { it.readText() })
    scegli(JSONObject(dati), tabella)
  } catch (e: Exception) {
    Log.w("GestABLE", "logo del modulo: dati non letti", e)
    null
  }

  fun scegli(dati: JSONObject, tabella: JSONObject): String? {
    if (dati.optString("channel_type") == "whatsapp") {
      return "whatsapp"
    }
    val nome = tabella.getJSONObject("tipi").optString(dati.optString("kind"))
      .ifEmpty { tabella.getJSONObject("modelli").optString(dati.optString("model")) }
    return nome.ifEmpty { null }
  }

  /** Aspetta che la notifica compaia e la aggiorna con il logo a destra. */
  fun aggiungi(context: Context, modulo: String, titolo: String, testo: String?, attesa: Long) {
    try {
      val gestore = context.getSystemService(NotificationManager::class.java) ?: return
      val fine = SystemClock.elapsedRealtime() + attesa
      while (true) {
        val trovata = gestore.activeNotifications
          .filter { corrisponde(it.notification, titolo, testo) }
          .maxByOrNull { it.postTime }
        if (trovata != null) {
          val logo = context.assets.open("android/modulo_$modulo.png").use { BitmapFactory.decodeStream(it) } ?: return
          val nuova = Notification.Builder.recoverBuilder(context, trovata.notification)
            .setLargeIcon(Icon.createWithBitmap(logo))
            .setOnlyAlertOnce(true)
            .build()
          gestore.notify(trovata.tag, trovata.id, nuova)
          return
        }
        if (SystemClock.elapsedRealtime() >= fine) {
          return
        }
        Thread.sleep(PAUSA)
      }
    } catch (e: Exception) {
      Log.w("GestABLE", "logo del modulo non aggiunto", e)
    }
  }

  private fun corrisponde(n: Notification, titolo: String, testo: String?): Boolean =
    n.getLargeIcon() == null &&
      n.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() == titolo &&
      (testo == null || n.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() == testo)
}
