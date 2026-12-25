package de.kaipicture.fitness

import android.content.Context

/** Prozessweit geteilte Dienste (Activity, Brücke, Worker, Timer verwenden dieselben Instanzen). */
object Dienste {
    @Volatile private var tokensInst: TokenSpeicher? = null
    @Volatile private var haInst: HaClient? = null

    fun speicher(c: Context): SqliteSpeicher = SqliteSpeicher.holen(c)

    fun tokens(c: Context): TokenSpeicher =
        tokensInst ?: synchronized(this) { tokensInst ?: TokenSpeicher(c.applicationContext).also { tokensInst = it } }

    fun ha(c: Context): HaClient =
        haInst ?: synchronized(this) { haInst ?: HaClient(tokens(c)).also { haInst = it } }
}
