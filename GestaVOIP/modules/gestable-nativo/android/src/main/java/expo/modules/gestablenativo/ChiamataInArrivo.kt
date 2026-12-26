package expo.modules.gestablenativo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import io.wazo.callkeep.Constants
import io.wazo.callkeep.VoiceConnectionService

/**
 * La chiamata in arrivo su Android (modo «self-managed» di ConnectionService, react-native-callkeep).
 *
 * In questo modo Android non disegna nulla: la schermata la fa l'app. Qui c'e' la notifica di
 * chiamata (CallStyle) che squilla con la suoneria del telefono, compare a tutto schermo con il
 * telefono bloccato e ha Rispondi e Rifiuta:
 * - Rispondi e il tocco aprono l'app su gestavoip://chiamata (la schermata della chiamata), con
 *   «azione=rispondi»: risponde il JavaScript (src/voip/telefono.ts);
 * - Rifiuta chiude la connessione di Telecom anche se il JavaScript non c'e' piu'; CallKeep lo
 *   dice al JavaScript (endCall), che rifiuta l'INVITE SIP.
 */
object ChiamataInArrivo {
  // Il suono di un canale non si puo' cambiare dopo che e' stato creato: per la
  // suoneria di GestABLE (res/raw/squillo_gestable) serve un canale nuovo, e il
  // vecchio «chiamate» (suoneria del telefono) si toglie.
  const val CANALE = "chiamate_squillo_gestable"
  private const val CANALE_VECCHIO = "chiamate"
  private const val CANALE_IN_CORSO = "chiamata_in_corso"
  private const val ID_NOTIFICA = 4711
  const val EXTRA_UUID = "uuid"

  /** Avvisa il modulo (se il JavaScript c'e') quando l'utente rifiuta dalla notifica. */
  var suRifiuto: ((String) -> Unit)? = null

  private fun gestore(context: Context) = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  private fun canali(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = gestore(context)
    if (nm.getNotificationChannel(CANALE_VECCHIO) != null) {
      nm.deleteNotificationChannel(CANALE_VECCHIO)
    }
    if (nm.getNotificationChannel(CANALE) == null) {
      val audio = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
      val canale = NotificationChannel(CANALE, "Chiamate in arrivo", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Squillo e schermata delle chiamate di GestABLE"
        // Suoneria serena di GestABLE; chi vuole altro la cambia nelle impostazioni del canale.
        setSound(Uri.parse("android.resource://${context.packageName}/raw/squillo_gestable"), audio)
        enableVibration(true)
        vibrationPattern = longArrayOf(0, 1000, 1000)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      }
      nm.createNotificationChannel(canale)
    }
    if (nm.getNotificationChannel(CANALE_IN_CORSO) == null) {
      nm.createNotificationChannel(
        NotificationChannel(CANALE_IN_CORSO, "Chiamata in corso", NotificationManager.IMPORTANCE_LOW).apply {
          setSound(null, null)
        },
      )
    }
  }

  private fun apriApp(context: Context, uuid: String, azione: String, codice: Int): PendingIntent {
    val uri = Uri.parse("gestavoip://chiamata?uuid=${Uri.encode(uuid)}&azione=$azione")
    val intent = Intent(Intent.ACTION_VIEW, uri).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    return PendingIntent.getActivity(context, codice, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun mostra(context: Context, uuid: String, nome: String, numero: String) {
    canali(context)
    val rifiuta = PendingIntent.getBroadcast(
      context,
      2,
      Intent(context, RifiutaChiamata::class.java).putExtra(EXTRA_UUID, uuid),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val rispondi = apriApp(context, uuid, "rispondi", 1)
    val schermata = apriApp(context, uuid, "mostra", 0)
    val chi = Person.Builder().setName(nome.ifBlank { numero.ifBlank { "GestABLE" } }).setImportant(true).build()
    val notifica = NotificationCompat.Builder(context, CANALE)
      .setSmallIcon(android.R.drawable.sym_call_incoming)
      .setContentTitle(nome.ifBlank { numero })
      .setContentText(if (nome.isNotBlank() && numero.isNotBlank()) numero else "GestABLE")
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setContentIntent(schermata)
      .setFullScreenIntent(schermata, true)
      .setStyle(NotificationCompat.CallStyle.forIncomingCall(chi, rifiuta, rispondi))
      .build()
    // Lo squillo si ripete finche' la notifica c'e'.
    notifica.flags = notifica.flags or Notification.FLAG_INSISTENT
    gestore(context).notify(ID_NOTIFICA, notifica)
  }

  fun togli(context: Context) {
    gestore(context).cancel(ID_NOTIFICA)
  }

  /** Android 14+: la schermata intera va consentita dall'utente (Impostazioni > App > GestABLE). */
  fun schermoInteroConsentito(context: Context): Boolean =
    Build.VERSION.SDK_INT < 34 || gestore(context).canUseFullScreenIntent()

  /**
   * Chiamata risposta: il servizio in primo piano di CallKeep (solo «phoneCall» mentre squilla)
   * aggiunge il microfono, cosi' l'audio continua anche con l'app in secondo piano. Android lo
   * permette solo con l'app in primo piano: lo chiama il JavaScript appena ha risposto.
   */
  fun microfono(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return true
    val servizio = VoiceConnectionService.currentConnectionService ?: return false
    canali(context)
    val notifica = NotificationCompat.Builder(context, CANALE_IN_CORSO)
      .setSmallIcon(android.R.drawable.sym_action_call)
      .setContentTitle("Chiamata in corso")
      .setContentText("GestABLE")
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setContentIntent(apriApp(context, "", "mostra", 3))
      .build()
    return try {
      servizio.startForeground(
        Constants.FOREGROUND_SERVICE_NOTIFICATION_ID,
        notifica,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
      )
      true
    } catch (e: Exception) {
      false
    }
  }
}

/** «Rifiuta» nella notifica: chiude la chiamata in Telecom e la notifica. */
class RifiutaChiamata : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val uuid = intent.getStringExtra(ChiamataInArrivo.EXTRA_UUID) ?: return
    ChiamataInArrivo.togli(context)
    VoiceConnectionService.getConnection(uuid)?.onReject()
    ChiamataInArrivo.suRifiuto?.invoke(uuid)
  }
}
