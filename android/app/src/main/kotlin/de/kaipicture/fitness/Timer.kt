package de.kaipicture.fitness

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import de.kaipicture.fitness.kern.PausenParams

/** Zustand des laufenden Timers (übersteht Prozess-Tod; Quelle für Dienst, Alarm-Empfänger und `timer.status`). */
class TimerStatus(context: Context) {
    private val p: SharedPreferences = context.applicationContext.getSharedPreferences("timer", Context.MODE_PRIVATE)

    class Zustand(val endeMs: Long, val dauerS: Long, val uebung: String?, val naechster: String?, val ton: Boolean, val vibration: Boolean, val privat: Boolean)

    @Synchronized
    fun setze(z: Zustand) {
        p.edit().putBoolean("aktiv", true).putLong("ende", z.endeMs).putLong("dauer", z.dauerS)
            .putString("uebung", z.uebung).putString("naechster", z.naechster)
            .putBoolean("ton", z.ton).putBoolean("vib", z.vibration).putBoolean("privat", z.privat).commit()
    }

    @Synchronized
    fun lies(): Zustand? =
        if (!p.getBoolean("aktiv", false)) null
        else Zustand(p.getLong("ende", 0L), p.getLong("dauer", 0L), p.getString("uebung", null), p.getString("naechster", null), p.getBoolean("ton", true), p.getBoolean("vib", true), p.getBoolean("privat", false))

    /** Beendet atomar: true nur für den ersten Aufrufer (Dienst und Alarm konkurrieren, nur einer meldet das Ende). */
    @Synchronized
    fun beendeEinmal(): Zustand? {
        val z = lies() ?: return null
        p.edit().putBoolean("aktiv", false).commit()
        return z
    }

    @Synchronized
    fun loesche() { p.edit().putBoolean("aktiv", false).commit() }
}

object TimerBenachrichtigung {
    const val KANAL_PAUSE = "pause"
    const val KANAL_ENDE = "pause_ende"
    const val ID_PAUSE = 4101
    const val ID_ENDE = 4102

    fun kanaeleAnlegen(c: Context) {
        val nm = c.getSystemService(NotificationManager::class.java) ?: return
        nm.createNotificationChannel(NotificationChannel(KANAL_PAUSE, c.getString(R.string.kanal_pause_name), NotificationManager.IMPORTANCE_LOW).apply {
            description = c.getString(R.string.kanal_pause_beschreibung)
            setShowBadge(false)
        })
        nm.createNotificationChannel(NotificationChannel(KANAL_ENDE, c.getString(R.string.kanal_ende_name), NotificationManager.IMPORTANCE_HIGH).apply {
            description = c.getString(R.string.kanal_ende_beschreibung)
            // Ton/Vibration erledigt `Rueckmeldung.endsignalImHintergrund` nach den Einstellungen der Oberfläche (einzeln abschaltbar).
            enableVibration(false)
            setSound(null, null)
        })
    }

    private fun appIntent(c: Context, aktion: String?): PendingIntent {
        val i = Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        if (aktion != null) i.putExtra(MainActivity.EXTRA_TIMER_AKTION, aktion)
        return PendingIntent.getActivity(c, if (aktion == null) 0 else 1, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun dienstIntent(c: Context, aktion: String, code: Int): PendingIntent =
        PendingIntent.getService(c, code, Intent(c, TimerService::class.java).setAction(aktion), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /** Laufende Pause: Countdown (vom System getaktet), Aktionen ±15 s und „Weiter“. Bei `privat` ohne Übungsname (Sperrbildschirm). */
    fun pause(c: Context, z: TimerStatus.Zustand): Notification {
        val titel = c.getString(if (z.privat) R.string.timer_titel_privat else R.string.timer_titel)
        val text = if (z.privat) null else listOfNotNull(z.uebung, z.naechster).joinToString(" · ").ifEmpty { null }
        val oeffentlich = NotificationCompat.Builder(c, KANAL_PAUSE).setSmallIcon(R.drawable.ic_stat_timer).setContentTitle(c.getString(R.string.timer_titel_privat))
            .setUsesChronometer(true).setChronometerCountDown(true).setWhen(z.endeMs).build()
        return NotificationCompat.Builder(c, KANAL_PAUSE)
            .setSmallIcon(R.drawable.ic_stat_timer)
            .setContentTitle(titel)
            .setContentText(text)
            .setUsesChronometer(true).setChronometerCountDown(true).setWhen(z.endeMs).setShowWhen(true)
            .setOngoing(true).setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(if (z.privat) NotificationCompat.VISIBILITY_PRIVATE else NotificationCompat.VISIBILITY_PUBLIC)
            .setPublicVersion(oeffentlich)
            .setContentIntent(appIntent(c, null))
            .addAction(0, c.getString(R.string.timer_aktion_minus), dienstIntent(c, TimerService.ACTION_MINUS, 11))
            .addAction(0, c.getString(R.string.timer_aktion_plus), dienstIntent(c, TimerService.ACTION_PLUS, 12))
            .addAction(0, c.getString(R.string.timer_aktion_fertig), appIntent(c, "weiter"))
            .build()
    }

    fun platzhalter(c: Context): Notification =
        NotificationCompat.Builder(c, KANAL_PAUSE).setSmallIcon(R.drawable.ic_stat_timer).setContentTitle(c.getString(R.string.timer_titel_privat)).build()

    fun ende(c: Context, z: TimerStatus.Zustand): Notification =
        NotificationCompat.Builder(c, KANAL_ENDE)
            .setSmallIcon(R.drawable.ic_stat_timer)
            .setContentTitle(c.getString(R.string.timer_ende_titel))
            .setContentText(if (z.privat) null else z.naechster)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(if (z.privat) NotificationCompat.VISIBILITY_PRIVATE else NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setTimeoutAfter(60_000)
            .setContentIntent(appIntent(c, null))
            .build()

    /** Zeigt „Pause vorbei“ (nur wenn die App nicht vorne ist; sonst übernimmt die Oberfläche das Signal). Ohne Berechtigung: still verzichten. */
    fun zeigeEnde(c: Context, z: TimerStatus.Zustand) {
        if (AppZustand.sichtbar) return
        val nm = c.getSystemService(NotificationManager::class.java) ?: return
        if (!nm.areNotificationsEnabled()) return
        kanaeleAnlegen(c)
        nm.notify(ID_ENDE, ende(c, z))
    }
}

object TimerAlarm {
    private fun pi(c: Context): PendingIntent =
        PendingIntent.getBroadcast(c, 2, Intent(c, TimerReceiver::class.java).setAction(TimerReceiver.ACTION_ENDE), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /** Plant den Alarm zur Endzeit; true = exakt, false = Ausweich (ungefähr; Nutzer kann „Alarme & Erinnerungen“ erlauben). */
    fun plane(c: Context, endeMs: Long): Boolean {
        val am = c.getSystemService(AlarmManager::class.java) ?: return false
        val exaktErlaubt = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
        if (exaktErlaubt) {
            try {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endeMs, pi(c))
                return true
            } catch (_: SecurityException) { /* Recht kurz vorher entzogen → Ausweich */ }
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endeMs, pi(c))
        return false
    }

    fun abbrechen(c: Context) {
        c.getSystemService(AlarmManager::class.java)?.cancel(pi(c))
    }

    fun exaktErlaubt(c: Context): Boolean {
        val am = c.getSystemService(AlarmManager::class.java) ?: return false
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
    }
}

/** Gemeinsame Ende-Routine (Dienst-Timer und Alarm): genau einmal, atomar über `TimerStatus.beendeEinmal`. */
object TimerEnde {
    fun beende(c: Context): Boolean {
        val z = TimerStatus(c).beendeEinmal() ?: return false
        TimerAlarm.abbrechen(c)
        TimerBenachrichtigung.zeigeEnde(c, z)
        Rueckmeldung.get(c).endsignalImHintergrund(z.ton, z.vibration)
        Ereignisse.melde("timer.ende", """{"ts":${System.currentTimeMillis()}}""")
        c.stopService(Intent(c, TimerService::class.java))
        return true
    }
}

class TimerReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_ENDE) return
        val z = TimerStatus(context).lies() ?: return
        // Alarm kann (Ausweich-Modus) früher oder bei geändertem Timer feuern: nur beenden, wenn die Endzeit erreicht ist.
        if (System.currentTimeMillis() + 1500 >= z.endeMs) TimerEnde.beende(context)
    }

    companion object { const val ACTION_ENDE = "de.kaipicture.fitness.TIMER_ENDE" }
}

/**
 * Vordergrunddienst des Pausentimers (Typ specialUse): hält den Prozess während der Pause am Leben, zeigt Countdown und
 * Aktionen. Das Ende löst der Dienst per Handler aus; der Alarm (TimerAlarm) ist die Absicherung, falls der Dienst beendet wurde.
 */
class TimerService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private val endeLauf = Runnable { TimerEnde.beende(applicationContext) }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val status = TimerStatus(this)
        val aktion = intent?.action
        when (aktion) {
            ACTION_PLUS, ACTION_MINUS -> {
                val z = status.lies()
                if (z != null) {
                    val delta = if (aktion == ACTION_PLUS) 15_000L else -15_000L
                    val ende = maxOf(System.currentTimeMillis() + 1_000L, z.endeMs + delta)
                    val neu = TimerStatus.Zustand(ende, z.dauerS, z.uebung, z.naechster, z.ton, z.vibration, z.privat)
                    status.setze(neu)
                    TimerAlarm.plane(this, ende)
                    Ereignisse.melde("timer.geaendert", """{"endeMs":$ende,"ts":${System.currentTimeMillis()}}""")
                }
            }
        }
        val z = status.lies()
        TimerBenachrichtigung.kanaeleAnlegen(this)
        // Nach startForegroundService muss startForeground immer folgen – auch wenn der Timer inzwischen beendet ist.
        val n = if (z != null) TimerBenachrichtigung.pause(this, z) else TimerBenachrichtigung.platzhalter(this)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                ServiceCompat.startForeground(this, TimerBenachrichtigung.ID_PAUSE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(TimerBenachrichtigung.ID_PAUSE, n)
            }
        } catch (e: Exception) {
            // Start aus dem Hintergrund nicht erlaubt o. Ä.: ohne Dienst weiter, der Alarm trägt das Ende.
            stopSelf()
            return START_NOT_STICKY
        }
        if (z == null) {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }
        handler.removeCallbacks(endeLauf)
        handler.postDelayed(endeLauf, maxOf(0L, z.endeMs - System.currentTimeMillis()))
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacks(endeLauf)
        super.onDestroy()
    }

    companion object {
        const val ACTION_PLUS = "de.kaipicture.fitness.TIMER_PLUS"
        const val ACTION_MINUS = "de.kaipicture.fitness.TIMER_MINUS"

        /** Startet/ersetzt den Timer. Gibt zurück, ob der Alarm exakt geplant wurde. Aufruf aus dem Vordergrund (Brücke). */
        fun starte(c: Context, p: PausenParams, ton: Boolean, vibration: Boolean, privat: Boolean): Boolean {
            val ctx = c.applicationContext
            TimerStatus(ctx).setze(TimerStatus.Zustand(p.endeMs, p.dauerS, p.uebung, p.naechster, ton, vibration, privat))
            val exakt = TimerAlarm.plane(ctx, p.endeMs)
            try {
                ctx.startForegroundService(Intent(ctx, TimerService::class.java))
            } catch (_: Exception) { /* Alarm genügt */ }
            return exakt
        }

        fun stoppe(c: Context) {
            val ctx = c.applicationContext
            TimerStatus(ctx).loesche()
            TimerAlarm.abbrechen(ctx)
            ctx.stopService(Intent(ctx, TimerService::class.java))
            ctx.getSystemService(NotificationManager::class.java)?.cancel(TimerBenachrichtigung.ID_ENDE)
        }
    }
}

/** Status für die Brücke (`timer.status`). */
fun timerStatusJson(c: Context): String {
    val z = TimerStatus(c).lies() ?: return """{"aktiv":false}"""
    return """{"aktiv":true,"endeMs":${z.endeMs},"dauerS":${z.dauerS}}"""
}
