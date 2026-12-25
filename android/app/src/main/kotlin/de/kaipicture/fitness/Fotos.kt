package de.kaipicture.fitness

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import androidx.exifinterface.media.ExifInterface
import de.kaipicture.fitness.kern.RpcFehler
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Base64
import java.util.UUID

/**
 * Foto-Speicher (nur lokal, nie Netz): App-privates Verzeichnis `filesDir/fotos`, Referenz `foto-<uuid>`.
 * Jedes Bild wird beim Aufnehmen/Speichern neu als JPEG kodiert (Drehung nach EXIF angewandt, Metadaten wie GPS entfallen)
 * und auf höchstens 1600 px Kantenlänge verkleinert (wie die Web-Fassung, foto.ts).
 */
class Fotos(context: Context) {
    private val dir = File(context.applicationContext.filesDir, "fotos").also { it.mkdirs() }

    fun speichere(base64: String): String {
        val roh = try { Base64.getDecoder().decode(base64) } catch (_: IllegalArgumentException) { throw RpcFehler("Bild ungültig") }
        val jpeg = normalisiere(roh) ?: throw RpcFehler("Bild nicht lesbar")
        val ref = "foto-" + UUID.randomUUID()
        File(dir, "$ref.jpg").writeBytes(jpeg)
        return ref
    }

    fun lade(ref: String): String? {
        val f = datei(ref) ?: return null
        return if (f.isFile) Base64.getEncoder().encodeToString(f.readBytes()) else null
    }

    fun loesche(ref: String) { datei(ref)?.delete() }

    private fun datei(ref: String): File? = if (REF.matches(ref)) File(dir, "$ref.jpg") else null

    companion object {
        private val REF = Regex("^foto-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
        const val MAX_KANTE = 1600
        const val MAX_EINGABE_BYTES = 40 * 1024 * 1024

        /** Bild → JPEG (Qualität 88, gedreht, ≤ 1600 px); null bei nicht lesbaren Daten. */
        fun normalisiere(roh: ByteArray): ByteArray? {
            if (roh.isEmpty() || roh.size > MAX_EINGABE_BYTES) return null
            val grenzen = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(roh, 0, roh.size, grenzen)
            if (grenzen.outWidth <= 0 || grenzen.outHeight <= 0) return null
            var stufe = 1
            while (maxOf(grenzen.outWidth, grenzen.outHeight) / (stufe * 2) >= MAX_KANTE) stufe *= 2
            val bmp = BitmapFactory.decodeByteArray(roh, 0, roh.size, BitmapFactory.Options().apply { inSampleSize = stufe }) ?: return null
            val drehung = try {
                when (ExifInterface(ByteArrayInputStream(roh)).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
            } catch (_: Exception) { 0f }
            val faktor = minOf(1f, MAX_KANTE.toFloat() / maxOf(bmp.width, bmp.height))
            val m = Matrix().apply { if (drehung != 0f) postRotate(drehung); if (faktor < 1f) postScale(faktor, faktor) }
            val fertig = if (drehung != 0f || faktor < 1f) Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true) else bmp
            val aus = ByteArrayOutputStream()
            fertig.compress(Bitmap.CompressFormat.JPEG, 88, aus)
            if (fertig !== bmp) bmp.recycle()
            fertig.recycle()
            return aus.toByteArray()
        }
    }
}
