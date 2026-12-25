package de.kaipicture.fitness

import de.kaipicture.fitness.kern.Rpc

/**
 * Ereignisse von der Hülle an die Oberfläche (Login fertig, Timer-Aktion, Sync-Status …). Prozessweit, damit Dienste und
 * Empfänger ohne Activity-Referenz melden können. Solange keine Oberfläche verbunden ist, werden die letzten Ereignisse gehalten.
 */
object Ereignisse {
    private const val MAX_WARTEND = 20
    private val wartend = ArrayDeque<String>()
    @Volatile private var senke: ((String) -> Unit)? = null

    @Synchronized
    fun melde(name: String, dataJson: String = "null") {
        val nachricht = Rpc.ereignis(name, dataJson)
        val s = senke
        if (s != null) {
            s(nachricht)
        } else {
            if (wartend.size >= MAX_WARTEND) wartend.removeFirst()
            wartend.addLast(nachricht)
        }
    }

    /** Die Brücke verbindet sich (null = getrennt); wartende Ereignisse werden zugestellt. */
    @Synchronized
    fun verbinde(neu: ((String) -> Unit)?) {
        senke = neu
        if (neu != null) while (wartend.isNotEmpty()) neu(wartend.removeFirst())
    }
}

/** Ob die Oberfläche sichtbar ist (Timer-Ende: kein doppeltes Signal, wenn die App vorne ist). */
object AppZustand {
    @Volatile var sichtbar: Boolean = false
}
