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

    /** OAuth-Rückleitung (Manifest-Intent-Filter); die client_id-Seite (WP13) verweist per `<link rel="redirect_uri">` darauf. */
    const val REDIRECT_SCHEMA = "fitapp"
    const val REDIRECT_HOST = "auth-callback"
    const val REDIRECT_URI = "$REDIRECT_SCHEMA://$REDIRECT_HOST"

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
