package de.kaipicture.fitness.kern

import java.io.IOException

class OplogZeile(val seq: Long, val payload: String)

class HttpAntwort(val status: Int, val body: String, val retryNachS: Long? = null)

/** Netzzugang zur Add-on-API (Ingress oder Direktport). Wirft `IOException` bei Netzfehlern; Tokens bleiben im Inneren. */
interface HaTransport {
    fun anfrage(methode: String, pfad: String, body: String?): HttpAntwort
}

/** Zugriff des Hintergrund-Workers auf den lokalen Speicher (SQLite in Android, Fake im Unit-Test). */
interface LokalerSpeicher {
    fun kvLies(k: String): String?

    /** Älteste noch unbestätigte Änderungen (aufsteigend nach `seq`). */
    fun oplog(limit: Int): List<OplogZeile>

    /**
     * Eine Transaktion: Oplog bis `oplogBis` löschen, `inboxPayloads` der Reihe nach anhängen, `kv` schreiben.
     * Reihenfolge-Pflicht (sync.md): Daten und Cursor gemeinsam – nie der Cursor ohne die Inbox.
     */
    fun seiteAbschliessen(oplogBis: Long?, inboxPayloads: List<String>, kv: Map<String, String>)
}

sealed class SyncErgebnis {
    class Erfolg(val gesendet: Int, val empfangen: Int, val seiten: Int, val abgelehnt: Int) : SyncErgebnis()
    /** Vorübergehend (Netz, 5xx, 429): WorkManager soll mit Backoff erneut versuchen. */
    class Wiederholen(val grund: String, val retryNachS: Long? = null) : SyncErgebnis()
    /** Dauerhaft bis der Nutzer eingreift („auth“, „update“, „protokoll“): kein Wiederholen. */
    class Dauerfehler(val art: String) : SyncErgebnis()
    /** Noch nichts zu tun/einzurichten (z. B. App nie gestartet → keine device_id). */
    class NichtBereit(val grund: String) : SyncErgebnis()
    /**
     * Rücksprung: Der Server verlangt, dass dieses Gerät seinen Stand verwirft (`verwerfen:true`). Das erledigt die TS-Seite beim
     * nächsten Start (lokale Sicherung + Verwerfen); bis dahin sendet der Worker nichts mehr (`verwerfenOffen` in `sync_state`).
     */
    object Verwerfen : SyncErgebnis()
}

/**
 * Hintergrund-Sync (sync.md „Hintergrund-Worker“): nur Transport. Liest `oplog`, sendet, legt Antwort-`changes` unverändert in
 * `inbox`, setzt `kv.sync_cursor`, löscht bestätigte Oplog-Einträge. Mischlogik bleibt in TS.
 * Abnahme WP7: sendet die Epoche mit; bei `reset:true` werden Epoche und `repushOffen` in `sync_state` gesetzt, bevor der Cursor
 * gespeichert wird (gleiche Transaktion). Abgelehnte Änderungen bleiben im Oplog, die TS-Seite behandelt sie.
 * Rücksprung (`verwerfen:true`): nichts von der Antwort übernehmen (kein Cursor, keine Inbox, kein Bestätigen), nur
 * `verwerfenOffen` in `sync_state` setzen; solange es gesetzt ist, sendet der Worker nichts (die TS-Seite verwirft und löscht es).
 */
class SyncWorkerLogik(
    private val speicher: LokalerSpeicher,
    private val transport: HaTransport,
    private val geraeteName: String,
    private val appVersion: String,
    private val seitenGroesse: Int = 2000,
    private val maxSeiten: Int = 50,
) {
    fun lauf(): SyncErgebnis {
        val geraetId = speicher.kvLies(KV_GERAET)?.takeIf { it.isNotBlank() } ?: return SyncErgebnis.NichtBereit("keine device_id")
        val userSchema = speicher.kvLies(KV_SCHEMA)?.toIntOrNull() ?: return SyncErgebnis.NichtBereit("kein user_schema")
        val zustand: MutableMap<String, Any?> = ladeZustand()
        if (zustand["verwerfenOffen"] == true) return SyncErgebnis.Verwerfen
        var cursor = speicher.kvLies(KV_CURSOR)?.toLongOrNull()?.takeIf { it >= 0 } ?: 0L
        var limit = seitenGroesse
        var gesendet = 0
        var empfangen = 0
        var abgelehntGesamt = 0
        var neuRegistriert = false

        try {
            if (zustand["registriert"] != true) {
                val f = registriere(geraetId, userSchema)
                if (f != null) return f
                zustand["registriert"] = true
                speicher.seiteAbschliessen(null, emptyList(), mapOf(KV_ZUSTAND to Json.write(zustand)))
            }
            var seite = 0
            while (seite < maxSeiten) {
                val ops = speicher.oplog(limit)
                val body = baueAnfrage(geraetId, userSchema, cursor, limit, zustand["epoch"] as? String, ops)
                val a = transport.anfrage("POST", "/api/v1/sync", body)
                if (a.status == 409 && !neuRegistriert && codeVon(a.body) == "geraet_unbekannt") {
                    neuRegistriert = true
                    zustand["registriert"] = false
                    val f = registriere(geraetId, userSchema)
                    if (f != null) return f
                    zustand["registriert"] = true
                    continue
                }
                if (a.status == 413 && limit > 50) {
                    limit = maxOf(50, limit / 2)
                    continue
                }
                if (a.status != 200) return fehlerAusStatus(a)
                val antwort = try { Json.parseObjekt(a.body) } catch (_: JsonFehler) { return SyncErgebnis.Dauerfehler("protokoll") }
                val neuerCursor = (antwort["cursor"] as? Long)?.takeIf { it >= 0 } ?: return SyncErgebnis.Dauerfehler("protokoll")
                val hatMehr = antwort["has_more"] as? Boolean ?: return SyncErgebnis.Dauerfehler("protokoll")
                val changes = antwort["changes"] as? List<*> ?: return SyncErgebnis.Dauerfehler("protokoll")
                val abgelehnt = (antwort["rejected"] as? List<*>)?.size ?: 0

                if (antwort["verwerfen"] == true) {
                    zustand["verwerfenOffen"] = true
                    speicher.seiteAbschliessen(null, emptyList(), mapOf(KV_ZUSTAND to Json.write(zustand)))
                    return SyncErgebnis.Verwerfen
                }
                if (antwort["epoch"] is String) zustand["epoch"] = antwort["epoch"]
                if (antwort["reset"] == true) zustand["repushOffen"] = true
                // Bestätigen nur, wenn nichts abgelehnt wurde: abgelehnte Änderungen behandelt der TS-Client (Neustempeln/Anzeige).
                val oplogBis = if (ops.isNotEmpty() && abgelehnt == 0) ops.last().seq else null
                speicher.seiteAbschliessen(
                    oplogBis,
                    inboxTeile(changes),
                    mapOf(KV_ZUSTAND to Json.write(zustand), KV_CURSOR to neuerCursor.toString()),
                )
                cursor = neuerCursor
                gesendet += ops.size
                empfangen += changes.size
                abgelehntGesamt += abgelehnt
                seite++
                val nochOffen = oplogBis != null && ops.size >= limit
                if (!hatMehr && !nochOffen) return SyncErgebnis.Erfolg(gesendet, empfangen, seite, abgelehntGesamt)
            }
            return SyncErgebnis.Wiederholen("zu viele Seiten")
        } catch (_: IOException) {
            return SyncErgebnis.Wiederholen("Netz")
        }
    }

    private fun ladeZustand(): MutableMap<String, Any?> {
        val roh = speicher.kvLies(KV_ZUSTAND) ?: return LinkedHashMap()
        return try { LinkedHashMap(Json.parseObjekt(roh)) } catch (_: JsonFehler) { LinkedHashMap() }
    }

    private fun registriere(geraetId: String, userSchema: Int): SyncErgebnis? {
        val body = Json.write(
            linkedMapOf("device_id" to geraetId, "name" to geraeteName, "plattform" to "android", "app_version" to appVersion, "user_schema" to userSchema),
        )
        val a = transport.anfrage("POST", "/api/v1/devices", body)
        return if (a.status == 200) null else fehlerAusStatus(a)
    }

    private fun baueAnfrage(geraetId: String, userSchema: Int, cursor: Long, limit: Int, epoch: String?, ops: List<OplogZeile>): String {
        val sb = StringBuilder(256 + ops.sumOf { it.payload.length + 1 })
        sb.append("{\"device_id\":").append(Json.quote(geraetId))
            .append(",\"user_schema\":").append(userSchema)
            .append(",\"cursor\":").append(cursor)
            .append(",\"limit\":").append(limit)
            .append(",\"epoch\":").append(if (epoch == null) "null" else Json.quote(epoch))
            .append(",\"changes\":[")
        ops.forEachIndexed { i, o -> if (i > 0) sb.append(','); sb.append(o.payload) }
        return sb.append("]}").toString()
    }

    private fun codeVon(body: String): String? = try { Json.parseObjekt(body)["code"] as? String } catch (_: JsonFehler) { null }

    private fun fehlerAusStatus(a: HttpAntwort): SyncErgebnis = when {
        a.status == 426 -> SyncErgebnis.Dauerfehler("update")
        a.status == 401 || a.status == 403 -> SyncErgebnis.Dauerfehler("auth")
        a.status == 429 || a.status == 408 || a.status >= 500 -> SyncErgebnis.Wiederholen("HTTP ${a.status}", a.retryNachS)
        else -> SyncErgebnis.Dauerfehler("protokoll")
    }

    companion object {
        /**
         * Obergrenze je Inbox-Zeile (Zeichen). Android-CursorWindow fasst je Zeile höchstens ~2 MB (UTF-8); eine Seite mit
         * 2000 Änderungen kann größer sein und wäre dann beim Laden nicht mehr lesbar. Deshalb wird jede Seite in Teile zerlegt.
         */
        const val MAX_INBOX_ZEICHEN = 400_000

        /** `changes` → ein oder mehrere `{"changes":[…]}` (Reihenfolge bleibt; eine einzelne Riesen-Änderung bildet einen eigenen Teil). */
        fun inboxTeile(changes: List<*>, maxZeichen: Int = MAX_INBOX_ZEICHEN): List<String> {
            val teile = ArrayList<String>()
            val sb = StringBuilder()
            var n = 0
            fun abschliessen() {
                if (n > 0) teile.add("{\"changes\":[$sb]}")
                sb.setLength(0)
                n = 0
            }
            for (c in changes) {
                val j = Json.write(c)
                if (n > 0 && sb.length + 1 + j.length > maxZeichen) abschliessen()
                if (n > 0) sb.append(',')
                sb.append(j)
                n++
            }
            abschliessen()
            return teile
        }

        const val KV_GERAET = "device_id"
        const val KV_SCHEMA = "user_schema"
        const val KV_CURSOR = "sync_cursor"
        const val KV_ZUSTAND = "sync_state"
    }
}
