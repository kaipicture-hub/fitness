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

    /** true nur für https://appassets.androidplatform.net/…; alles andere wird blockiert. */
    fun istErlaubteUrl(url: String): Boolean {
        val uri = try { URI(url) } catch (_: Exception) { return false }
        return uri.scheme == "https" && uri.host == ASSET_HOST && uri.port == -1 && uri.userInfo == null
    }
}
