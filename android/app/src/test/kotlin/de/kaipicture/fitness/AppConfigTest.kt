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

class AppConfigWeiteresTest {
    @Test fun webViewHauptversion() {
        assertEquals(120, AppConfig.webViewHauptversion("120.0.6099.43"))
        assertEquals(null, AppConfig.webViewHauptversion(null))
        assertEquals(null, AppConfig.webViewHauptversion("abc"))
    }

    @Test fun rueckleitungPasstZumManifest() {
        assertEquals("https://kaipicture-hub.github.io/fitness/auth-callback/", AppConfig.REDIRECT_URI)
        assertTrue("https://kaipicture-hub.github.io/fitness/auth-callback" in AppConfig.RUECKLEITUNGEN)
        // Home Assistant verlangt für redirect_uri dieselbe Origin wie die client_id (sonst <link rel="redirect_uri">).
        assertTrue(AppConfig.REDIRECT_URI.startsWith(AppConfig.CLIENT_ID))
        assertTrue(AppConfig.REDIRECT_URI in AppConfig.RUECKLEITUNGEN)
    }
}
