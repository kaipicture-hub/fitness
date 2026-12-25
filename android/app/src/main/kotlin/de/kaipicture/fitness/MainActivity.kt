package de.kaipicture.fitness

import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.fragment.app.FragmentActivity
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import de.kaipicture.fitness.kern.Antwort
import de.kaipicture.fitness.kern.Json
import de.kaipicture.fitness.kern.Pkce
import de.kaipicture.fitness.kern.RpcRouter
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

/**
 * Native Hülle: eine WebView mit dem gebündelten web-Bundle (WebViewAssetLoader, nie file://), JSON-RPC-Brücke,
 * Edge-to-Edge mit Insets als Padding, Zurück-Taste über den WebView-Verlauf, optionale App-Sperre.
 */
class MainActivity : FragmentActivity(), UiDienste {
    private lateinit var wurzel: FrameLayout
    private var webView: WebView? = null
    private var sperrAnsicht: View? = null
    private var bruecke: Bruecke? = null
    private val sperre by lazy { AppSperre(this) }
    private val io = Executors.newCachedThreadPool()

    private var gesperrt = false
    private var sperrePruefung = false
    private var letzterStopMs = 0L

    // Aktivitätsergebnisse: müssen vor STARTED registriert werden. Jeweils höchstens eine offene Anfrage.
    private var wartend: Antwort? = null
    private var wartendeDatei: String? = null
    private var kameraDatei: File? = null

    private val exportJson = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { schreibeExport(it) }
    private val exportCsv = registerForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { schreibeExport(it) }
    private val importDatei = registerForActivityResult(ActivityResultContracts.OpenDocument()) { leseImport(it) }
    private val fotoWahl = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> if (uri == null) beendeAnfrage("null") else liesFoto(uri) }
    private val kamera = registerForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val f = kameraDatei
        kameraDatei = null
        if (ok && f != null) io.execute { try { liefereFoto(f.readBytes()) } finally { f.delete() } } else { f?.delete(); beendeAnfrage("null") }
    }
    // `<input type="file">` der Oberfläche (Import der Sicherung): ohne WebChromeClient täte sich in der WebView nichts.
    private var dateiFeld: ValueCallback<Array<Uri>>? = null
    private val dateiFeldWahl = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        dateiFeld?.onReceiveValue(if (uri == null) null else arrayOf(uri))
        dateiFeld = null
    }
    private val notifRecht = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> beendeAnfrage("""{"erlaubt":$ok}""") }

    @SuppressLint("SetJavaScriptEnabled") // JS ist die Oberfläche; Inhalt ist ausschließlich lokal und per CSP eingeschränkt
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        wurzel = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.fitness_hintergrund)) }
        setContentView(wurzel)
        // Insets (Statusleiste, Navigation, Aussparung, Tastatur) als Padding: die Seite liegt nie unter den Systemleisten.
        ViewCompat.setOnApplyWindowInsetsListener(wurzel) { v, insets ->
            var typen = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) typen = typen or WindowInsetsCompat.Type.ime()
            val i = insets.getInsets(typen)
            v.setPadding(i.left, i.top, i.right, i.bottom)
            WindowInsetsCompat.CONSUMED
        }

        val wvVersion = try { WebViewCompat.getCurrentWebViewPackage(this)?.versionName } catch (_: Exception) { null }
        val haupt = AppConfig.webViewHauptversion(wvVersion)
        if (haupt != null && haupt < AppConfig.MIN_WEBVIEW_HAUPTVERSION) {
            zeigeText(getString(R.string.webview_zu_alt))
            return
        }
        val wv = try { WebView(this) } catch (_: Exception) {
            zeigeText(getString(R.string.webview_zu_alt))
            return
        }
        webView = wv
        wurzel.addView(wv, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        haerte(wv)
        wv.webViewClient = erzeugeClient()
        wv.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(webView: WebView, filePathCallback: ValueCallback<Array<Uri>>, fileChooserParams: WebChromeClient.FileChooserParams): Boolean {
                dateiFeld?.onReceiveValue(null)
                dateiFeld = filePathCallback
                return try {
                    dateiFeldWahl.launch(arrayOf("application/json", "text/plain", "application/octet-stream"))
                    true
                } catch (_: Exception) {
                    dateiFeld = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest) { request.deny() }
        }

        val router = RpcRouter { /* keine Nutzdaten loggen */ }
        BrueckenMethoden.registriere(router, this, this)
        bruecke = Bruecke(router).also { if (!it.installieren(wv)) zeigeText(getString(R.string.webview_zu_alt)) }

        onBackPressedDispatcher.addCallback(this) {
            if (webView?.canGoBack() == true) webView?.goBack() else { isEnabled = false; onBackPressedDispatcher.onBackPressed() }
        }

        gesperrt = sperre.aktiv
        aktualisiereFensterSchutz()
        TimerBenachrichtigung.kanaeleAnlegen(this)
        wv.loadUrl(AppConfig.START_URL)
        behandleIntent(intent)
    }

    private fun haerte(wv: WebView) {
        // Debugging nur in Debug-Builds (Release ist nicht debugbar, siehe build.gradle.kts).
        if (BuildConfig.DEBUG && (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true)
        wv.setBackgroundColor(getColor(R.color.fitness_hintergrund))
        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // localStorage für UI-Einstellungen (Thema, Pausen-Endzeit); Nutzerdaten liegen in SQLite
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            safeBrowsingEnabled = true
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            setSupportZoom(false)
            builtInZoomControls = false
            setGeolocationEnabled(false)
            textZoom = textZoomAusSystem()
        }
        // Kein erzwungenes Dunkel: die Oberfläche bringt ihr eigenes Hell/Dunkel mit.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) WebSettingsCompat.setAlgorithmicDarkeningAllowed(wv.settings, false)
    }

    private fun textZoomAusSystem(): Int = (resources.configuration.fontScale * 100f).toInt().coerceIn(50, 300)

    private fun erzeugeClient(): WebViewClient {
        val loader = WebViewAssetLoader.Builder()
            .setDomain(AppConfig.ASSET_HOST)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        return object : WebViewClient() {
            // Kein Netz aus der WebView: alles außerhalb des Asset-Origins wird hier beantwortet (403) statt geladen –
            // zusätzlich zur CSP, falls diese im Bundle einmal fehlt oder gelockert wird. data:/blob: laufen nicht hier durch.
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url
                if (AppConfig.istErlaubteUrl(url.toString())) return loader.shouldInterceptRequest(url) ?: leereAntwort(404, "Not Found")
                return if (url.scheme == "data" || url.scheme == "blob") null else leereAntwort(403, "Forbidden")
            }

            // Jede Navigation außerhalb des Asset-Origins wird blockiert; externe Links öffnen nur über `extern.oeffne` (Allowlist).
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                !AppConfig.istErlaubteUrl(request.url.toString())

            // Renderer abgestürzt/beendet (Speicherdruck): WebView ersetzen statt App zu beenden; Daten liegen in SQLite.
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                runOnUiThread { recreate() }
                return true
            }
        }
    }

    private fun leereAntwort(status: Int, grund: String): WebResourceResponse =
        WebResourceResponse("text/plain", "utf-8", status, grund, emptyMap(), java.io.ByteArrayInputStream(ByteArray(0)))

    private fun zeigeText(text: String) {
        wurzel.addView(TextView(this).apply { this.text = text; gravity = Gravity.CENTER; textSize = 18f; setPadding(48, 48, 48, 48) })
    }

    // ---- Lebenszyklus, Sperre ---------------------------------------------------------------------------------------

    override fun onStart() {
        super.onStart()
        AppZustand.sichtbar = true
        if (sperre.aktiv && (gesperrt || System.currentTimeMillis() - letzterStopMs > AppSperre.SCHONFRIST_MS)) zeigeSperre()
    }

    override fun onStop() {
        AppZustand.sichtbar = false
        letzterStopMs = System.currentTimeMillis()
        super.onStop()
    }

    override fun onResume() { super.onResume(); webView?.onResume() }
    override fun onPause() { webView?.onPause(); super.onPause() }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        behandleIntent(intent)
    }

    private fun behandleIntent(eingang: Intent?) {
        val i = eingang ?: return
        val daten: Uri? = i.data
        if (daten != null && Pkce.istRueckleitung(daten.toString(), AppConfig.RUECKLEITUNGEN)) {
            i.data = null // einmal verwenden
            io.execute { HaLogin.abschliessen(applicationContext, daten) }
        }
        val aktion = i.getStringExtra(EXTRA_TIMER_AKTION)
        if (aktion != null) {
            i.removeExtra(EXTRA_TIMER_AKTION)
            if (aktion == "weiter") Ereignisse.melde("timer.aktion", """{"aktion":"weiter","ts":${System.currentTimeMillis()}}""")
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        webView?.settings?.textZoom = textZoomAusSystem()
    }

    override fun onDestroy() {
        AppZustand.sichtbar = false
        bruecke?.beenden()
        io.shutdown()
        (webView?.parent as? ViewGroup)?.removeView(webView)
        webView?.destroy()
        webView = null
        super.onDestroy()
    }

    private fun zeigeSperre() {
        if (sperrAnsicht == null) {
            val v = FrameLayout(this).apply {
                setBackgroundColor(getColor(R.color.fitness_hintergrund))
                isClickable = true
                addView(LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    gravity = Gravity.CENTER
                    addView(Button(this@MainActivity).apply { text = getString(R.string.sperre_knopf); setOnClickListener { pruefeSperre() } })
                    addView(Button(this@MainActivity).apply { text = getString(R.string.sperre_beenden); setOnClickListener { finishAndRemoveTask() } })
                }, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            }
            wurzel.addView(v, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            sperrAnsicht = v
        }
        gesperrt = true
        sperrAnsicht?.visibility = View.VISIBLE
        webView?.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        pruefeSperre()
    }

    private fun pruefeSperre() {
        if (sperrePruefung) return
        sperrePruefung = true
        sperre.pruefe(this, beiErfolg = {
            sperrePruefung = false
            gesperrt = false
            sperrAnsicht?.visibility = View.GONE
            webView?.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
        }, beiAbbruch = { sperrePruefung = false })
    }

    /** Sperre aktiv: Inhalt erscheint nicht in der Aufgabenübersicht und nicht in Screenshots. */
    private fun aktualisiereFensterSchutz() {
        if (sperre.aktiv) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    // ---- UiDienste ----------------------------------------------------------------------------------------------------------

    override fun setzeThema(dunkel: Boolean, hintergrund: Int?) {
        runOnUiThread {
            val c = hintergrund ?: getColor(R.color.fitness_hintergrund)
            wurzel.setBackgroundColor(c)
            webView?.setBackgroundColor(c)
            WindowCompat.getInsetsController(window, wurzel).apply {
                isAppearanceLightStatusBars = !dunkel
                isAppearanceLightNavigationBars = !dunkel
            }
        }
    }

    override fun sperreAendern(aktiv: Boolean): Boolean {
        sperre.aktiv = aktiv
        runOnUiThread { aktualisiereFensterSchutz() }
        return sperre.aktiv
    }

    override fun oeffneExtern(url: String) {
        runOnUiThread {
            try { CustomTabsIntent.Builder().build().launchUrl(this, Uri.parse(url)) } catch (_: Exception) { /* kein Browser installiert */ }
        }
    }

    override fun exaktAlarmEinstellung() {
        runOnUiThread {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                try { startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$packageName"))) } catch (_: Exception) { }
            }
        }
    }

    override fun benachrichtigungsRecht(a: Antwort) {
        if (!belege(a)) return
        runOnUiThread { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) notifRecht.launch(android.Manifest.permission.POST_NOTIFICATIONS) else beendeAnfrage("""{"erlaubt":true}""") }
    }

    override fun exportiere(name: String, mime: String, inhalt: String, a: Antwort) {
        if (!belege(a)) return
        wartendeDatei = inhalt
        runOnUiThread { if (mime == "text/csv") exportCsv.launch(name) else exportJson.launch(name) }
    }

    override fun importiere(a: Antwort) {
        if (!belege(a)) return
        runOnUiThread { importDatei.launch(arrayOf("application/json", "text/plain", "application/octet-stream")) }
    }

    override fun waehleFoto(quelle: String, a: Antwort) {
        if (!belege(a)) return
        runOnUiThread {
            if (quelle == "kamera") {
                try {
                    val ordner = File(cacheDir, "kamera").apply { mkdirs() }
                    val datei = File(ordner, UUID.randomUUID().toString() + ".jpg")
                    kameraDatei = datei
                    kamera.launch(FileProvider.getUriForFile(this, "$packageName.kamera", datei))
                } catch (_: Exception) {
                    beendeAnfrage(null, "Kamera nicht verfügbar")
                }
            } else {
                fotoWahl.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            }
        }
    }

    /** Reserviert den einzigen Antwortplatz; ein zweiter gleichzeitiger Dialog wird abgelehnt. */
    @Synchronized
    private fun belege(a: Antwort): Boolean {
        if (wartend != null) { a.fehler("Es läuft bereits ein Dialog"); return false }
        wartend = a
        return true
    }

    @Synchronized
    private fun beendeAnfrage(resultJson: String?, fehler: String? = null) {
        val a = wartend ?: return
        wartend = null
        wartendeDatei = null
        if (resultJson != null) a.senden(resultJson) else a.fehler(fehler ?: "abgebrochen")
    }

    private fun schreibeExport(uri: Uri?) {
        val inhalt = wartendeDatei
        if (uri == null || inhalt == null) { beendeAnfrage("""{"ok":false}"""); return }
        io.execute {
            try {
                // "wt" kürzt bestehende Dateien; manche Dokumentanbieter kennen nur "w" (neu angelegte Datei ist ohnehin leer).
                val aus = try { contentResolver.openOutputStream(uri, "wt") } catch (_: Exception) { contentResolver.openOutputStream(uri, "w") }
                aus?.use { it.write(inhalt.toByteArray(Charsets.UTF_8)) } ?: throw java.io.IOException()
                beendeAnfrage("""{"ok":true}""")
            } catch (_: Exception) {
                beendeAnfrage(null, "Datei konnte nicht geschrieben werden")
            }
        }
    }

    private fun leseImport(uri: Uri?) {
        if (uri == null) { beendeAnfrage("null"); return }
        io.execute {
            try {
                val bytes = contentResolver.openInputStream(uri)?.use { s ->
                    val puffer = java.io.ByteArrayOutputStream()
                    val buf = ByteArray(65536)
                    while (true) {
                        val n = s.read(buf)
                        if (n < 0) break
                        puffer.write(buf, 0, n)
                        if (puffer.size() > MAX_IMPORT_BYTES) throw java.io.IOException("zu groß")
                    }
                    puffer.toByteArray()
                } ?: throw java.io.IOException()
                beendeAnfrage("""{"inhalt":${Json.quote(String(bytes, Charsets.UTF_8))}}""")
            } catch (_: Exception) {
                beendeAnfrage(null, "Datei konnte nicht gelesen werden (zu groß oder nicht lesbar)")
            }
        }
    }

    private fun liesFoto(uri: Uri) {
        io.execute {
            try {
                val roh = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: throw java.io.IOException()
                liefereFoto(roh)
            } catch (_: Exception) {
                beendeAnfrage(null, "Foto konnte nicht gelesen werden")
            }
        }
    }

    private fun liefereFoto(roh: ByteArray) {
        val jpeg = Fotos.normalisiere(roh)
        if (jpeg == null) beendeAnfrage(null, "Bild nicht lesbar")
        else beendeAnfrage("""{"base64":"${java.util.Base64.getEncoder().encodeToString(jpeg)}"}""")
    }

    companion object {
        const val EXTRA_TIMER_AKTION = "fitness.timer.aktion"
        private const val MAX_IMPORT_BYTES = 24 * 1024 * 1024
    }
}
