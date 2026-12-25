package de.kaipicture.fitness.kern

/** Fehler, dessen Text an die Web-Oberfläche gehen darf (nie Token, Pfade oder Nutzdaten). */
class RpcFehler(meldung: String) : Exception(meldung)

class RpcAnfrage(val id: Long, val methode: String, val params: Params)

/** Typgeprüfter Zugriff auf die Parameter einer Anfrage. Jede Abweichung ist ein `RpcFehler`. */
class Params(val roh: Map<String, Any?>) {
    fun text(k: String, maxLaenge: Int = 4096, muster: Regex? = null): String {
        val v = roh[k] as? String ?: throw RpcFehler("Parameter $k: Text erwartet")
        if (v.length > maxLaenge) throw RpcFehler("Parameter $k zu lang")
        if (muster != null && !muster.matches(v)) throw RpcFehler("Parameter $k ungültig")
        return v
    }

    fun textOpt(k: String, maxLaenge: Int = 4096, muster: Regex? = null): String? = if (roh[k] == null) null else text(k, maxLaenge, muster)

    fun zahl(k: String, min: Long = Long.MIN_VALUE, max: Long = Long.MAX_VALUE): Long {
        val v = when (val w = roh[k]) {
            is Long -> w
            is Double -> if (w == Math.floor(w) && Math.abs(w) < 9.0e15) w.toLong() else throw RpcFehler("Parameter $k: ganze Zahl erwartet")
            else -> throw RpcFehler("Parameter $k: Zahl erwartet")
        }
        if (v < min || v > max) throw RpcFehler("Parameter $k außerhalb des Bereichs")
        return v
    }

    fun zahlOpt(k: String, min: Long = Long.MIN_VALUE, max: Long = Long.MAX_VALUE): Long? = if (roh[k] == null) null else zahl(k, min, max)

    fun bool(k: String): Boolean = roh[k] as? Boolean ?: throw RpcFehler("Parameter $k: Wahrheitswert erwartet")

    fun boolOpt(k: String, standard: Boolean): Boolean = if (roh[k] == null) standard else bool(k)

    @Suppress("UNCHECKED_CAST")
    fun objekt(k: String): Map<String, Any?> = roh[k] as? Map<String, Any?> ?: throw RpcFehler("Parameter $k: Objekt erwartet")

    @Suppress("UNCHECKED_CAST")
    fun objektOpt(k: String): Map<String, Any?>? = if (roh[k] == null) null else objekt(k)

    @Suppress("UNCHECKED_CAST")
    fun liste(k: String, maxAnzahl: Int = 100_000): List<Any?> {
        val l = roh[k] as? List<Any?> ?: throw RpcFehler("Parameter $k: Liste erwartet")
        if (l.size > maxAnzahl) throw RpcFehler("Parameter $k: zu viele Einträge")
        return l
    }

    @Suppress("UNCHECKED_CAST")
    fun listeOpt(k: String, maxAnzahl: Int = 100_000): List<Any?>? = if (roh[k] == null) null else liste(k, maxAnzahl)
}

/** Antwortkanal einer Anfrage; genau einmal aufrufen. */
interface Antwort {
    /** `result` als JSON-Text. */
    fun senden(json: String)

    /** Fehlertext für die Oberfläche (keine Geheimnisse). */
    fun fehler(text: String)
}

/**
 * JSON-RPC der Brücke (Vertrag: web/platform/src/android.ts, Fixtures: schema/vertrag/bruecke.json).
 * Anfrage {id, method, params} → Antwort {id, result} | {id, error:"Text"}; Ereignis {event, data} ohne id.
 * Nur registrierte Methoden sind erreichbar (Allowlist); alles andere wird abgelehnt.
 */
object Rpc {
    /** Obergrenze einer Nachricht (Zeichen). Sync-Seiten und Export liegen deutlich darunter. */
    const val MAX_NACHRICHT = 32_000_000
    const val MAX_ID = 9_007_199_254_740_991L
    private val METHODE = Regex("^[a-z][a-zA-Z0-9]{0,30}(\\.[a-z][a-zA-Z0-9]{0,30})?$")

    fun parse(roh: String?): RpcAnfrage {
        if (roh == null || roh.length > MAX_NACHRICHT) throw RpcFehler("ungültige Anfrage")
        val m = try { Json.parseObjekt(roh, 12) } catch (e: JsonFehler) { throw RpcFehler("ungültige Anfrage") }
        val id = m["id"] as? Long ?: throw RpcFehler("ungültige Anfrage")
        if (id < 1 || id > MAX_ID) throw RpcFehler("ungültige Anfrage")
        val methode = m["method"] as? String ?: throw RpcFehler("ungültige Anfrage")
        if (!METHODE.matches(methode)) throw RpcFehler("ungültige Anfrage")
        @Suppress("UNCHECKED_CAST")
        val params = when (val p = m["params"]) {
            null -> emptyMap()
            is Map<*, *> -> p as Map<String, Any?>
            else -> throw RpcFehler("ungültige Anfrage")
        }
        return RpcAnfrage(id, methode, Params(params))
    }

    fun ok(id: Long, resultJson: String): String = """{"id":$id,"result":$resultJson}"""

    fun fehler(id: Long, text: String): String = """{"id":$id,"error":${Json.quote(text)}}"""

    fun ereignis(name: String, dataJson: String = "null"): String = """{"event":${Json.quote(name)},"data":$dataJson}"""
}

class RpcRouter(private val log: (String) -> Unit = {}) {
    private val handler = HashMap<String, (Params, Antwort) -> Unit>()

    /** Synchrone Methode: liefert den `result`-Teil als JSON-Text. Läuft auf dem Arbeits-Thread, darf blockieren. */
    fun registriere(name: String, h: (Params) -> String) {
        handler[name] = { p, a -> a.senden(h(p)) }
    }

    /** Asynchrone Methode (Dialoge, Berechtigungen): ruft `a.senden(result)` später selbst; Fehler über RpcFehler im Handler oder `a`-Wrapper. */
    fun registriereAsync(name: String, h: (Params, Antwort) -> Unit) {
        handler[name] = h
    }

    fun methoden(): Set<String> = handler.keys.toSet()

    /** Verarbeitet eine Roh-Nachricht und ruft `ausgabe` genau einmal mit der fertigen Antwort (auch bei Fehlern). */
    fun verarbeite(roh: String?, ausgabe: (String) -> Unit) {
        val anfrage = try {
            Rpc.parse(roh)
        } catch (e: RpcFehler) {
            ausgabe(Rpc.fehler(0, e.message ?: "ungültige Anfrage"))
            return
        }
        val h = handler[anfrage.methode]
        if (h == null) {
            ausgabe(Rpc.fehler(anfrage.id, "unbekannte Methode"))
            return
        }
        var gesendet = false
        val antwort = object : Antwort {
            override fun senden(json: String) {
                if (!gesendet) {
                    gesendet = true
                    ausgabe(Rpc.ok(anfrage.id, json))
                }
            }

            override fun fehler(text: String) {
                if (!gesendet) {
                    gesendet = true
                    ausgabe(Rpc.fehler(anfrage.id, text))
                }
            }
        }
        try {
            h(anfrage.params, antwort)
        } catch (e: RpcFehler) {
            antwort.fehler(e.message ?: "Fehler")
        } catch (e: Exception) {
            log("RPC ${anfrage.methode}: ${e.javaClass.simpleName}")
            antwort.fehler("interner Fehler")
        }
    }
}

/** Lebenszeichen; Antwort `"android <Hüllenversion>"` (web/platform/src/android.ts `ping`). */
fun RpcRouter.registrierePing(huellenVersion: String) {
    registriere("ping") { Json.quote("android $huellenVersion") }
}
