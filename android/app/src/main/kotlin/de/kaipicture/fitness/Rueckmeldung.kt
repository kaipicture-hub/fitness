package de.kaipicture.fitness

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import de.kaipicture.fitness.kern.HaptikMuster
import java.util.Locale

/** Haptik, kurze Töne und Sprachausgabe (Deutsch) – nur Hardware-Anbindung, keine Logik. */
class Rueckmeldung private constructor(context: Context) {
    private val ctx = context.applicationContext
    private val main = Handler(Looper.getMainLooper())
    private val audio = ctx.getSystemService(AudioManager::class.java)
    private var tts: TextToSpeech? = null
    private var ttsBereit = false
    private var ttsDeutsch = false
    private var fokus: AudioFocusRequest? = null
    private val wartendeTexte = ArrayDeque<String>()

    private val vibrator: Vibrator? = ermittleVibrator()

    @Suppress("DEPRECATION")
    private fun ermittleVibrator(): Vibrator? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) ctx.getSystemService(VibratorManager::class.java)?.defaultVibrator
        else ctx.getSystemService(Vibrator::class.java)

    fun haptik(art: String): Boolean {
        val muster = HaptikMuster.fuer(art) ?: return false
        return vibriere(muster)
    }

    private fun vibriere(muster: LongArray): Boolean {
        val v = vibrator ?: return false
        if (!v.hasVibrator()) return false
        v.vibrate(VibrationEffect.createWaveform(muster, -1))
        return true
    }

    fun ton() {
        try {
            val tg = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 70)
            tg.startTone(ToneGenerator.TONE_PROP_BEEP2, 350)
            main.postDelayed({ tg.release() }, 600)
        } catch (_: RuntimeException) { /* kein Audio verfügbar */ }
    }

    /** Endsignal der Pause (Oberfläche vorne): Ton und/oder Vibration einzeln. */
    fun signal(ton: Boolean, vibration: Boolean) {
        if (vibration) haptik("pause_ende")
        if (ton) ton()
    }

    /** Wie `signal`, aber vom Timer-Ende im Hintergrund (nur wenn die App nicht vorne ist; sonst übernimmt die Oberfläche). */
    fun endsignalImHintergrund(ton: Boolean, vibration: Boolean) {
        if (AppZustand.sichtbar) return
        signal(ton, vibration)
    }

    /** Spricht `text` (de-DE) mit kurzem Ducken fremder Audio-Ausgabe. Liefert false, wenn keine deutsche Stimme vorhanden ist. */
    @Synchronized
    fun sprich(text: String): Boolean {
        if (tts == null) {
            tts = TextToSpeech(ctx) { status ->
                synchronized(this) {
                    ttsBereit = status == TextToSpeech.SUCCESS
                    if (ttsBereit) {
                        val r = tts?.setLanguage(Locale.GERMANY) ?: TextToSpeech.LANG_NOT_SUPPORTED
                        ttsDeutsch = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED
                        tts?.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                            override fun onStart(utteranceId: String?) {}
                            override fun onDone(utteranceId: String?) { gibFokusFrei() }
                            @Deprecated("Deprecated in Java") override fun onError(utteranceId: String?) { gibFokusFrei() }
                        })
                        while (wartendeTexte.isNotEmpty()) spricheJetzt(wartendeTexte.removeFirst())
                    }
                }
            }
            wartendeTexte.addLast(text)
            return true
        }
        if (!ttsBereit) {
            if (wartendeTexte.size < 3) wartendeTexte.addLast(text)
            return true
        }
        if (!ttsDeutsch) return false
        spricheJetzt(text)
        return true
    }

    private fun spricheJetzt(text: String) {
        if (!ttsDeutsch) return
        val a = audio
        if (a != null && fokus == null) {
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .build()
            if (a.requestAudioFocus(req) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) fokus = req
        }
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "fit-${System.nanoTime()}")
    }

    @Synchronized
    private fun gibFokusFrei() {
        fokus?.let { audio?.abandonAudioFocusRequest(it) }
        fokus = null
    }

    @Synchronized
    fun beenden() {
        tts?.stop(); tts?.shutdown(); tts = null; ttsBereit = false; ttsDeutsch = false
        gibFokusFrei()
    }

    companion object {
        @Volatile private var instanz: Rueckmeldung? = null
        fun get(c: Context): Rueckmeldung = instanz ?: synchronized(this) { instanz ?: Rueckmeldung(c).also { instanz = it } }
    }
}
