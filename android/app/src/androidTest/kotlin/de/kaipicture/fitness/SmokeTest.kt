package de.kaipicture.fitness

import android.app.NotificationManager
import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import de.kaipicture.fitness.kern.Json
import de.kaipicture.fitness.kern.Params
import de.kaipicture.fitness.kern.PausenParams
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Emulator-Smoke (CI): App startet, WebView lädt, Brücke antwortet, SQLite schreibt/liest, Keystore, Timer-Benachrichtigung. */
@RunWith(AndroidJUnit4::class)
class SmokeTest {
    private val ctx: Context get() = ApplicationProvider.getApplicationContext()

    private fun findeWebView(v: View): WebView? {
        if (v is WebView) return v
        if (v is ViewGroup) for (i in 0 until v.childCount) findeWebView(v.getChildAt(i))?.let { return it }
        return null
    }

    private fun js(szene: ActivityScenario<MainActivity>, skript: String): String {
        val fertig = CountDownLatch(1)
        var ergebnis = "null"
        szene.onActivity { a ->
            val wv = findeWebView(a.findViewById(android.R.id.content))
            if (wv == null) fertig.countDown() else wv.evaluateJavascript(skript) { ergebnis = it; fertig.countDown() }
        }
        fertig.await(10, TimeUnit.SECONDS)
        return ergebnis
    }

    private fun warteBis(sekunden: Int = 30, bedingung: () -> Boolean): Boolean {
        repeat(sekunden * 4) {
            if (bedingung()) return true
            Thread.sleep(250)
        }
        return false
    }

    @Test fun appStartetOberflaecheOeffnetSqliteUndPingAntwortet() {
        ActivityScenario.launch(MainActivity::class.java).use { szene ->
            assertTrue("Oberfläche nicht geladen", warteBis { js(szene, "!!document.querySelector('#app') && document.querySelector('#app').children.length > 0") == "true" })
            // Die Oberfläche schreibt beim Start user_schema über die Brücke nach SQLite.
            assertTrue("Brücke/SQLite ohne Eintrag", warteBis { Dienste.speicher(ctx).kvLies("user_schema") != null })
            js(
                szene,
                "(function(){var alt=fitnessBridge.onmessage;fitnessBridge.onmessage=function(e){var a=JSON.parse(e.data);" +
                    "if(a.id===999999){window.__ping=a.result}else if(alt){alt(e)}};" +
                    "fitnessBridge.postMessage(JSON.stringify({id:999999,method:'ping',params:{}}))})()",
            )
            assertTrue("kein Ping", warteBis(10) { js(szene, "window.__ping || ''").startsWith("\"android ") })
        }
    }

    @Test fun sqliteCommitUndSeiteRundlauf() {
        val s = Dienste.speicher(ctx)
        val batch = """{"rows":[{"tbl":"smoke","id":"1","data":{"a":"ä","n":1.5},"hlc":{"a":"h1"},"v":1,"seq":1}],
            "oplogNeu":[{"seq":900001,"change":{"tbl":"smoke","id":"1","f":{"a":["ä","h1"]}},"erstellt":1}],"kv":{"smoke":"ok"}}"""
        s.commit(Params(Json.parseObjekt(batch)))
        s.commit(Params(Json.parseObjekt(batch))) // Wiederholung darf nichts doppeln
        assertEquals("ok", s.kvLies("smoke"))
        val rows = Json.parse(s.seiteRows(0, 5000).itemsJson) as List<*>
        assertEquals(1, rows.count { (it as Map<*, *>)["tbl"] == "smoke" })
        assertEquals(1, s.oplog(10_000).count { it.seq == 900001L })
        s.seiteAbschliessen(900001L, emptyList(), emptyMap())
        assertEquals(0, s.oplog(10_000).count { it.seq == 900001L })
    }

    /** Inbox-Zeile größer als ein CursorWindow (~2 MB) muss lesbar bleiben (stückweises Lesen). */
    @Test fun grosserInboxEintragBleibtLesbar() {
        val s = Dienste.speicher(ctx)
        val gross = """{"changes":[{"tbl":"smoke","id":"g","f":{"t":["${"ä".repeat(1_200_000)}","h"]}}]}"""
        s.seiteAbschliessen(null, listOf(gross), emptyMap())
        val items = Json.parse(s.seiteInbox(0, 5000).itemsJson) as List<*>
        val eintrag = items.map { it as Map<*, *> }.last()
        assertEquals(gross, eintrag["payload"])
        s.commit(Params(Json.parseObjekt("""{"rows":[],"oplogNeu":[],"inboxBis":${eintrag["seq"]}}""")))
    }

    @Test fun keystoreRundlauf() {
        val t = Dienste.tokens(ctx)
        t.speichereLogin("https://ha.example.invalid", "a-token", 123L, "r-token")
        assertEquals("a-token", t.accessToken())
        assertEquals("r-token", t.refreshToken())
        t.loescheLogin()
        assertEquals(null, t.refreshToken())
    }

    @Test fun timerZeigtBenachrichtigung() {
        InstrumentationRegistry.getInstrumentation().uiAutomation.grantRuntimePermission(ctx.packageName, "android.permission.POST_NOTIFICATIONS")
        ActivityScenario.launch(MainActivity::class.java).use { szene ->
            val jetzt = System.currentTimeMillis()
            val p = PausenParams(90, jetzt + 90_000, "Test", null)
            szene.onActivity { TimerService.starte(it, p, ton = false, vibration = false, privat = false) }
            val nm = ctx.getSystemService(NotificationManager::class.java)
            assertTrue("keine Timer-Benachrichtigung", warteBis(15) { nm.activeNotifications.any { it.id == TimerBenachrichtigung.ID_PAUSE } })
            szene.onActivity { TimerService.stoppe(it) }
            assertTrue("Benachrichtigung bleibt", warteBis(15) { nm.activeNotifications.none { it.id == TimerBenachrichtigung.ID_PAUSE } })
        }
    }
}
