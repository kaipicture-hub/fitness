package de.kaipicture.fitness.kern

import java.io.File
import java.io.IOException
import java.security.SecureRandom
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class JsonTest {
    @Test fun rundlaufMitSonderzeichen() {
        val w = linkedMapOf<String, Any?>("a" to "ä\"\\\n\u0001", "n" to 5L, "d" to 1.5, "l" to listOf(true, null, "x"), "o" to linkedMapOf("k" to 1L))
        val text = Json.write(w)
        assertEquals(w, Json.parse(text))
    }

    @Test fun unicodeEscapesUndSurrogate() = assertEquals("a\u00e4\uD83D\uDE00", Json.parse("\"a\\u00e4\\ud83d\\ude00\""))

    @Test fun zahlen() {
        assertEquals(10L, Json.parse("10"))
        assertEquals(-3L, Json.parse("-3"))
        assertEquals(1.0e3, Json.parse("1e3"))
        assertEquals(0.5, Json.parse("0.5"))
    }

    @Test fun rohJsonWirdUnveraendertEingebettet() = assertEquals("""{"x":[1, 2]}""", Json.write(mapOf("x" to RohJson("[1, 2]"))))

    @Test fun fehlerfaelle() {
        listOf("", "{", "[1,]", "{\"a\":1,}", "01", "1.", "\"a", "\"\u0001\"", "{} x", "nul", "[1 2]", "{\"a\" 1}", "'a'", "+1", "\"\\x\"", "1e").forEach {
            try { Json.parse(it); fail("sollte scheitern: $it") } catch (_: JsonFehler) { }
        }
    }

    @Test fun tiefenGrenze() {
        val tief = "[".repeat(40) + "]".repeat(40)
        try { Json.parse(tief); fail() } catch (_: JsonFehler) { }
        Json.parse("[".repeat(30) + "]".repeat(30))
    }

    @Test fun nichtDarstellbaresWirdAbgelehnt() {
        try { Json.write(Double.NaN); fail() } catch (_: JsonFehler) { }
        try { Json.write(Object()); fail() } catch (_: JsonFehler) { }
    }
}

class RpcTest {
    private fun router(): RpcRouter = RpcRouter().also {
        it.registrierePing("1.2.3")
        it.registriere("test.fehler") { throw RpcFehler("sichtbar") }
        it.registriere("test.absturz") { throw IllegalStateException("geheim") }
        it.registriere("test.echo") { p -> Json.quote(p.text("t", 5)) }
        it.registriereAsync("test.async") { _, a -> a.fehler("später") }
    }

    private fun lauf(r: RpcRouter, roh: String?): String {
        var out: String? = null
        r.verarbeite(roh) { out = it }
        return out!!
    }

    @Test fun vertragsFaelle() {
        val datei = File("../../schema/vertrag/bruecke.json")
        assertTrue("Vertragsdatei fehlt: ${datei.absolutePath}", datei.exists())
        val v = Json.parseObjekt(datei.readText())
        val r = RpcRouter().also { it.registrierePing(v["huellenVersion"] as String) }
        @Suppress("UNCHECKED_CAST")
        val faelle = v["faelle"] as List<Map<String, Any?>>
        assertTrue(faelle.size >= 8)
        for (f in faelle) assertEquals(f["name"] as String, f["antwort"], lauf(r, f["anfrage"] as String))
    }

    @Test fun fehlerTextGehtDurchAbsturzTextNicht() {
        val r = router()
        assertEquals("""{"id":1,"error":"sichtbar"}""", lauf(r, """{"id":1,"method":"test.fehler"}"""))
        assertEquals("""{"id":2,"error":"interner Fehler"}""", lauf(r, """{"id":2,"method":"test.absturz"}"""))
        assertEquals("""{"id":3,"error":"später"}""", lauf(r, """{"id":3,"method":"test.async"}"""))
    }

    @Test fun parameterPruefung() {
        val r = router()
        assertEquals("""{"id":4,"result":"abc"}""", lauf(r, """{"id":4,"method":"test.echo","params":{"t":"abc"}}"""))
        assertTrue(lauf(r, """{"id":5,"method":"test.echo","params":{"t":"abcdefgh"}}""").contains("zu lang"))
        assertTrue(lauf(r, """{"id":6,"method":"test.echo","params":{"t":5}}""").contains("Text erwartet"))
        assertTrue(lauf(r, """{"id":7,"method":"test.echo"}""").contains("Text erwartet"))
    }

    @Test fun idGrenzen() {
        val r = router()
        assertTrue(lauf(r, """{"id":0,"method":"ping"}""").contains("ungültige Anfrage"))
        assertTrue(lauf(r, """{"id":-1,"method":"ping"}""").contains("ungültige Anfrage"))
        assertTrue(lauf(r, """{"id":9007199254740992,"method":"ping"}""").contains("ungültige Anfrage"))
        assertEquals("""{"id":9007199254740991,"result":"android 1.2.3"}""", lauf(r, """{"id":9007199254740991,"method":"ping"}"""))
    }

    @Test fun antwortNurEinmal() {
        val r = RpcRouter()
        r.registriereAsync("x.y") { _, a -> a.senden("1"); a.senden("2"); a.fehler("3") }
        val aus = ArrayList<String>()
        r.verarbeite("""{"id":1,"method":"x.y"}""") { aus.add(it) }
        assertEquals(listOf("""{"id":1,"result":1}"""), aus)
    }

    @Test fun ereignisFormat() = assertEquals("""{"event":"a.b","data":{"x":1}}""", Rpc.ereignis("a.b", """{"x":1}"""))

    @Test fun zahlParameter() {
        val p = Params(Json.parseObjekt("""{"a":5,"b":5.0,"c":5.5,"d":"5"}"""))
        assertEquals(5L, p.zahl("a")); assertEquals(5L, p.zahl("b"))
        for (k in listOf("c", "d", "fehlt")) try { p.zahl(k); fail(k) } catch (_: RpcFehler) { }
        try { p.zahl("a", 6, 9); fail() } catch (_: RpcFehler) { }
    }
}

class PkceTest {
    @Test fun rfc7636Beispiel() =
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", Pkce.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))

    @Test fun verifierLaengeUndAlphabet() {
        val v = Pkce.neuerVerifier()
        assertEquals(64, v.length)
        assertTrue(Regex("^[A-Za-z0-9_-]{43,128}$").matches(v))
        assertNotEquals(v, Pkce.neuerVerifier())
    }

    @Test fun authorizeUrlUndFormulare() {
        val u = Pkce.authorizeUrl("https://ha.example.invalid/", "https://c.example.invalid/app/", "fitapp://auth-callback", "st", "ch")
        assertEquals(
            "https://ha.example.invalid/auth/authorize?client_id=https%3A%2F%2Fc.example.invalid%2Fapp%2F&redirect_uri=fitapp%3A%2F%2Fauth-callback&state=st&code_challenge=ch&code_challenge_method=S256",
            u,
        )
        assertEquals("grant_type=authorization_code&code=a%26b&client_id=c&code_verifier=v", Pkce.tokenFormularCode("a&b", "c", "v"))
        assertEquals("grant_type=refresh_token&refresh_token=r&client_id=c", Pkce.tokenFormularRefresh("r", "c"))
        assertEquals("action=revoke&token=r", Pkce.tokenFormularWiderruf("r"))
    }

    private val appLink = "https://pages.example.invalid/fitness/auth-callback"
    private val ziele = listOf(appLink, "$appLink/", "fitapp://auth-callback")

    private fun pruefe(uri: String) = Pkce.pruefeRueckleitung(uri, ziele, "S1")

    @Test fun rueckleitung() {
        for (basis in ziele) {
            val ok = pruefe("$basis?code=abc%2B1&state=S1&storeToken=true")
            assertEquals("abc+1", ok.code); assertNull(ok.fehler); assertTrue(ok.stateOk)
        }
        // falscher State (z. B. fremde App) darf den offenen Versuch nicht verbrauchen
        assertFalse(pruefe("$appLink?code=abc&state=X").stateOk)
        assertNull(pruefe("$appLink?code=abc&state=X").code)
        assertNull(pruefe("$appLink?code=abc").code)
        assertTrue(pruefe("$appLink?error=access_denied&state=S1").stateOk)
        assertNull(pruefe("$appLink?error=access_denied&state=S1").code)
    }

    @Test fun fremdeRueckleitungsAdressen() {
        listOf(
            "http://pages.example.invalid/fitness/auth-callback",
            "https://pages.example.invalid.evil.invalid/fitness/auth-callback",
            "https://evil.invalid/fitness/auth-callback",
            "https://u@pages.example.invalid/fitness/auth-callback",
            "https://pages.example.invalid:8443/fitness/auth-callback",
            "https://pages.example.invalid/fitness/auth-callback.html",
            "https://pages.example.invalid/fitness/auth-callback//",
            "https://pages.example.invalid/fitness/x/../auth-callback",
            "https://pages.example.invalid/fitness/auth%2Dcallback",
            "https://pages.example.invalid/fitness/",
            "fitapp://anderer",
            "fitapp://auth-callback/x",
            "https://auth-callback",
            "%%%",
        ).forEach {
            assertFalse(it, Pkce.istRueckleitung(it, ziele))
            assertNull(it, pruefe("$it?code=abc&state=S1").code)
        }
    }
}

class HaUrlTest {
    @Test fun normalisiert() {
        assertEquals("https://ha.example.invalid", HaUrl.normalisiere(" ha.example.invalid/ "))
        assertEquals("https://ha.example.invalid:8123", HaUrl.normalisiere("https://ha.example.invalid:8123"))
        assertEquals("https://x.invalid/ha", HaUrl.normalisiere("https://x.invalid/ha/"))
        assertEquals("https://[fd00::1]:8123", HaUrl.normalisiere("https://[fd00::1]:8123"))
    }

    @Test fun lehntUnsicheresAb() {
        listOf("http://ha.invalid", "https://u:p" + "@ha.invalid", "https://ha.invalid?x=1", "https://ha.invalid#a", "", "ftp://x", "https://", "https://ha.invalid/a/../b", "https://ha.invalid:99999")
            .forEach { try { HaUrl.normalisiere(it); fail(it) } catch (_: RpcFehler) { } }
    }

    @Test fun ingress() {
        assertEquals("https://ha.invalid/api/hassio_ingress/abcdefgh12345678", HaUrl.ingressBasis("https://ha.invalid", "/api/hassio_ingress/abcdefgh12345678/"))
        for (s in listOf("https://evil/api/hassio_ingress/abcdefgh12345678", "/api/hassio_ingress/../x", "/x"))
            try { HaUrl.ingressBasis("https://ha.invalid", s); fail(s) } catch (_: RpcFehler) { }
        assertEquals("wss://ha.invalid:8123/api/websocket", HaUrl.wsUrl("https://ha.invalid:8123"))
    }

    @Test fun slugsUndPfade() {
        assertTrue(HaUrl.istFitnessSlug("a1b2c3d4_fitness")); assertFalse(HaUrl.istFitnessSlug("a1b2c3d4_other")); assertFalse(HaUrl.istFitnessSlug("../x_fitness"))
        assertTrue(HaUrl.apiPfadGueltig("/api/v1/sync")); assertTrue(HaUrl.apiPfadGueltig("/api/v1/content/file?pfad=a&sha=b"))
        listOf("/api/v2/x", "api/v1/x", "/api/v1/../x", "//api/v1/x", "/api/v1/a b", "/api/v1/a#b", "/api/v1/a\\b",
            "/api/v1/%2e%2e/x", "/api/v1/%2E./x", "/api/v1/a%2fb", "/api/v1/a%5Cb", "/api/v1/%252e%252e/x").forEach { assertFalse(it, HaUrl.apiPfadGueltig(it)) }
    }
}

class TokenKryptoTest {
    private fun krypto(k: SecretKey = KeyGenerator.getInstance("AES").also { it.init(256, SecureRandom()) }.generateKey()) = TokenKrypto { k }

    @Test fun rundlauf() {
        val k = krypto()
        val c = k.verschluessele("geheimer-token-äö", "access")
        assertFalse(c.contains("geheim"))
        assertEquals("geheimer-token-äö", k.entschluessele(c, "access"))
    }

    @Test fun jedeVerschluesselungIstAnders() {
        val k = krypto()
        assertNotEquals(k.verschluessele("x", "a"), k.verschluessele("x", "a"))
    }

    @Test fun falscherKontextUndManipulationScheitern() {
        val k = krypto()
        val c = k.verschluessele("x", "access")
        try { k.entschluessele(c, "refresh"); fail() } catch (_: IllegalArgumentException) { }
        val b = java.util.Base64.getDecoder().decode(c); b[b.size - 1] = (b[b.size - 1].toInt() xor 1).toByte()
        try { k.entschluessele(java.util.Base64.getEncoder().encodeToString(b), "access"); fail() } catch (_: IllegalArgumentException) { }
        try { k.entschluessele("kein base64!!", "access"); fail() } catch (_: IllegalArgumentException) { }
        try { krypto().entschluessele(c, "access"); fail() } catch (_: IllegalArgumentException) { }
    }
}

class VersionenTest {
    @Test fun vergleich() {
        assertTrue(Versionen.istNeuer("1.0.1", "1.0.0")); assertTrue(Versionen.istNeuer("v1.10.0", "1.9.9")); assertTrue(Versionen.istNeuer("1.0.0", "1.0.0-rc1"))
        assertFalse(Versionen.istNeuer("1.0.0-rc1", "1.0.0")); assertFalse(Versionen.istNeuer("1.0.0", "1.0.0")); assertFalse(Versionen.istNeuer("x", "1.0.0")); assertFalse(Versionen.istNeuer("1.0.0", "0.0.0-dev").not())
    }

    @Test fun pausenParameter() {
        val p = Params(Json.parseObjekt("""{"dauerS":90,"endeMs":1000090000,"uebung":"Bankdrücken"}"""))
        val a = PausenParams.aus(p, 1_000_000_000)
        assertEquals(90L, a.dauerS); assertEquals(90_000L, a.restMs(1_000_000_000)); assertEquals(0L, a.restMs(2_000_000_000))
        try { PausenParams.aus(Params(Json.parseObjekt("""{"dauerS":90,"endeMs":5}""")), 1_000_000_000); fail() } catch (_: RpcFehler) { }
        try { PausenParams.aus(Params(Json.parseObjekt("""{"dauerS":0,"endeMs":1000090000}""")), 1_000_000_000); fail() } catch (_: RpcFehler) { }
    }

    @Test fun haptik() { assertTrue(HaptikMuster.fuer("pr")!!.size == 4); assertNull(HaptikMuster.fuer("x")) }
}

class FakeSpeicher : LokalerSpeicher {
    val kv = HashMap<String, String>()
    val oplog = ArrayList<OplogZeile>()
    val inbox = ArrayList<String>()
    var abschluesse = 0
    override fun kvLies(k: String) = kv[k]
    override fun oplog(limit: Int) = oplog.take(limit)
    override fun seiteAbschliessen(oplogBis: Long?, inboxPayloads: List<String>, kv: Map<String, String>) {
        abschluesse++
        if (oplogBis != null) oplog.removeAll { it.seq <= oplogBis }
        inbox.addAll(inboxPayloads)
        this.kv.putAll(kv)
    }
}

class SyncWorkerTest {
    private class FakeTransport(val antworten: ArrayDeque<Any>) : HaTransport {
        val aufrufe = ArrayList<Triple<String, String, String?>>()
        override fun anfrage(methode: String, pfad: String, body: String?): HttpAntwort {
            aufrufe.add(Triple(methode, pfad, body))
            val a = antworten.removeFirst()
            if (a is IOException) throw a
            return a as HttpAntwort
        }
    }

    private fun ok(json: String) = HttpAntwort(200, json)
    private fun speicher(): FakeSpeicher = FakeSpeicher().also { it.kv["device_id"] = "dev-1"; it.kv["user_schema"] = "1" }
    private fun logik(s: FakeSpeicher, t: FakeTransport, seite: Int = 2000) = SyncWorkerLogik(s, t, "Pixel", "1.0.0", seite)
    private fun op(seq: Long) = OplogZeile(seq, """{"tbl":"saetze","id":"i$seq","f":{"wdh":[10,"h$seq"]},"v":1}""")

    @Test fun nichtBereitOhneGeraeteId() {
        val s = FakeSpeicher()
        assertTrue(logik(s, FakeTransport(ArrayDeque())).lauf() is SyncErgebnis.NichtBereit)
        s.kv["device_id"] = "d"
        assertTrue(logik(s, FakeTransport(ArrayDeque())).lauf() is SyncErgebnis.NichtBereit)
    }

    @Test fun sendetEpocheUndBestaetigtNachErfolg() {
        val s = speicher(); s.oplog.addAll(listOf(op(1), op(2)))
        s.kv["sync_cursor"] = "10"; s.kv["sync_state"] = """{"epoch":"E1","registriert":true,"offsetMs":5,"abgelehnt":[{"tbl":"a"}]}"""
        val t = FakeTransport(ArrayDeque(listOf(ok("""{"applied":2,"rejected":[],"cursor":15,"has_more":false,"changes":[{"tbl":"x","id":"1","f":{},"seq":15}],"server_time_ms":1,"epoch":"E1"}"""))))
        val r = logik(s, t).lauf()
        assertTrue(r is SyncErgebnis.Erfolg)
        val anfrage = Json.parseObjekt(t.aufrufe.single().third!!)
        assertEquals("E1", anfrage["epoch"]); assertEquals(10L, anfrage["cursor"]); assertEquals(2, (anfrage["changes"] as List<*>).size); assertEquals("dev-1", anfrage["device_id"])
        assertTrue(s.oplog.isEmpty())
        assertEquals("15", s.kv["sync_cursor"])
        assertEquals(1, s.inbox.size)
        assertEquals("x", ((Json.parseObjekt(s.inbox[0])["changes"] as List<*>)[0] as Map<*, *>)["tbl"])
        val z = Json.parseObjekt(s.kv["sync_state"]!!)
        assertEquals(5L, z["offsetMs"]); assertEquals(1, (z["abgelehnt"] as List<*>).size)
    }

    @Test fun resetSetztEpocheUndRepushVorCursor() {
        val s = speicher(); s.kv["sync_cursor"] = "99"; s.kv["sync_state"] = """{"epoch":"ALT","registriert":true}"""
        val t = FakeTransport(ArrayDeque(listOf(ok("""{"applied":0,"rejected":[],"cursor":4,"has_more":false,"changes":[],"server_time_ms":1,"epoch":"NEU","reset":true}"""))))
        assertTrue(logik(s, t).lauf() is SyncErgebnis.Erfolg)
        val z = Json.parseObjekt(s.kv["sync_state"]!!)
        assertEquals("NEU", z["epoch"]); assertEquals(true, z["repushOffen"]); assertEquals("4", s.kv["sync_cursor"])
        assertEquals(1, s.abschluesse) // Epoche, repushOffen und Cursor in EINER Transaktion
    }

    @Test fun rueckspruchUebernimmtNichtsUndSendetDanachNichtMehr() {
        val s = speicher(); s.oplog.add(op(1)); s.kv["sync_cursor"] = "99"; s.kv["sync_state"] = """{"epoch":"ALT","registriert":true}"""
        val ant = """{"applied":0,"rejected":[{"i":0,"code":"rueckspruch"}],"cursor":0,"has_more":false,"changes":[{"tbl":"x","id":"1","f":{},"seq":3}],"server_time_ms":1,"epoch":"NEU","reset":true,"verwerfen":true}"""
        val t = FakeTransport(ArrayDeque(listOf(ok(ant))))
        assertTrue(logik(s, t).lauf() is SyncErgebnis.Verwerfen)
        // Nichts übernommen: Oplog, Cursor, Epoche unverändert, keine Inbox, kein repushOffen
        assertEquals(1, s.oplog.size); assertEquals("99", s.kv["sync_cursor"]); assertTrue(s.inbox.isEmpty())
        val z = Json.parseObjekt(s.kv["sync_state"]!!)
        assertEquals("ALT", z["epoch"]); assertEquals(true, z["verwerfenOffen"]); assertNull(z["repushOffen"])
        // Nächster Lauf: kein Netzverkehr, bis die TS-Seite verworfen hat
        val t2 = FakeTransport(ArrayDeque())
        assertTrue(logik(s, t2).lauf() is SyncErgebnis.Verwerfen)
        assertTrue(t2.aufrufe.isEmpty())
        // Nach dem Verwerfen (TS: epoch=null, cursor=0, Flag weg) läuft der Worker normal
        s.oplog.clear(); s.kv["sync_cursor"] = "0"; s.kv["sync_state"] = """{"epoch":null,"registriert":true}"""
        val t3 = FakeTransport(ArrayDeque(listOf(ok("""{"applied":0,"rejected":[],"cursor":3,"has_more":false,"changes":[],"server_time_ms":1,"epoch":"NEU"}"""))))
        assertTrue(logik(s, t3).lauf() is SyncErgebnis.Erfolg)
        val anfrage = Json.parseObjekt(t3.aufrufe.single().third!!)
        assertNull(anfrage["epoch"]); assertEquals(0L, anfrage["cursor"])
    }

    @Test fun abgelehnteBleibenImOplog() {
        val s = speicher(); s.oplog.add(op(1)); s.kv["sync_state"] = """{"registriert":true}"""
        val t = FakeTransport(ArrayDeque(listOf(ok("""{"applied":0,"rejected":[{"i":0,"code":"schema"}],"cursor":1,"has_more":false,"changes":[],"server_time_ms":1,"epoch":"E"}"""))))
        val r = logik(s, t).lauf() as SyncErgebnis.Erfolg
        assertEquals(1, r.abgelehnt); assertEquals(1, s.oplog.size)
        assertEquals(1, t.aufrufe.size) // keine Endlosschleife
    }

    @Test fun registriertSichZuerstUndBeiUnbekanntemGeraet() {
        val s = speicher(); s.oplog.add(op(1))
        val ant = """{"applied":1,"rejected":[],"cursor":2,"has_more":false,"changes":[],"server_time_ms":1,"epoch":"E"}"""
        val t = FakeTransport(ArrayDeque(listOf(ok("{}"), HttpAntwort(409, """{"code":"geraet_unbekannt"}"""), ok("{}"), ok(ant))))
        assertTrue(logik(s, t).lauf() is SyncErgebnis.Erfolg)
        assertEquals(listOf("/api/v1/devices", "/api/v1/sync", "/api/v1/devices", "/api/v1/sync"), t.aufrufe.map { it.second })
        val reg = Json.parseObjekt(t.aufrufe[0].third!!)
        assertEquals("android", reg["plattform"]); assertEquals("1.0.0", reg["app_version"]); assertEquals(1L, reg["user_schema"])
        assertEquals(true, Json.parseObjekt(s.kv["sync_state"]!!)["registriert"])
    }

    @Test fun seitenweiseBisAlleOplogEintraegeUndHasMoreErledigt() {
        val s = speicher(); s.kv["sync_state"] = """{"registriert":true}"""; for (i in 1L..5L) s.oplog.add(op(i))
        val a1 = ok("""{"applied":2,"rejected":[],"cursor":1,"has_more":false,"changes":[],"server_time_ms":1,"epoch":"E"}""")
        val a2 = ok("""{"applied":2,"rejected":[],"cursor":2,"has_more":false,"changes":[],"server_time_ms":1,"epoch":"E"}""")
        val a3 = ok("""{"applied":1,"rejected":[],"cursor":3,"has_more":true,"changes":[{"tbl":"t","id":"1","f":{}}],"server_time_ms":1,"epoch":"E"}""")
        val a4 = ok("""{"applied":0,"rejected":[],"cursor":4,"has_more":false,"changes":[],"server_time_ms":1,"epoch":"E"}""")
        val t = FakeTransport(ArrayDeque(listOf(a1, a2, a3, a4)))
        val r = logik(s, t, seite = 2).lauf() as SyncErgebnis.Erfolg
        assertEquals(4, r.seiten); assertEquals(5, r.gesendet); assertTrue(s.oplog.isEmpty()); assertEquals("4", s.kv["sync_cursor"])
    }

    @Test fun fehlerKlassen() {
        fun mit(a: Any): SyncErgebnis {
            val s = speicher(); s.kv["sync_state"] = """{"registriert":true}"""
            return logik(s, FakeTransport(ArrayDeque(listOf(a)))).lauf()
        }
        assertEquals("update", (mit(HttpAntwort(426, "{}")) as SyncErgebnis.Dauerfehler).art)
        assertEquals("auth", (mit(HttpAntwort(401, "{}")) as SyncErgebnis.Dauerfehler).art)
        assertEquals("auth", (mit(HttpAntwort(403, "{}")) as SyncErgebnis.Dauerfehler).art)
        assertEquals("protokoll", (mit(HttpAntwort(400, "{}")) as SyncErgebnis.Dauerfehler).art)
        assertEquals("protokoll", (mit(ok("kein json")) as SyncErgebnis.Dauerfehler).art)
        assertEquals("protokoll", (mit(ok("""{"cursor":1}""")) as SyncErgebnis.Dauerfehler).art)
        assertEquals(30L, (mit(HttpAntwort(429, "{}", 30)) as SyncErgebnis.Wiederholen).retryNachS)
        assertTrue(mit(HttpAntwort(503, "{}")) is SyncErgebnis.Wiederholen)
        assertTrue(mit(IOException("netz")) is SyncErgebnis.Wiederholen)
    }

    @Test fun zuGrosseSeiteHalbiertDasLimit() {
        val s = speicher(); s.kv["sync_state"] = """{"registriert":true}"""
        val t = FakeTransport(ArrayDeque(listOf(HttpAntwort(413, "{}"), ok("""{"applied":0,"rejected":[],"cursor":0,"has_more":false,"changes":[],"server_time_ms":1}"""))))
        assertTrue(logik(s, t, 400).lauf() is SyncErgebnis.Erfolg)
        assertEquals(400L, Json.parseObjekt(t.aufrufe[0].third!!)["limit"]); assertEquals(200L, Json.parseObjekt(t.aufrufe[1].third!!)["limit"])
    }
}

class HaWsTest {
    @Test fun grosseSeiteWirdInInboxTeileZerlegt() {
        val changes = (1..50).map { linkedMapOf("tbl" to "x", "id" to "i$it", "f" to linkedMapOf("t" to "a".repeat(100))) }
        val teile = SyncWorkerLogik.inboxTeile(changes, 1000)
        assertTrue(teile.size > 1)
        assertTrue(teile.all { it.length <= 1000 + 20 })
        val zurueck = teile.flatMap { Json.parseObjekt(it)["changes"] as List<*> }
        assertEquals(changes.map { it["id"] }, zurueck.map { (it as Map<*, *>)["id"] })
        assertEquals(emptyList<String>(), SyncWorkerLogik.inboxTeile(emptyList<Any>()))
        // eine einzelne Riesen-Änderung bleibt ein (eigener) Teil
        assertEquals(1, SyncWorkerLogik.inboxTeile(listOf(linkedMapOf("tbl" to "x", "id" to "y", "f" to "b".repeat(5000))), 1000).size)
    }

    private class FakeKanal(eingang: List<String>) : WsKanal {
        val ein = ArrayDeque(eingang)
        val aus = ArrayList<String>()
        override fun senden(text: String) { aus.add(text) }
        override fun empfangen(timeoutMs: Long): String = if (ein.isEmpty()) throw IOException("leer") else ein.removeFirst()
        override fun close() {}
    }

    private val begruessung = """{"type":"auth_required","ha_version":"2026.1.0"}"""

    @Test fun anmeldenOk() {
        val k = FakeKanal(listOf(begruessung, """{"type":"auth_ok"}"""))
        HaWs.anmelden(k, "TOKEN")
        assertEquals("""{"type":"auth","access_token":"TOKEN"}""", k.aus.single())
    }

    @Test fun anmeldenAbgelehnt() {
        try { HaWs.anmelden(FakeKanal(listOf(begruessung, """{"type":"auth_invalid"}""")), "T"); fail() } catch (_: AuthAbgelehnt) { }
        try { HaWs.anmelden(FakeKanal(listOf("""{"type":"x"}""")), "T"); fail() } catch (_: IOException) { }
    }

    @Test fun ingressDirekt() {
        val k = FakeKanal(listOf(
            """{"id":1,"type":"result","success":true,"result":{"ingress_url":"/api/hassio_ingress/abcdefgh12345678/"}}""",
            """{"event":{}, "type":"event"}""",
            """{"id":2,"type":"result","success":true,"result":{"session":"sess-1"}}""",
        ))
        val z = HaWs.ingress(k, "ab12_fitness")
        assertEquals("/api/hassio_ingress/abcdefgh12345678/", z.ingressUrl); assertEquals("sess-1", z.session)
        assertEquals("""{"id":1,"type":"supervisor/ingress/info","slug":"ab12_fitness"}""", k.aus[0])
    }

    @Test fun ingressAusweichweg() {
        val k = FakeKanal(listOf(
            """{"id":1,"type":"result","success":false,"error":{"code":"unknown_command","message":"x"}}""",
            """{"id":2,"type":"result","success":true,"result":{"ingress_url":"/api/hassio_ingress/abcdefgh12345678"}}""",
            """{"id":3,"type":"result","success":true,"result":{"session":"s2"}}""",
        ))
        val z = HaWs.ingress(k, "ab12_fitness")
        assertEquals("s2", z.session)
        assertTrue(k.aus[1].contains("supervisor/api") && k.aus[1].contains("/addons/ab12_fitness/info"))
        assertTrue(k.aus[2].contains("/ingress/session"))
    }

    @Test fun unsichereSessionWirdAbgelehnt() {
        val k = FakeKanal(listOf(
            """{"id":1,"type":"result","success":true,"result":{"ingress_url":"/api/hassio_ingress/abcdefgh12345678"}}""",
            """{"id":2,"type":"result","success":true,"result":{"session":"a; b"}}""",
        ))
        try { HaWs.ingress(k, "ab12_fitness"); fail() } catch (_: IOException) { }
    }

    @Test fun slugListe() {
        val k = FakeKanal(listOf("""{"id":1,"type":"result","success":true,"result":{"addons":[{"slug":"core_ssh"},{"slug":"a1b2_fitness"},{"slug":"../x_fitness"}]}}"""))
        assertEquals(listOf("a1b2_fitness"), HaWs.fitnessSlugs(k))
    }
}
