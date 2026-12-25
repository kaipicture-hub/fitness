package de.kaipicture.fitness.kern

import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** OAuth2-Authorization-Code mit PKCE (RFC 7636, S256) gegen Home Assistant (IndieAuth-artig, siehe sync.md §1). */
object Pkce {
    private val B64 = Base64.getUrlEncoder().withoutPadding()
    private val zufall = SecureRandom()

    fun zufallsText(bytes: Int): String = ByteArray(bytes).also { zufall.nextBytes(it) }.let { B64.encodeToString(it) }

    /** 64 Zeichen aus dem Alphabet [A-Za-z0-9_-] (RFC: 43–128). */
    fun neuerVerifier(): String = zufallsText(48)

    fun neuerState(): String = zufallsText(24)

    fun challenge(verifier: String): String =
        B64.encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)))

    private fun enc(s: String): String = URLEncoder.encode(s, "UTF-8")

    fun authorizeUrl(haBasis: String, clientId: String, redirectUri: String, state: String, challenge: String): String =
        haBasis.trimEnd('/') + "/auth/authorize" +
            "?client_id=" + enc(clientId) +
            "&redirect_uri=" + enc(redirectUri) +
            "&state=" + enc(state) +
            "&code_challenge=" + enc(challenge) +
            "&code_challenge_method=S256"

    fun tokenFormularCode(code: String, clientId: String, verifier: String): String =
        "grant_type=authorization_code&code=" + enc(code) + "&client_id=" + enc(clientId) + "&code_verifier=" + enc(verifier)

    fun tokenFormularRefresh(refreshToken: String, clientId: String): String =
        "grant_type=refresh_token&refresh_token=" + enc(refreshToken) + "&client_id=" + enc(clientId)

    fun tokenFormularWiderruf(refreshToken: String): String = "action=revoke&token=" + enc(refreshToken)

    /** Ergebnis der Rückleitung: `code` oder ein Fehlertext (nie der Code/State im Text). */
    class Rueckleitung(val code: String?, val fehler: String?, val stateOk: Boolean = false)

    /** Exakter Vergleich von Schema, Authority (inkl. Port/Userinfo) und Pfad; Query und Fragment zählen nicht. */
    fun istRueckleitung(uri: String, ziele: List<String>): Boolean {
        val u = try { URI(uri) } catch (_: Exception) { return false }
        return ziele.any { ziel ->
            val z = URI(ziel)
            u.scheme == z.scheme && u.rawAuthority == z.rawAuthority && u.rawPath == z.rawPath
        }
    }

    /**
     * Prüft die Rückleitung `<ziel>?code=…&state=…`. Die Adresse muss zu einem der Ziele passen und der State dem
     * gemerkten entsprechen (CSRF-Schutz); sonst wird nichts angenommen.
     */
    fun pruefeRueckleitung(uri: String, ziele: List<String>, erwarteterState: String): Rueckleitung {
        if (!istRueckleitung(uri, ziele)) return Rueckleitung(null, "ungültige Rückleitung")
        val u = URI(uri)
        val q = abfrage(u.rawQuery)
        if (q["state"] == null || !gleich(q["state"]!!, erwarteterState)) return Rueckleitung(null, "State stimmt nicht")
        if (q["error"] != null) return Rueckleitung(null, "Anmeldung abgebrochen", stateOk = true)
        val code = q["code"]
        if (code.isNullOrEmpty() || code.length > 2048) return Rueckleitung(null, "kein Code", stateOk = true)
        return Rueckleitung(code, null, stateOk = true)
    }

    internal fun abfrage(raw: String?): Map<String, String> {
        val m = HashMap<String, String>()
        if (raw.isNullOrEmpty()) return m
        for (teil in raw.split('&')) {
            val i = teil.indexOf('=')
            val k = if (i < 0) teil else teil.substring(0, i)
            val v = if (i < 0) "" else teil.substring(i + 1)
            try { m.putIfAbsent(URLDecoder.decode(k, "UTF-8"), URLDecoder.decode(v, "UTF-8")) } catch (_: Exception) { /* ignorieren */ }
        }
        return m
    }

    private fun gleich(a: String, b: String): Boolean = MessageDigest.isEqual(a.toByteArray(), b.toByteArray())
}
