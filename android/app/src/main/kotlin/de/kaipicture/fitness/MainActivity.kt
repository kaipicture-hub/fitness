package de.kaipicture.fitness

import android.annotation.SuppressLint
import android.content.pm.ApplicationInfo
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.webkit.WebViewAssetLoader

/** WP0 „Hallo WebView“: lädt das web-Bundle aus den Assets über WebViewAssetLoader (nie file://). */
class MainActivity : ComponentActivity() {

    @SuppressLint("SetJavaScriptEnabled") // JS ist die Oberfläche; Inhalt ist ausschließlich lokal
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val loader = WebViewAssetLoader.Builder()
            .setDomain(AppConfig.ASSET_HOST)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        val webView = WebView(this)
        if ((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true)
        }
        webView.settings.apply {
            javaScriptEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            safeBrowsingEnabled = true
            setGeolocationEnabled(false)
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                if (AppConfig.istErlaubteUrl(request.url.toString())) loader.shouldInterceptRequest(request.url) else null

            // Jede Navigation außerhalb des Asset-Origins wird blockiert (externe Links: WP11, Custom Tab nach Bestätigung).
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                !AppConfig.istErlaubteUrl(request.url.toString())
        }
        Bridge.installieren(webView, BuildConfig.VERSION_NAME)

        setContentView(webView)
        webView.loadUrl(AppConfig.START_URL)
    }
}
