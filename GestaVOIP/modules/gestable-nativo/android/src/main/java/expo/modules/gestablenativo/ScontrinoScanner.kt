package expo.modules.gestablenativo

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.exifinterface.media.ExifInterface
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import kotlin.math.abs
import kotlin.math.max

/**
 * Scanner degli scontrini per le Spese su Android, come ScontrinoScanner.swift su iOS.
 *
 * Usa lo scanner di documenti di Google (ML Kit, dai Google Play services: trova
 * i bordi, ritaglia e raddrizza, senza permesso della fotocamera). «Dalla galleria»
 * apre il selettore di foto di Android. Ogni pagina diventa un JPEG nella cache;
 * la promessa restituisce gli indirizzi file:// (vuota se l'utente annulla).
 */
object ScontrinoScanner {
  const val CODICE_SCANNER = 7301
  const val CODICE_GALLERIA = 7302

  /** Lato lungo massimo e qualita': uno scontrino resta leggibile e pesa 200-600 KB. */
  private const val LATO_MASSIMO = 2000
  private const val QUALITA = 72

  private var promessa: Promise? = null

  fun scansiona(attivita: Activity?, promise: Promise) {
    if (attivita == null) {
      promise.reject("SCANNER_ERRORE", "Nessuna finestra attiva.", null)
      return
    }
    inizia(promise)
    val opzioni = GmsDocumentScannerOptions.Builder()
      .setGalleryImportAllowed(true)
      .setPageLimit(5)
      .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
      .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
      .build()
    GmsDocumentScanning.getClient(opzioni).getStartScanIntent(attivita)
      .addOnSuccessListener { mittente ->
        try {
          attivita.startIntentSenderForResult(mittente, CODICE_SCANNER, null, 0, 0, 0)
        } catch (e: Exception) {
          fallisci(e.message ?: "Scanner non disponibile.")
        }
      }
      .addOnFailureListener { e ->
        // Senza Google Play services (o con poca memoria) lo scanner non c'e': si sceglie una foto.
        if (promessa != null) {
          apriGalleria(attivita) ?: fallisci(e.message ?: "Scanner non disponibile.")
        }
      }
  }

  fun scegliFoto(attivita: Activity?, promise: Promise) {
    if (attivita == null) {
      promise.reject("SCANNER_ERRORE", "Nessuna finestra attiva.", null)
      return
    }
    inizia(promise)
    apriGalleria(attivita) ?: fallisci("Galleria non disponibile.")
  }

  /** Risultato dello scanner o della galleria (da OnActivityResult del modulo). */
  fun risultato(context: Context, codice: Int, esito: Int, dati: Intent?) {
    if (codice != CODICE_SCANNER && codice != CODICE_GALLERIA) {
      return
    }
    val p = promessa ?: return
    promessa = null
    if (esito != Activity.RESULT_OK || dati == null) {
      p.resolve(emptyList<String>())
      return
    }
    // La copia (riduzione e JPEG) non si fa sul thread principale.
    Thread {
      try {
        val sorgenti: List<Uri> = if (codice == CODICE_SCANNER) {
          GmsDocumentScanningResult.fromActivityResultIntent(dati)?.pages?.map { it.imageUri } ?: emptyList()
        } else {
          listOfNotNull(dati.data)
        }
        p.resolve(sorgenti.mapNotNull { salva(context, it) })
      } catch (e: Exception) {
        p.reject("SCANNER_ERRORE", e.message ?: "Scontrino non letto.", e)
      }
    }.start()
  }

  /** Righe di testo dei file indicati (file://), in ordine di lettura (ML Kit, sul telefono). */
  fun righe(context: Context, indirizzi: List<String>): List<String> {
    val lettore = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    try {
      val tutte = mutableListOf<String>()
      for (indirizzo in indirizzi) {
        val immagine = InputImage.fromFilePath(context, Uri.parse(indirizzo))
        val testo = Tasks.await(lettore.process(immagine))
        val pezzi = testo.textBlocks.flatMap { b -> b.lines.mapNotNull { l -> l.boundingBox?.let { l.text to it } } }
        tutte.addAll(unisciRighe(pezzi))
      }
      return tutte
    } finally {
      lettore.close()
    }
  }

  /** Unisce i pezzi alla stessa altezza (colonne di uno scontrino) e li ordina dall'alto. */
  private fun unisciRighe(pezzi: List<Pair<String, Rect>>): List<String> {
    val righe = mutableListOf<MutableList<Pair<String, Rect>>>()
    for (p in pezzi.sortedBy { it.second.exactCenterY() }) {
      val primo = righe.lastOrNull()?.firstOrNull()
      if (primo != null &&
        abs(primo.second.exactCenterY() - p.second.exactCenterY()) < max(primo.second.height(), p.second.height()) * 0.5f
      ) {
        righe.last().add(p)
      } else {
        righe.add(mutableListOf(p))
      }
    }
    return righe.map { r -> r.sortedBy { it.second.left }.joinToString("  ") { it.first } }
  }

  private fun inizia(promise: Promise) {
    // Una richiesta rimasta aperta (scanner chiuso senza risultato) si chiude vuota.
    promessa?.resolve(emptyList<String>())
    promessa = promise
  }

  private fun fallisci(messaggio: String) {
    val p = promessa ?: return
    promessa = null
    p.reject("SCANNER_ERRORE", messaggio, null)
  }

  private fun apriGalleria(attivita: Activity): Unit? {
    val intent = if (Build.VERSION.SDK_INT >= 33) {
      Intent(MediaStore.ACTION_PICK_IMAGES)
    } else {
      Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE)
    }
    return try {
      attivita.startActivityForResult(intent, CODICE_GALLERIA)
    } catch (e: Exception) {
      null
    }
  }

  /** Copia l'immagine nella cache come JPEG ridotto e raddrizzato; indirizzo file:// o null. */
  private fun salva(context: Context, sorgente: Uri): String? {
    val risolutore = context.contentResolver
    val limiti = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    risolutore.openInputStream(sorgente)?.use { BitmapFactory.decodeStream(it, null, limiti) }
    if (limiti.outWidth <= 0 || limiti.outHeight <= 0) {
      return null
    }
    var campione = 1
    while (max(limiti.outWidth, limiti.outHeight) / (campione * 2) >= LATO_MASSIMO) {
      campione *= 2
    }
    var foto = risolutore.openInputStream(sorgente)?.use {
      BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = campione })
    } ?: return null

    val lato = max(foto.width, foto.height)
    if (lato > LATO_MASSIMO) {
      val scala = LATO_MASSIMO.toFloat() / lato
      val ridotta = Bitmap.createScaledBitmap(foto, (foto.width * scala).toInt(), (foto.height * scala).toInt(), true)
      if (ridotta !== foto) foto.recycle()
      foto = ridotta
    }
    val gradi = try {
      risolutore.openInputStream(sorgente)?.use { ExifInterface(it).rotationDegrees } ?: 0
    } catch (e: Exception) {
      0
    }
    if (gradi != 0) {
      val ruotata = Bitmap.createBitmap(foto, 0, 0, foto.width, foto.height, Matrix().apply { postRotate(gradi.toFloat()) }, true)
      if (ruotata !== foto) foto.recycle()
      foto = ruotata
    }
    val file = File(context.cacheDir, "scontrino-${UUID.randomUUID()}.jpg")
    FileOutputStream(file).use { foto.compress(Bitmap.CompressFormat.JPEG, QUALITA, it) }
    foto.recycle()
    return Uri.fromFile(file).toString()
  }
}
