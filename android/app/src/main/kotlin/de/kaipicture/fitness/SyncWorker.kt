package de.kaipicture.fitness

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import de.kaipicture.fitness.kern.SyncErgebnis
import de.kaipicture.fitness.kern.SyncWorkerLogik
import java.util.concurrent.TimeUnit

/**
 * Hintergrund-Sync (stündlich bei Netz, sync.md §2): nur Transport, die Logik steckt in `SyncWorkerLogik` (JVM-getestet).
 * Ohne Anmeldung oder ohne gestartete App (keine device_id) tut der Worker nichts.
 */
class SyncWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val tokens = Dienste.tokens(applicationContext)
        val eingerichtet = if (tokens.modus == "direkt") tokens.direktEingerichtet() else (tokens.angemeldet() && tokens.slug != null)
        if (!eingerichtet) return Result.success()
        val logik = SyncWorkerLogik(
            speicher = Dienste.speicher(applicationContext),
            transport = Dienste.ha(applicationContext),
            geraeteName = android.os.Build.MODEL.take(40),
            appVersion = BuildConfig.VERSION_NAME,
        )
        val ergebnis = try { logik.lauf() } catch (e: Exception) {
            // Unerwartet (z. B. Keystore): nie mit Nutzdaten loggen, nur Typ; nächster Lauf versucht es wieder.
            return if (runAttemptCount < MAX_VERSUCHE) Result.retry() else Result.failure()
        }
        return when (ergebnis) {
            is SyncErgebnis.Erfolg -> {
                Ereignisse.melde("sync.hintergrund", """{"ok":true,"empfangen":${ergebnis.empfangen}}""")
                Result.success()
            }
            is SyncErgebnis.Wiederholen -> if (runAttemptCount < MAX_VERSUCHE) Result.retry() else Result.failure()
            is SyncErgebnis.Dauerfehler -> {
                Ereignisse.melde("sync.hintergrund", """{"ok":false,"art":"${ergebnis.art}"}""")
                Result.failure()
            }
            is SyncErgebnis.NichtBereit -> Result.success()
            is SyncErgebnis.Verwerfen -> {
                // Offene App verwirft sofort (TS-Sync), sonst beim nächsten Start; kein Wiederholen bis dahin
                Ereignisse.melde("sync.hintergrund", """{"ok":false,"art":"rueckspruch"}""")
                Result.success()
            }
        }
    }

    companion object {
        private const val MAX_VERSUCHE = 5
        private const val PERIODISCH = "sync-periodisch"
        private const val JETZT = "sync-jetzt"
        private val NETZ = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        /** Stündlich bei Netz; idempotent (bestehende Planung bleibt). */
        fun planePeriodisch(c: Context) {
            val req = PeriodicWorkRequest.Builder(SyncWorker::class.java, 1, TimeUnit.HOURS)
                .setConstraints(NETZ)
                .setBackoffCriteria(androidx.work.BackoffPolicy.EXPONENTIAL, 5, TimeUnit.MINUTES)
                .build()
            WorkManager.getInstance(c.applicationContext).enqueueUniquePeriodicWork(PERIODISCH, ExistingPeriodicWorkPolicy.KEEP, req)
        }

        fun stoppePeriodisch(c: Context) {
            WorkManager.getInstance(c.applicationContext).cancelUniqueWork(PERIODISCH)
        }

        /** Einmaliger Lauf „jetzt“ (sobald Netz da ist). */
        fun planeJetzt(c: Context) {
            val req = OneTimeWorkRequest.Builder(SyncWorker::class.java).setConstraints(NETZ).build()
            WorkManager.getInstance(c.applicationContext).enqueueUniqueWork(JETZT, ExistingWorkPolicy.KEEP, req)
        }
    }
}
