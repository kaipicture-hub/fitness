package de.kaipicture.fitness

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppConfigTest {
    @Test fun startUrlIstErlaubt() = assertTrue(AppConfig.istErlaubteUrl(AppConfig.START_URL))

    @Test fun fremdeUrlsWerdenBlockiert() {
        listOf(
            "http://appassets.androidplatform.net/assets/web/index.html",
            "https://evil.example/",
            "https://appassets.androidplatform.net.evil.example/",
            "https://user@appassets.androidplatform.net/",
            "https://appassets.androidplatform.net:8443/",
            "file:///data/data/x/y",
            "javascript:alert(1)",
            "not a url",
        ).forEach { assertFalse(it, AppConfig.istErlaubteUrl(it)) }
    }
}

class BridgeTest {
    @Test fun pingAntwortetMitId() =
        assertEquals("""{"id":7,"result":"android 1.2.3"}""", Bridge.verarbeite("""{"id":7,"method":"ping","params":{}}""", "1.2.3"))

    @Test fun unbekannteMethodeIstFehler() =
        assertEquals("""{"id":3,"error":"unbekannte Methode"}""", Bridge.verarbeite("""{"id":3,"method":"rm","params":{}}""", "x"))

    @Test fun muellWirdAbgelehnt() =
        assertEquals("""{"id":0,"error":"ungueltige Anfrage"}""", Bridge.verarbeite(null, "x"))
}
