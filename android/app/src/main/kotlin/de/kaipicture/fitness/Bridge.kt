package de.kaipicture.fitness

import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * WP0: nur „ping“. Die volle JSON-RPC-Brücke (Store, Sync, Timer …) kommt mit WP11.
 * Kein addJavascriptInterface; Ursprungs-Allowlist = nur das lokale Asset-Origin.
 */
object Bridge {
    fun installieren(webView: WebView, huellenVersion: String): Boolean {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false
        WebViewCompat.addWebMessageListener(
            webView,
            AppConfig.BRIDGE_NAME,
            setOf(AppConfig.ORIGIN),
        ) { _, nachricht: WebMessageCompat, _, istHauptFrame, antwort: JavaScriptReplyProxy ->
            if (!istHauptFrame) return@addWebMessageListener
            antwort.postMessage(verarbeite(nachricht.data, huellenVersion))
        }
        return true
    }

    /** Antwort als JSON-Text. Minimal-Parser, damit der Test ohne Android-Klassen läuft (WP11: kotlinx-serialization). */
    internal fun verarbeite(roh: String?, huellenVersion: String): String {
        val id = Regex("\"id\"\\s*:\\s*(\\d+)").find(roh ?: "")?.groupValues?.get(1)?.toLongOrNull()
            ?: return """{"id":0,"error":"ungueltige Anfrage"}"""
        val methode = Regex("\"method\"\\s*:\\s*\"([a-zA-Z0-9_.]+)\"").find(roh ?: "")?.groupValues?.get(1)
        return if (methode == "ping") """{"id":$id,"result":"android $huellenVersion"}"""
        else """{"id":$id,"error":"unbekannte Methode"}"""
    }
}
