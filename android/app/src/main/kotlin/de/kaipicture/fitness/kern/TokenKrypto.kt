package de.kaipicture.fitness.kern

import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

fun interface SchluesselQuelle {
    fun schluessel(): SecretKey
}

/**
 * AES-256-GCM für Token im Ruhezustand. Format: Base64(IV(12) ‖ Chiffretext ‖ Tag). `kontext` fließt als zugehörige Daten (AAD)
 * ein, damit ein Wert nicht unter einem anderen Namen entschlüsselt werden kann. Der Schlüssel liegt im Android Keystore
 * (`TokenSpeicher`); die IV vergibt der Cipher selbst (Keystore verlangt zufällige IVs).
 */
class TokenKrypto(private val quelle: SchluesselQuelle) {
    fun verschluessele(klar: String, kontext: String): String {
        val c = Cipher.getInstance(TRANSFORMATION)
        c.init(Cipher.ENCRYPT_MODE, quelle.schluessel())
        c.updateAAD(kontext.toByteArray(Charsets.UTF_8))
        val iv = c.iv
        check(iv.size == IV_LAENGE) { "unerwartete IV-Länge" }
        val ct = c.doFinal(klar.toByteArray(Charsets.UTF_8))
        return Base64.getEncoder().encodeToString(iv + ct)
    }

    /** Wirft `IllegalArgumentException` bei beschädigten/fremden Daten (Aufrufer behandelt das wie „abgemeldet“). */
    fun entschluessele(verschluesselt: String, kontext: String): String {
        val roh = try { Base64.getDecoder().decode(verschluesselt) } catch (e: IllegalArgumentException) { throw IllegalArgumentException("Format") }
        require(roh.size > IV_LAENGE + 16) { "Format" }
        val c = Cipher.getInstance(TRANSFORMATION)
        c.init(Cipher.DECRYPT_MODE, quelle.schluessel(), GCMParameterSpec(128, roh, 0, IV_LAENGE))
        c.updateAAD(kontext.toByteArray(Charsets.UTF_8))
        return try {
            String(c.doFinal(roh, IV_LAENGE, roh.size - IV_LAENGE), Charsets.UTF_8)
        } catch (e: java.security.GeneralSecurityException) {
            throw IllegalArgumentException("Entschlüsselung")
        }
    }

    private companion object {
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_LAENGE = 12
    }
}
