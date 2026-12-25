package de.kaipicture.fitness.kern

/** Parameter eines Pausentimers (entspricht `PausenInfo` in web/platform/src/pausentimer.ts). */
class PausenParams(val dauerS: Long, val endeMs: Long, val uebung: String?, val naechster: String?) {
    companion object {
        const val MAX_DAUER_S = 3600L

        /** Prüft die Werte gegen die Uhr: Ende muss in der Zukunft (max. `MAX_DAUER_S` + Toleranz) liegen. */
        fun aus(p: Params, jetztMs: Long): PausenParams {
            val dauer = p.zahl("dauerS", 1, MAX_DAUER_S)
            val ende = p.zahl("endeMs", jetztMs - 2_000, jetztMs + (MAX_DAUER_S + 60) * 1000)
            return PausenParams(dauer, ende, p.textOpt("uebung", 120), p.textOpt("naechster", 160))
        }
    }

    fun restMs(jetztMs: Long): Long = maxOf(0L, endeMs - jetztMs)
}

/** Haptik-Muster (ms) je Art; Aus/An abwechselnd, beginnend mit Pause 0 (entspricht pausentimer.ts `MUSTER`). */
object HaptikMuster {
    fun fuer(art: String): LongArray? = when (art) {
        "satz" -> longArrayOf(0, 20)
        "pr" -> longArrayOf(0, 30, 60, 30)
        "pause_ende" -> longArrayOf(0, 200, 100, 200)
        else -> null
    }
}

/** Versionsvergleich für den Update-Hinweis („Add-on neuer als App“); nur Zahlen, Zusätze wie `-rc1` zählen als älter. */
object Versionen {
    private class V(val teile: List<Int>, val vorab: Boolean)

    private fun lies(s: String): V? {
        val m = Regex("^v?(\\d+)\\.(\\d+)\\.(\\d+)(?:-([0-9A-Za-z.-]+))?(?:\\+.*)?$").matchEntire(s.trim()) ?: return null
        val a = m.groupValues[1].toIntOrNull() ?: return null
        val b = m.groupValues[2].toIntOrNull() ?: return null
        val c = m.groupValues[3].toIntOrNull() ?: return null
        return V(listOf(a, b, c), m.groupValues[4].isNotEmpty())
    }

    /** true, wenn `neu` echt neuer ist als `alt`; unlesbare Versionen → false (kein falscher Alarm). */
    fun istNeuer(neu: String, alt: String): Boolean {
        val n = lies(neu) ?: return false
        val a = lies(alt) ?: return false
        for (i in 0..2) if (n.teile[i] != a.teile[i]) return n.teile[i] > a.teile[i]
        return a.vorab && !n.vorab
    }
}
