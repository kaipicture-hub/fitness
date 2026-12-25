package de.kaipicture.fitness.kern

import java.io.IOException

/** Nachrichtenkanal einer WebSocket-Sitzung (OkHttp in der App, Fake im Test). `empfangen` blockiert und wirft `IOException` bei Zeitüberschreitung/Abbruch. */
interface WsKanal : AutoCloseable {
    fun senden(text: String)
    fun empfangen(timeoutMs: Long): String
}

class AuthAbgelehnt : Exception("Home Assistant hat die Anmeldung abgelehnt")

class BefehlFehler(val code: String) : Exception("Befehl fehlgeschlagen ($code)")

class IngressZugang(val ingressUrl: String, val session: String)

/**
 * Home-Assistant-WebSocket-Protokoll für den Ingress-Zugang (sync.md §1, Ablauf A):
 * auth_required → auth → auth_ok → supervisor/ingress/info + /session; Ausweichweg über `supervisor/api` (nur Admins).
 * Token und Session erscheinen nie in Fehlertexten.
 */
object HaWs {
    const val TIMEOUT_MS = 15_000L

    fun anmelden(k: WsKanal, token: String) {
        val erste = Json.parseObjekt(k.empfangen(TIMEOUT_MS))
        if (erste["type"] != "auth_required") throw IOException("unerwartete Begrüßung")
        k.senden(Json.write(linkedMapOf("type" to "auth", "access_token" to token)))
        when (Json.parseObjekt(k.empfangen(TIMEOUT_MS))["type"]) {
            "auth_ok" -> return
            "auth_invalid" -> throw AuthAbgelehnt()
            else -> throw IOException("unerwartete Antwort auf die Anmeldung")
        }
    }

    /** Sendet einen Befehl und wartet auf `result` mit passender id (Ereignisse/Pings dazwischen werden übersprungen). */
    fun befehl(k: WsKanal, id: Int, felder: Map<String, Any?>): Any? {
        val m = LinkedHashMap<String, Any?>()
        m["id"] = id.toLong()
        m.putAll(felder)
        k.senden(Json.write(m))
        repeat(50) {
            val a = try { Json.parseObjekt(k.empfangen(TIMEOUT_MS)) } catch (e: JsonFehler) { throw IOException("ungültige Antwort") }
            if (a["id"] == id.toLong() && a["type"] == "result") {
                if (a["success"] == true) return a["result"]
                @Suppress("UNCHECKED_CAST")
                val code = ((a["error"] as? Map<String, Any?>)?.get("code") as? String)?.take(40) ?: "unbekannt"
                throw BefehlFehler(code)
            }
        }
        throw IOException("keine Antwort")
    }

    @Suppress("UNCHECKED_CAST")
    private fun objekt(v: Any?): Map<String, Any?> = v as? Map<String, Any?> ?: throw IOException("unerwartetes Ergebnis")

    /** `ingress_url` und Session des Add-ons; neue Befehle zuerst, dann der Admin-Ausweichweg. */
    fun ingress(k: WsKanal, slug: String): IngressZugang {
        require(HaUrl.slugGueltig(slug))
        var id = 1
        val url: String
        val session: String
        try {
            url = objekt(befehl(k, id++, linkedMapOf("type" to "supervisor/ingress/info", "slug" to slug)))["ingress_url"] as? String ?: throw IOException("keine ingress_url")
            session = objekt(befehl(k, id++, linkedMapOf("type" to "supervisor/ingress/session", "slug" to slug)))["session"] as? String ?: throw IOException("keine Session")
        } catch (e: BefehlFehler) {
            val u = objekt(befehl(k, id++, linkedMapOf("type" to "supervisor/api", "endpoint" to "/addons/$slug/info", "method" to "get")))["ingress_url"] as? String
                ?: throw IOException("keine ingress_url")
            val s = objekt(befehl(k, id++, linkedMapOf("type" to "supervisor/api", "endpoint" to "/ingress/session", "method" to "post")))["session"] as? String
                ?: throw IOException("keine Session")
            return pruefe(u, s)
        }
        return pruefe(url, session)
    }

    private fun pruefe(url: String, session: String): IngressZugang {
        if (session.isEmpty() || session.length > 512 || session.any { it <= ' ' || it == ';' || it == ',' || it == '"' }) throw IOException("Session ungültig")
        return IngressZugang(url, session)
    }

    /** Slugs aller installierten Add-ons mit Endung `_fitness` (Gerät merkt sich den ersten Treffer). */
    fun fitnessSlugs(k: WsKanal): List<String> {
        val r = objekt(befehl(k, 1, linkedMapOf("type" to "supervisor/api", "endpoint" to "/addons", "method" to "get")))
        val liste = r["addons"] as? List<*> ?: throw IOException("unerwartetes Ergebnis")
        return liste.mapNotNull { (it as? Map<*, *>)?.get("slug") as? String }.filter { HaUrl.istFitnessSlug(it) }
    }
}
