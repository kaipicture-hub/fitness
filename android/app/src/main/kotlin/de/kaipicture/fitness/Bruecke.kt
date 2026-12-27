package de.kaipicture.fitness

import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import de.kaipicture.fitness.kern.RpcRouter
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/**
 * JSON-RPC-Brücke zur Oberfläche (WebViewCompat.addWebMessageListener, kein addJavascriptInterface).
 * Sicherheit: Ursprungs-Allowlist (nur das lokale Asset-Origin) und erneute Prüfung von `sourceOrigin` + Hauptframe je Nachricht;
 * nur registrierte Methoden (Allowlist in `BrueckenMethoden`); Parameter streng geprüft; Fehlertexte ohne Geheimnisse.
 * Anfragen laufen nie auf dem UI-Thread: `persistenz.*` seriell (Reihenfolge der Commits), alles andere in einem kleinen Pool.
 */
class Bruecke(private val router: RpcRouter) {
    private val main = Handler(Looper.getMainLooper())
    private val dbThread = Executors.newSingleThreadExecutor()
    private val pool = Executors.newFixedThreadPool(3)
    @Volatile private var kanal: JavaScriptReplyProxy? = null
    private var verbunden = false

    fun installieren(webView: WebView): Boolean {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false
        WebViewCompat.addWebMessageListener(
            webView,
            AppConfig.BRIDGE_NAME,
            setOf(AppConfig.ORIGIN),
        ) { _, nachricht: WebMessageCompat, quelle, istHauptFrame, antwort: JavaScriptReplyProxy ->
            // Zweite Prüfung zusätzlich zur Allowlist: nur Hauptframe unseres Origins.
            if (!istHauptFrame || !AppConfig.istErlaubteUrl(quelle.toString())) return@addWebMessageListener
            kanal = antwort
            if (!verbunden) {
                verbunden = true
                Ereignisse.verbinde { text -> sende(text) }
            }
            val roh = nachricht.data
            val ziel = if (roh != null && roh.contains("\"method\":\"persistenz.")) dbThread else pool
            // Nach beenden() (Activity zerstört) können noch Nachrichten eintreffen: verwerfen statt abstürzen.
            if (ziel.isShutdown) return@addWebMessageListener
            try {
                ziel.execute { router.verarbeite(roh) { sende(it) } }
            } catch (_: RejectedExecutionException) { /* Brücke wird gerade beendet */ }
        }
        return true
    }

    private fun sende(text: String) {
        main.post {
            try { kanal?.postMessage(text) } catch (_: Exception) { /* Seite wurde ersetzt; nächste Nachricht setzt den Kanal neu */ }
        }
    }

    fun beenden() {
        Ereignisse.verbinde(null)
        kanal = null
        dbThread.shutdown()
        pool.shutdown()
    }
}
