package de.kaipicture.fitness

import java.net.URI

/** Konstanten der Hülle und die Navigationsregel (architektur.md §5: nur lokale Inhalte). */
object AppConfig {
    const val ASSET_HOST = "appassets.androidplatform.net"
    const val ORIGIN = "https://$ASSET_HOST"

    /** Das web-Bundle liegt in assets/web/ und wird unter /assets/web/ ausgeliefert. */
    const val START_URL = "$ORIGIN/assets/web/index.html"

    /** Name des JS-Objekts der Brücke (WebViewCompat.addWebMessageListener). */
    const val BRIDGE_NAME = "fitnessBridge"

    /**
     * OAuth (Auflage A1): client_id-Seite und verifizierter App-Link auf derselben Origin (docs/github-io/).
     * Home Assistant bekommt immer nur [REDIRECT_URI]; die client_id-Seite nennt bewusst kein Custom-Scheme.
     */
    const val CLIENT_ID = "https://kaipicture-hub.github.io/fitness/"
    /** Mit Schrägstrich: GitHub Pages würde `/auth-callback` sonst per 301 auf den Ordner umleiten (Code zweimal im Log). */
    const val REDIRECT_URI = "${CLIENT_ID}auth-callback/"

    /**
     * Von der App angenommene Rückleitungen: App-Link (mit und ohne Schrägstrich) und der Knopf der
     * Ausweichseite (`intent://` mit `package=`, erreicht nur diese App). Alle gleich im Manifest.
     */
    val RUECKLEITUNGEN = listOf(REDIRECT_URI, REDIRECT_URI.removeSuffix("/"), "fitapp://auth-callback")

    /** Mindest-WebView (architektur.md §5.5). */
    const val MIN_WEBVIEW_HAUPTVERSION = 120

    /** true nur für https://appassets.androidplatform.net/…; alles andere wird blockiert. */
    fun istErlaubteUrl(url: String): Boolean {
        val uri = try { URI(url) } catch (_: Exception) { return false }
        return uri.scheme == "https" && uri.host == ASSET_HOST && uri.port == -1 && uri.userInfo == null
    }

    /** Hauptversion aus dem WebView-Paket (`"120.0.6099.43"` → 120); unlesbar → null. */
    fun webViewHauptversion(versionName: String?): Int? = versionName?.substringBefore('.')?.toIntOrNull()
}
