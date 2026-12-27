package de.kaipicture.fitness

import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewCompat
import de.kaipicture.fitness.kern.AuthAbgelehnt
import de.kaipicture.fitness.kern.HaUrl
import de.kaipicture.fitness.kern.Json
import de.kaipicture.fitness.kern.JsonFehler
import de.kaipicture.fitness.kern.Params
import de.kaipicture.fitness.kern.PausenParams
import de.kaipicture.fitness.kern.RpcFehler
import de.kaipicture.fitness.kern.RpcRouter
import de.kaipicture.fitness.kern.Versionen
import de.kaipicture.fitness.kern.registrierePing
import java.io.IOException
import java.util.UUID

/** Alles, was nur mit der Activity geht (Dialoge, Berechtigungen, Fenster). Aufrufe kommen von Arbeits-Threads. */
interface UiDienste {
    fun waehleFoto(quelle: String, a: de.kaipicture.fitness.kern.Antwort)
    fun exportiere(name: String, mime: String, inhalt: String, a: de.kaipicture.fitness.kern.Antwort)
    fun importiere(a: de.kaipicture.fitness.kern.Antwort)
    fun benachrichtigungsRecht(a: de.kaipicture.fitness.kern.Antwort)
    fun setzeThema(dunkel: Boolean, hintergrund: Int?)
    fun oeffneExtern(url: String)
    fun sperreAendern(aktiv: Boolean): Boolean
    fun exaktAlarmEinstellung()
}

/** Registriert die gesamte Methodenliste der Brücke (Vertrag: web/platform/src/android.ts `BrueckenMethoden`). */
object BrueckenMethoden {
    private const val MAX_TEXT = 4096
    private val HEX_FARBE = Regex("^#[0-9a-fA-F]{6}$")
    private val SCHLUESSEL = Regex("^[A-Za-z0-9._~+/=-]{8,512}$")

    fun registriere(r: RpcRouter, c: Context, ui: UiDienste) {
        val ctx = c.applicationContext
        val speicher = Dienste.speicher(ctx)
        val tokens = Dienste.tokens(ctx)
        val ha = Dienste.ha(ctx)

        r.registrierePing(BuildConfig.VERSION_NAME)

        // ---- Persistenz (Core-Port PersistenceAdapter) ----------------------------------------------------------------
        r.registriere("persistenz.seite") { p ->
            val art = p.text("art", 10)
            val nach = p.zahl("nach", 0)
            val limit = p.zahl("limit", 1, 5000).toInt()
            val s = when (art) {
                "rows" -> speicher.seiteRows(nach, limit)
                "oplog" -> speicher.seiteOplog(nach, limit)
                "inbox" -> speicher.seiteInbox(nach, limit)
                else -> throw RpcFehler("Parameter art ungültig")
            }
            """{"items":${s.itemsJson},"weiter":${s.weiter ?: "null"}}"""
        }
        r.registriere("persistenz.kv") { speicher.kvAlle() }
        r.registriere("persistenz.commit") { p -> speicher.commit(p); "null" }
        r.registriere("persistenz.cacheLesen") { p -> speicher.cacheLesen(p.text("k", 200)) ?: "null" }
        r.registriere("persistenz.cacheSchreiben") { p ->
            speicher.cacheSchreiben(p.text("k", 200), p.text("wert", 8_000_000), p.textOpt("quelleHash", 200)); "null"
        }
        r.registriere("persistenz.cacheLeeren") { p -> speicher.cacheLeeren(p.textOpt("praefix", 200) ?: ""); "null" }
        r.registriere("persistenz.sicherungen") { speicher.sicherungen() }
        r.registriere("persistenz.sicherungLesen") { p -> speicher.sicherungLesen(p.text("name", 80)) }

        // ---- Gerät ---------------------------------------------------------------------------------------------------
        r.registriere("geraet.info") {
            var id = speicher.kvLies("device_id")
            if (id.isNullOrBlank()) {
                id = "android-" + UUID.randomUUID()
                speicher.seiteAbschliessen(null, emptyList(), mapOf("device_id" to id))
            }
            Json.write(linkedMapOf("id" to id, "name" to Build.MODEL.take(40), "plattform" to "android", "appVersion" to BuildConfig.VERSION_NAME, "sdk" to Build.VERSION.SDK_INT))
        }
        r.registriere("huelle.info") {
            val wv = try { WebViewCompat.getCurrentWebViewPackage(ctx)?.versionName } catch (_: Exception) { null }
            val benachrichtigung = ctx.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() ?: false
            Json.write(linkedMapOf("version" to BuildConfig.VERSION_NAME, "sdk" to Build.VERSION.SDK_INT, "webview" to wv, "exaktAlarm" to TimerAlarm.exaktErlaubt(ctx), "benachrichtigungen" to benachrichtigung))
        }

        // ---- Netz (Token bleiben in Kotlin) -----------------------------------------------------------------------------
        r.registriere("netz.anfrage") { p ->
            val methode = p.text("methode", 4)
            val pfad = p.text("pfad", 512)
            val body = if (p.roh["body"] == null) null else Json.write(p.roh["body"])
            val a = try { ha.anfrage(methode, pfad, body) } catch (e: IOException) { throw RpcFehler("netz") }
            val json = if (a.body.isBlank()) "null" else try { Json.parse(a.body); a.body } catch (_: JsonFehler) { "null" }
            """{"status":${a.status},"json":$json${a.retryNachS?.let { ",\"retryNachS\":$it" } ?: ""}}"""
        }

        // ---- Home-Assistant-Zugang ------------------------------------------------------------------------------------
        r.registriere("ha.status") {
            Json.write(linkedMapOf("angemeldet" to tokens.angemeldet(), "modus" to tokens.modus, "haUrl" to tokens.haUrl, "slug" to tokens.slug, "direkt" to tokens.direktEingerichtet(), "direktBasis" to tokens.direktBasis))
        }
        r.registriere("ha.loginStart") { p ->
            val url = HaLogin.starte(ctx, p.text("haUrl", 300))
            ui.oeffneExtern(url) // Custom Tab (Login in HA im echten Browser, nie im WebView)
            """{"gestartet":true}"""
        }
        r.registriere("ha.loginToken") { p ->
            val adresse = HaUrl.normalisiere(p.text("haUrl", 300))
            try { ha.loginMitLangzeitToken(adresse, p.text("token", 4096)) }
            catch (_: AuthAbgelehnt) { throw RpcFehler("Home Assistant hat den Token abgelehnt") }
            catch (_: IOException) { throw RpcFehler("Home Assistant nicht erreichbar") }
            val slugs = try { ha.findeSlugs() } catch (_: Exception) { emptyList() }
            if (slugs.size == 1) tokens.slug = slugs[0]
            SyncWorker.planePeriodisch(ctx)
            """{"slugs":${slugs.size},"slugGesetzt":${slugs.size == 1}}"""
        }
        r.registriere("ha.slugs") {
            val l = try { ha.findeSlugs() } catch (_: IOException) { throw RpcFehler("Home Assistant nicht erreichbar") }
            Json.write(linkedMapOf("slugs" to l))
        }
        r.registriere("ha.setzeSlug") { p ->
            val s = p.text("slug", 64)
            if (!HaUrl.istFitnessSlug(s)) throw RpcFehler("Add-on-Kennung ungültig")
            tokens.slug = s
            SyncWorker.planePeriodisch(ctx)
            "null"
        }
        r.registriere("ha.direktSetzen") { p ->
            tokens.speichereDirekt(HaUrl.normalisiere(p.text("basis", 300)), p.text("schluessel", 512, SCHLUESSEL))
            SyncWorker.planePeriodisch(ctx)
            "null"
        }
        r.registriere("ha.direktEntfernen") { tokens.loescheDirekt(); "null" }
        r.registriere("ha.abmelden") {
            try { ha.abmelden() } finally { SyncWorker.stoppePeriodisch(ctx) }
            "null"
        }

        // ---- Hintergrund-Sync ---------------------------------------------------------------------------------------------
        r.registriere("sync.planen") { p ->
            if (p.bool("aktiv")) SyncWorker.planePeriodisch(ctx) else SyncWorker.stoppePeriodisch(ctx)
            "null"
        }
        r.registriere("sync.jetzt") { SyncWorker.planeJetzt(ctx); "null" }

        // ---- Timer, Haptik, Sprache ---------------------------------------------------------------------------------------
        val starte: (Params) -> String = { p ->
            val pp = PausenParams.aus(p, System.currentTimeMillis())
            val sig = p.objektOpt("signal")?.let { Params(it) }
            val exakt = TimerService.starte(ctx, pp, sig?.boolOpt("ton", true) ?: true, sig?.boolOpt("vibration", true) ?: true, !p.boolOpt("sperrbildschirmDetails", false))
            """{"exakt":$exakt}"""
        }
        r.registriere("timer.starte", starte)
        r.registriere("timer.aendere", starte)
        r.registriere("timer.stoppe") { TimerService.stoppe(ctx); "null" }
        r.registriere("timer.signal") { p ->
            // Im Hintergrund meldet `TimerEnde` selbst – sonst käme das Signal doppelt.
            if (AppZustand.sichtbar) Rueckmeldung.get(ctx).signal(p.boolOpt("ton", true), p.boolOpt("vibration", true))
            "null"
        }
        r.registriere("timer.status") { timerStatusJson(ctx) }
        r.registriere("haptik") { p -> Rueckmeldung.get(ctx).haptik(p.text("art", 20)); "null" }
        r.registriere("sprich") { p -> """{"ok":${Rueckmeldung.get(ctx).sprich(p.text("text", 300))}}""" }

        // ---- Fenster, Berechtigungen, Sperre ------------------------------------------------------------------------------
        r.registriere("huelle.thema") { p ->
            val farbe = p.textOpt("hintergrund", 7, HEX_FARBE)?.let { android.graphics.Color.parseColor(it) }
            ui.setzeThema(p.bool("dunkel"), farbe)
            "null"
        }
        r.registriereAsync("huelle.benachrichtigungen") { _, a ->
            val nm = ctx.getSystemService(NotificationManager::class.java)
            val erlaubt = nm?.areNotificationsEnabled() ?: false
            if (erlaubt || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            ) a.senden("""{"erlaubt":$erlaubt}""") else ui.benachrichtigungsRecht(a)
        }
        r.registriere("huelle.exaktAlarmEinstellung") { ui.exaktAlarmEinstellung(); "null" }
        val sperre = AppSperre(ctx)
        r.registriere("sperre.status") { """{"aktiv":${sperre.aktiv},"moeglich":${sperre.moeglich()}}""" }
        r.registriere("sperre.setze") { p ->
            val wunsch = p.bool("aktiv")
            if (wunsch && !sperre.moeglich()) throw RpcFehler("Keine Biometrie oder Bildschirmsperre eingerichtet")
            """{"aktiv":${ui.sperreAendern(wunsch)}}"""
        }

        // ---- Dateien (SAF), Fotos, Außenwelt ----------------------------------------------------------------------------------
        r.registriereAsync("datei.exportiere") { p, a ->
            val mime = p.text("mime", 40)
            if (mime != "application/json" && mime != "text/csv") throw RpcFehler("Dateityp nicht erlaubt")
            ui.exportiere(p.text("name", 120, Regex("^[A-Za-z0-9._ -]{1,120}$")), mime, p.text("inhalt", 24_000_000), a)
        }
        r.registriereAsync("datei.importiere") { _, a -> ui.importiere(a) }
        val fotos = Fotos(ctx)
        r.registriereAsync("foto.waehle") { p, a ->
            val q = p.text("quelle", 10)
            if (q != "galerie" && q != "kamera") throw RpcFehler("Quelle ungültig")
            ui.waehleFoto(q, a)
        }
        r.registriere("foto.speichere") { p -> """{"ref":${Json.quote(fotos.speichere(p.text("base64", 60_000_000)))}}""" }
        r.registriere("foto.lade") { p -> fotos.lade(p.text("ref", 80))?.let { """{"base64":"$it"}""" } ?: "null" }
        r.registriere("foto.loesche") { p -> fotos.loesche(p.text("ref", 80)); "null" }
        r.registriere("extern.oeffne") { p ->
            val url = p.text("url", 1000)
            val host = HaUrl.hostVon(url)
            val erlaubt = listOfNotNull(HaUrl.hostVon(BuildConfig.RELEASES_URL), tokens.haUrl?.let { HaUrl.hostVon(it) })
            if (!url.startsWith("https://") || host == null || host !in erlaubt) throw RpcFehler("Adresse nicht erlaubt")
            ui.oeffneExtern(url)
            "null"
        }
        r.registriere("update.vergleiche") { p ->
            Json.write(linkedMapOf("neuer" to Versionen.istNeuer(p.text("serverVersion", 40), BuildConfig.VERSION_NAME), "appVersion" to BuildConfig.VERSION_NAME, "releasesUrl" to BuildConfig.RELEASES_URL))
        }
    }
}
