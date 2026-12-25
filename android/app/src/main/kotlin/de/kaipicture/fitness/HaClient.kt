package de.kaipicture.fitness

import de.kaipicture.fitness.kern.AuthAbgelehnt
import de.kaipicture.fitness.kern.BefehlFehler
import de.kaipicture.fitness.kern.HaTransport
import de.kaipicture.fitness.kern.HaUrl
import de.kaipicture.fitness.kern.HaWs
import de.kaipicture.fitness.kern.HttpAntwort
import de.kaipicture.fitness.kern.IngressZugang
import de.kaipicture.fitness.kern.Json
import de.kaipicture.fitness.kern.JsonFehler
import de.kaipicture.fitness.kern.Pkce
import de.kaipicture.fitness.kern.RpcFehler
import de.kaipicture.fitness.kern.WsKanal
import java.io.IOException
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

/**
 * Netzzugang zur Add-on-API. Variante A: HA-Login (Access-Token, Erneuerung per Refresh-Token) → WebSocket →
 * `ingress/session` → HTTPS an `<ha>/api/hassio_ingress/<token>/api/v1/…` mit Cookie. Variante B: eigener Port mit Geräteschlüssel (Bearer).
 * Alle Tokens bleiben in dieser Klasse bzw. im `TokenSpeicher`. Aufrufe blockieren und gehören auf einen Arbeits-Thread.
 */
class HaClient(private val tokens: TokenSpeicher, private val http: OkHttpClient = standardClient()) : HaTransport {
    private var sitzung: Sitzung? = null

    private class Sitzung(val basis: String, val session: String, val geholtMs: Long)

    // ---- Transport ------------------------------------------------------------------------------------------------

    override fun anfrage(methode: String, pfad: String, body: String?): HttpAntwort {
        if (!HaUrl.apiPfadGueltig(pfad)) throw RpcFehler("Pfad nicht erlaubt")
        if (methode != "GET" && methode != "POST") throw RpcFehler("Methode nicht erlaubt")
        return if (tokens.modus == "direkt") direkt(methode, pfad, body) else ingress(methode, pfad, body)
    }

    private fun direkt(methode: String, pfad: String, body: String?): HttpAntwort {
        val basis = tokens.direktBasis
        val schluessel = tokens.direktSchluessel()
        if (basis == null || schluessel == null) return HttpAntwort(401, """{"code":"nicht_eingerichtet"}""")
        return sende(basis, methode, pfad, body) { it.header("Authorization", "Bearer $schluessel") }
    }

    @Synchronized
    private fun ingress(methode: String, pfad: String, body: String?): HttpAntwort {
        val ha = tokens.haUrl
        val slug = tokens.slug
        if (ha == null || slug == null || tokens.refreshToken() == null) return HttpAntwort(401, """{"code":"nicht_angemeldet"}""")
        for (versuch in 0..1) {
            val s = try { holeSitzung(ha, slug, versuch > 0) } catch (_: AuthAbgelehnt) { return HttpAntwort(401, """{"code":"ha_abgelehnt"}""") }
            val a = sende(s.basis, methode, pfad, body) { it.header("Cookie", "ingress_session=${s.session}") }
            // WP7-Auflage: 401 des Ingress einmal selbst mit neuer Session wiederholen (TS wiederholt 401/403 nicht).
            if (a.status == 401 && versuch == 0) { sitzung = null; continue }
            return a
        }
        return HttpAntwort(401, """{"code":"ha_abgelehnt"}""")
    }

    private fun holeSitzung(ha: String, slug: String, erzwingen: Boolean): Sitzung {
        val jetzt = System.currentTimeMillis()
        sitzung?.let { if (!erzwingen && jetzt - it.geholtMs < SESSION_WIEDERVERWENDEN_MS) return it }
        val token = zugriffsToken(ha) ?: throw AuthAbgelehnt()
        val z: IngressZugang = try {
            wsSitzung(ha) { k ->
                HaWs.anmelden(k, token)
                HaWs.ingress(k, slug)
            }
        } catch (e: BefehlFehler) {
            throw IOException("Ingress nicht verfügbar (${e.code})")
        }
        val s = Sitzung(HaUrl.ingressBasis(ha, z.ingressUrl), z.session, jetzt)
        sitzung = s
        return s
    }

    private fun sende(basis: String, methode: String, pfad: String, body: String?, kopf: (Request.Builder) -> Unit): HttpAntwort {
        val b = Request.Builder().url(basis.trimEnd('/') + pfad).header("Accept", "application/json")
        kopf(b)
        if (methode == "POST") b.post((body ?: "{}").toRequestBody(JSON)) else b.get()
        http.newCall(b.build()).execute().use { r -> return antwort(r) }
    }

    private fun antwort(r: Response): HttpAntwort {
        val bytes = r.peekBody(MAX_ANTWORT_BYTES + 1).bytes()
        val retry = r.header("Retry-After")?.trim()?.toLongOrNull()?.takeIf { it in 1..86_400 }
        // zu große Antwort: als Protokollfehler melden statt abgeschnittenes JSON zu liefern
        if (bytes.size > MAX_ANTWORT_BYTES) return HttpAntwort(502, """{"code":"antwort_zu_gross"}""")
        return HttpAntwort(r.code, String(bytes, Charsets.UTF_8), retry)
    }

    // ---- Token ----------------------------------------------------------------------------------------------------

    /** Gültiger Access-Token oder null (Refresh-Token ungültig → abgemeldet). Wirft `IOException` bei Netzfehlern. */
    private fun zugriffsToken(ha: String): String? {
        val t = tokens.accessToken()
        if (t != null && tokens.accessAblaufMs() - System.currentTimeMillis() > 60_000L) return t
        val refresh = tokens.refreshToken() ?: return null
        val antwort = tokenAnfrage(ha, Pkce.tokenFormularRefresh(refresh, clientId))
        if (antwort.status in 400..401) {
            // invalid_grant: Refresh-Token widerrufen/abgelaufen → Zugang löschen, Nutzer muss sich neu anmelden
            tokens.loescheLogin(); sitzung = null
            return null
        }
        if (antwort.status != 200) throw IOException("Token-Erneuerung HTTP ${antwort.status}")
        val j = try { Json.parseObjekt(antwort.body) } catch (_: JsonFehler) { throw IOException("Token-Antwort ungültig") }
        val neu = j["access_token"] as? String ?: throw IOException("Token-Antwort ungültig")
        val dauer = (j["expires_in"] as? Long) ?: 1800L
        tokens.speichereAccess(neu, System.currentTimeMillis() + dauer * 1000)
        return neu
    }

    private fun tokenAnfrage(ha: String, formular: String): HttpAntwort {
        val req = Request.Builder().url("$ha/auth/token").post(formular.toRequestBody(FORM)).header("Accept", "application/json").build()
        http.newCall(req).execute().use { return antwort(it) }
    }

    /** Tauscht den Code aus der Rückleitung gegen Tokens (PKCE) und speichert sie. */
    fun loginAbschliessen(ha: String, code: String, verifier: String) {
        val a = tokenAnfrage(ha, Pkce.tokenFormularCode(code, clientId, verifier))
        if (a.status != 200) throw IOException("Anmeldung fehlgeschlagen (HTTP ${a.status})")
        val j = try { Json.parseObjekt(a.body) } catch (_: JsonFehler) { throw IOException("Token-Antwort ungültig") }
        val access = j["access_token"] as? String
        val refresh = j["refresh_token"] as? String
        if (access == null || refresh == null) throw IOException("Token-Antwort unvollständig")
        val dauer = (j["expires_in"] as? Long) ?: 1800L
        tokens.speichereLogin(ha, access, System.currentTimeMillis() + dauer * 1000, refresh)
        tokens.modus = "ingress"
        sitzung = null
    }

    /** Ausweich: eingefügter Long-Lived-Token (kein Refresh; läuft nach Wochen/Jahren nur durch Widerruf in HA ab). */
    fun loginMitLangzeitToken(ha: String, token: String) {
        // Prüfen, bevor er gespeichert wird: auth_ok über WebSocket.
        wsSitzung(ha) { k -> HaWs.anmelden(k, token) }
        tokens.speichereLogin(ha, token, System.currentTimeMillis() + 10L * 365 * 86_400_000L, token)
        tokens.modus = "ingress"
        sitzung = null
    }

    /** Widerruft den Refresh-Token in HA (best effort) und löscht alles Lokale. */
    fun abmelden() {
        val ha = tokens.haUrl
        val refresh = tokens.refreshToken()
        tokens.loescheLogin()
        sitzung = null
        if (ha != null && refresh != null) {
            try { tokenAnfrage(ha, Pkce.tokenFormularWiderruf(refresh)) } catch (_: Exception) { /* offline: lokal ist bereits abgemeldet */ }
        }
    }

    /** Slugs der Fitness-Add-ons (Admin-Befehl über WebSocket). */
    fun findeSlugs(): List<String> {
        val ha = tokens.haUrl ?: throw RpcFehler("nicht angemeldet")
        val token = zugriffsToken(ha) ?: throw RpcFehler("nicht angemeldet")
        return try { wsSitzung(ha) { k -> HaWs.anmelden(k, token); HaWs.fitnessSlugs(k) } } catch (e: BefehlFehler) { throw RpcFehler("Add-on-Suche nicht erlaubt (${e.code})") }
    }

    // ---- WebSocket ------------------------------------------------------------------------------------------------

    private fun <T> wsSitzung(ha: String, aktion: (WsKanal) -> T): T {
        val kanal = OkWsKanal(http, HaUrl.wsUrl(ha))
        try {
            return aktion(kanal)
        } finally {
            kanal.close()
        }
    }

    private class OkWsKanal(client: OkHttpClient, url: String) : WsKanal {
        private val eingang = LinkedBlockingQueue<Any>()
        private val ws: WebSocket = client.newWebSocket(
            Request.Builder().url(url).build(),
            object : WebSocketListener() {
                override fun onMessage(webSocket: WebSocket, text: String) { eingang.offer(text) }
                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) { eingang.offer(GESCHLOSSEN) }
                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) { eingang.offer(GESCHLOSSEN) }
            },
        )

        override fun senden(text: String) {
            if (!ws.send(text)) throw IOException("WebSocket geschlossen")
        }

        override fun empfangen(timeoutMs: Long): String {
            val m = eingang.poll(timeoutMs, TimeUnit.MILLISECONDS) ?: throw IOException("Zeitüberschreitung")
            if (m === GESCHLOSSEN) { eingang.offer(GESCHLOSSEN); throw IOException("WebSocket geschlossen") }
            return m as String
        }

        override fun close() { ws.close(1000, null) }
    }

    private val clientId: String get() = BuildConfig.HA_CLIENT_ID

    companion object {
        private val JSON = "application/json; charset=utf-8".toMediaType()
        private val FORM = "application/x-www-form-urlencoded".toMediaType()
        private val GESCHLOSSEN = Any()
        private const val MAX_ANTWORT_BYTES = 8L * 1024 * 1024
        private const val SESSION_WIEDERVERWENDEN_MS = 10 * 60_000L

        fun standardClient(): OkHttpClient = OkHttpClient.Builder()
            .followRedirects(false) // Cookie/Token nie an andere Ziele weiterreichen
            .followSslRedirects(false)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .callTimeout(60, TimeUnit.SECONDS)
            .build()
    }
}
