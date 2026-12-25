package de.kaipicture.fitness

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import de.kaipicture.fitness.kern.SchluesselQuelle
import de.kaipicture.fitness.kern.TokenKrypto
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/** AES-256-Schlüssel im Android Keystore (nicht exportierbar). Wird beim ersten Zugriff erzeugt. */
class KeystoreQuelle(private val alias: String = "fitness_token_v1") : SchluesselQuelle {
    @Synchronized
    override fun schluessel(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(alias, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(false) // der Hintergrund-Sync braucht den Token ohne Nutzerinteraktion
                .build(),
        )
        return gen.generateKey()
    }
}

/**
 * Zugangsdaten zu Home Assistant: Token verschlüsselt (Keystore, AES-GCM, Kontext = Feldname), Adresse/Slug im Klartext.
 * Liegt nur in App-privaten Preferences (kein Backup, siehe data_extraction_rules.xml). Nie im JS, nie in Logs.
 * Beschädigte oder nicht entschlüsselbare Werte gelten als „nicht angemeldet“ (z. B. nach Keystore-Verlust).
 */
class TokenSpeicher(context: Context, private val krypto: TokenKrypto = TokenKrypto(KeystoreQuelle())) {
    private val prefs: SharedPreferences = context.applicationContext.getSharedPreferences("ha_zugang", Context.MODE_PRIVATE)

    private fun geheim(feld: String): String? {
        val v = prefs.getString(feld, null) ?: return null
        return try { krypto.entschluessele(v, feld) } catch (_: Exception) { null }
    }

    private fun setzeGeheim(e: SharedPreferences.Editor, feld: String, wert: String?) {
        if (wert == null) e.remove(feld) else e.putString(feld, krypto.verschluessele(wert, feld))
    }

    /** "ingress" (Standard, Variante A) oder "direkt" (Variante B). */
    var modus: String
        get() = prefs.getString("modus", "ingress") ?: "ingress"
        set(v) { prefs.edit().putString("modus", if (v == "direkt") "direkt" else "ingress").apply() }

    val haUrl: String? get() = prefs.getString("ha_url", null)
    var slug: String?
        get() = prefs.getString("slug", null)
        set(v) { prefs.edit().apply { if (v == null) remove("slug") else putString("slug", v) }.apply() }

    val direktBasis: String? get() = prefs.getString("direkt_basis", null)
    fun direktSchluessel(): String? = geheim("direkt_schluessel")

    fun accessToken(): String? = geheim("access")
    fun accessAblaufMs(): Long = prefs.getLong("access_ablauf", 0L)
    fun refreshToken(): String? = geheim("refresh")

    fun angemeldet(): Boolean = haUrl != null && refreshToken() != null
    fun direktEingerichtet(): Boolean = direktBasis != null && direktSchluessel() != null

    fun speichereLogin(haUrl: String, access: String, ablaufMs: Long, refresh: String) {
        prefs.edit().apply {
            putString("ha_url", haUrl)
            setzeGeheim(this, "access", access)
            putLong("access_ablauf", ablaufMs)
            setzeGeheim(this, "refresh", refresh)
        }.commit()
    }

    fun speichereAccess(access: String, ablaufMs: Long) {
        prefs.edit().apply { setzeGeheim(this, "access", access); putLong("access_ablauf", ablaufMs) }.commit()
    }

    fun loescheLogin() {
        prefs.edit().remove("ha_url").remove("access").remove("access_ablauf").remove("refresh").remove("slug").commit()
    }

    fun speichereDirekt(basis: String, schluessel: String) {
        prefs.edit().apply { putString("direkt_basis", basis); setzeGeheim(this, "direkt_schluessel", schluessel); putString("modus", "direkt") }.commit()
    }

    fun loescheDirekt() {
        prefs.edit().remove("direkt_basis").remove("direkt_schluessel").putString("modus", "ingress").commit()
    }

    /** Während des Logins im Custom Tab: PKCE-Verifier und State (verschlüsselt), damit ein Prozess-Neustart den Login nicht zerstört. */
    fun speichereLoginVersuch(haUrl: String, verifier: String, state: String) {
        prefs.edit().apply {
            putString("versuch_url", haUrl)
            setzeGeheim(this, "versuch_verifier", verifier)
            setzeGeheim(this, "versuch_state", state)
            putLong("versuch_zeit", System.currentTimeMillis())
        }.commit()
    }

    class LoginVersuch(val haUrl: String, val verifier: String, val state: String)

    /** Liefert den offenen Versuch (max. 10 min alt), ohne ihn zu löschen; abgelaufene/kaputte Versuche werden verworfen. */
    fun liesLoginVersuch(): LoginVersuch? {
        val url = prefs.getString("versuch_url", null)
        val v = geheim("versuch_verifier")
        val s = geheim("versuch_state")
        val alt = System.currentTimeMillis() - prefs.getLong("versuch_zeit", 0L)
        if (url == null || v == null || s == null || alt > 10 * 60_000L || alt < 0) {
            verwerfeLoginVersuch()
            return null
        }
        return LoginVersuch(url, v, s)
    }

    /** Einmal verwendbar: nach passender Rückleitung (oder Ablauf) löschen. */
    fun verwerfeLoginVersuch() {
        prefs.edit().remove("versuch_url").remove("versuch_verifier").remove("versuch_state").remove("versuch_zeit").commit()
    }
}
