package de.kaipicture.fitness

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import de.kaipicture.fitness.kern.Json
import de.kaipicture.fitness.kern.LokalerSpeicher
import de.kaipicture.fitness.kern.OplogZeile
import de.kaipicture.fitness.kern.Params
import de.kaipicture.fitness.kern.RpcFehler

/**
 * Persistenter Store der Hülle (datenmodell.md §1): generischer Zeilenspeicher `rows` + `oplog`, `inbox`, `kv`, `cache`.
 * Erfüllt den Core-Port `PersistenceAdapter` (über die Brücke, `persistenz.*`) und für den Hintergrund-Worker `LokalerSpeicher`.
 * Jeder Commit der Oberfläche ist genau eine SQLite-Transaktion (WAL; Prozess-Kill verliert nichts Bestätigtes).
 * Fachlogik gibt es hier nicht; `data`/`hlc` werden als JSON-Text durchgereicht.
 */
class SqliteSpeicher private constructor(context: Context) : SQLiteOpenHelper(context.applicationContext, DB_NAME, null, DB_VERSION), LokalerSpeicher {

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.enableWriteAheadLogging()
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE rows (tbl TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, hlc TEXT NOT NULL, v INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (tbl, id))")
        db.execSQL("CREATE INDEX rows_seq ON rows(seq)")
        db.execSQL("CREATE TABLE oplog (seq INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL, erstellt INTEGER NOT NULL)")
        db.execSQL("CREATE TABLE inbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL)")
        db.execSQL("CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)")
        db.execSQL("CREATE TABLE cache (k TEXT PRIMARY KEY, v TEXT NOT NULL, quelle_hash TEXT)")
    }

    override fun onUpgrade(db: SQLiteDatabase, alt: Int, neu: Int) {
        // Schema-Änderungen der Hülle kommen als additive Migrationen hier hinein (user_schema-Migrationen laufen in TS).
    }

    override fun onDowngrade(db: SQLiteDatabase, alt: Int, neu: Int) {
        throw IllegalStateException("Datenbank stammt von einer neueren App-Version")
    }

    // ---- Lesen (seitenweise, damit 10 Jahre Daten nicht als eine Riesen-Nachricht über die Brücke gehen) ----------------

    /** Ergebnis einer Seite: `items` ist ein fertiges JSON-Array, `weiter` der Wert für `nach` der nächsten Seite (null = Ende). */
    class Seite(val itemsJson: String, val weiter: Long?)

    fun seiteRows(nach: Long, limit: Int): Seite {
        val sb = StringBuilder("[")
        var n = 0
        var letzte = nach
        readableDatabase.rawQuery("SELECT rowid, tbl, id, data, hlc, v, seq FROM rows WHERE rowid > ? ORDER BY rowid LIMIT ?", arrayOf(nach.toString(), limit.toString())).use { c ->
            while (c.moveToNext()) {
                if (n++ > 0) sb.append(',')
                letzte = c.getLong(0)
                sb.append("{\"tbl\":").append(Json.quote(c.getString(1)))
                    .append(",\"id\":").append(Json.quote(c.getString(2)))
                    .append(",\"data\":").append(c.getString(3))
                    .append(",\"hlc\":").append(c.getString(4))
                    .append(",\"v\":").append(c.getLong(5))
                    .append(",\"seq\":").append(c.getLong(6)).append('}')
            }
        }
        return Seite(sb.append(']').toString(), if (n >= limit) letzte else null)
    }

    fun seiteOplog(nach: Long, limit: Int): Seite {
        val sb = StringBuilder("[")
        var n = 0
        var letzte = nach
        readableDatabase.rawQuery("SELECT seq, payload, erstellt FROM oplog WHERE seq > ? ORDER BY seq LIMIT ?", arrayOf(nach.toString(), limit.toString())).use { c ->
            while (c.moveToNext()) {
                if (n++ > 0) sb.append(',')
                letzte = c.getLong(0)
                sb.append("{\"seq\":").append(letzte).append(",\"change\":").append(c.getString(1)).append(",\"erstellt\":").append(c.getLong(2)).append('}')
            }
        }
        return Seite(sb.append(']').toString(), if (n >= limit) letzte else null)
    }

    fun seiteInbox(nach: Long, limit: Int): Seite {
        val sb = StringBuilder("[")
        var n = 0
        var letzte = nach
        readableDatabase.rawQuery("SELECT seq, payload FROM inbox WHERE seq > ? ORDER BY seq LIMIT ?", arrayOf(nach.toString(), limit.toString())).use { c ->
            while (c.moveToNext()) {
                if (n++ > 0) sb.append(',')
                letzte = c.getLong(0)
                sb.append("{\"seq\":").append(letzte).append(",\"payload\":").append(Json.quote(c.getString(1))).append('}')
            }
        }
        return Seite(sb.append(']').toString(), if (n >= limit) letzte else null)
    }

    fun kvAlle(): String {
        val m = LinkedHashMap<String, Any?>()
        readableDatabase.rawQuery("SELECT k, v FROM kv", null).use { c -> while (c.moveToNext()) m[c.getString(0)] = c.getString(1) }
        return Json.write(m)
    }

    // ---- Schreiben (eine Transaktion je Commit) ---------------------------------------------------------------------

    /** Params wie `CommitBatch` (persistence.ts): rows, oplogNeu, oplogBis?, inboxBis?, kv?. Alles oder nichts. */
    fun commit(p: Params) {
        val rows = p.liste("rows")
        val oplogNeu = p.liste("oplogNeu")
        val oplogBis = p.zahlOpt("oplogBis", 0)
        val inboxBis = p.zahlOpt("inboxBis", 0)
        val kv = p.objektOpt("kv")
        // Alles zuerst prüfen/aufbereiten, dann schreiben (ungültige Eingabe darf keine halbe Transaktion hinterlassen).
        val zeilen = rows.map { Zeile.aus(it) }
        val ops = oplogNeu.map { Op.aus(it) }
        val kvPaare = kv?.map { (k, v) ->
            if (k.isEmpty() || k.length > 100 || v !is String) throw RpcFehler("kv ungültig")
            k to v
        } ?: emptyList()

        val db = writableDatabase
        db.beginTransaction()
        try {
            if (zeilen.isNotEmpty()) {
                val st = db.compileStatement("INSERT OR REPLACE INTO rows (tbl, id, data, hlc, v, seq) VALUES (?,?,?,?,?,?)")
                try {
                    for (z in zeilen) {
                        st.clearBindings()
                        st.bindString(1, z.tbl); st.bindString(2, z.id); st.bindString(3, z.data); st.bindString(4, z.hlc)
                        st.bindLong(5, z.v); st.bindLong(6, z.seq)
                        st.executeInsert()
                    }
                } finally { st.close() }
            }
            if (ops.isNotEmpty()) {
                val st = db.compileStatement("INSERT OR IGNORE INTO oplog (seq, payload, erstellt) VALUES (?,?,?)")
                try {
                    for (o in ops) {
                        st.clearBindings()
                        st.bindLong(1, o.seq); st.bindString(2, o.payload); st.bindLong(3, o.erstellt)
                        st.executeInsert()
                    }
                } finally { st.close() }
            }
            if (oplogBis != null) db.execSQL("DELETE FROM oplog WHERE seq <= ?", arrayOf<Any>(oplogBis))
            if (inboxBis != null) db.execSQL("DELETE FROM inbox WHERE seq <= ?", arrayOf<Any>(inboxBis))
            for ((k, v) in kvPaare) db.execSQL("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)", arrayOf<Any>(k, v))
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    private class Zeile(val tbl: String, val id: String, val data: String, val hlc: String, val v: Long, val seq: Long) {
        companion object {
            fun aus(w: Any?): Zeile {
                val p = Params(w.alsObjekt())
                val tbl = p.text("tbl", 64, TABELLE)
                val id = p.text("id", 128)
                val hlc = p.objekt("hlc")
                if (hlc.values.any { it !is String }) throw RpcFehler("hlc ungültig")
                return Zeile(tbl, id, Json.write(p.objekt("data")), Json.write(hlc), p.zahl("v", 0, 1_000_000), p.zahl("seq", 0))
            }
        }
    }

    private class Op(val seq: Long, val payload: String, val erstellt: Long) {
        companion object {
            fun aus(w: Any?): Op {
                val p = Params(w.alsObjekt())
                val change = p.objekt("change")
                if (change["tbl"] !is String || change["id"] !is String || change["f"] !is Map<*, *>) throw RpcFehler("oplog ungültig")
                return Op(p.zahl("seq", 1), Json.write(change), p.zahl("erstellt", 0))
            }
        }
    }

    // ---- Cache (nur lokal, jederzeit neu berechenbar) -----------------------------------------------------------------

    fun cacheLesen(k: String): String? {
        readableDatabase.rawQuery("SELECT v, quelle_hash FROM cache WHERE k = ?", arrayOf(k)).use { c ->
            if (!c.moveToFirst()) return null
            return Json.write(linkedMapOf("wert" to c.getString(0), "quelleHash" to (if (c.isNull(1)) null else c.getString(1))))
        }
    }

    fun cacheSchreiben(k: String, wert: String, quelleHash: String?) {
        writableDatabase.execSQL("INSERT OR REPLACE INTO cache (k, v, quelle_hash) VALUES (?,?,?)", arrayOf(k, wert, quelleHash))
    }

    fun cacheLeeren(praefix: String) {
        if (praefix.isEmpty()) writableDatabase.execSQL("DELETE FROM cache")
        else writableDatabase.execSQL("DELETE FROM cache WHERE substr(k, 1, ?) = ?", arrayOf<Any>(praefix.length.toLong(), praefix))
    }

    // ---- LokalerSpeicher (Hintergrund-Worker) --------------------------------------------------------------------------

    override fun kvLies(k: String): String? =
        readableDatabase.rawQuery("SELECT v FROM kv WHERE k = ?", arrayOf(k)).use { c -> if (c.moveToFirst()) c.getString(0) else null }

    override fun oplog(limit: Int): List<OplogZeile> {
        val l = ArrayList<OplogZeile>()
        readableDatabase.rawQuery("SELECT seq, payload FROM oplog ORDER BY seq LIMIT ?", arrayOf(limit.toString())).use { c ->
            while (c.moveToNext()) l.add(OplogZeile(c.getLong(0), c.getString(1)))
        }
        return l
    }

    override fun seiteAbschliessen(oplogBis: Long?, inboxPayload: String?, kv: Map<String, String>) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            if (oplogBis != null) db.execSQL("DELETE FROM oplog WHERE seq <= ?", arrayOf<Any>(oplogBis))
            if (inboxPayload != null) db.execSQL("INSERT INTO inbox (payload) VALUES (?)", arrayOf<Any>(inboxPayload))
            for ((k, v) in kv) db.execSQL("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)", arrayOf<Any>(k, v))
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    companion object {
        const val DB_NAME = "fitness.db"
        const val DB_VERSION = 1
        private val TABELLE = Regex("^[a-z][a-z0-9_]{0,63}$")
        @Volatile private var instanz: SqliteSpeicher? = null

        fun holen(context: Context): SqliteSpeicher =
            instanz ?: synchronized(this) { instanz ?: SqliteSpeicher(context).also { instanz = it } }
    }
}

@Suppress("UNCHECKED_CAST")
private fun Any?.alsObjekt(): Map<String, Any?> = this as? Map<String, Any?> ?: throw RpcFehler("Objekt erwartet")
