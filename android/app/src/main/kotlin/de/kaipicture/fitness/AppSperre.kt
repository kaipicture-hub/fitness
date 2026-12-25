package de.kaipicture.fitness

import android.content.Context
import android.os.Build
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity

/**
 * Optionale App-Sperre (Biometrie oder Bildschirmsperre) beim Öffnen. Die Einstellung liegt nur in der Hülle (Preferences),
 * nicht in den synchronisierten Daten. Freigabe gilt `SCHONFRIST_MS` nach dem Verlassen der App.
 */
class AppSperre(private val context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("sperre", Context.MODE_PRIVATE)

    var aktiv: Boolean
        get() = prefs.getBoolean("aktiv", false)
        set(v) { prefs.edit().putBoolean("aktiv", v).apply() }

    /** API 28/29 unterstützt BIOMETRIC_WEAK + DEVICE_CREDENTIAL nicht gemeinsam: dort nur Biometrie (mit „Abbrechen“). */
    private val erlaubt: Int
        get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) BIOMETRIC_WEAK or DEVICE_CREDENTIAL else BIOMETRIC_WEAK

    fun moeglich(): Boolean = BiometricManager.from(context).canAuthenticate(erlaubt) == BiometricManager.BIOMETRIC_SUCCESS

    fun pruefe(activity: FragmentActivity, beiErfolg: () -> Unit, beiAbbruch: () -> Unit) {
        val callback = object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) { beiErfolg() }
            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) { beiAbbruch() }
        }
        val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), callback)
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(context.getString(R.string.sperre_titel))
            .setSubtitle(context.getString(R.string.sperre_untertitel))
            .setAllowedAuthenticators(erlaubt)
            .apply { if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) setNegativeButtonText(context.getString(R.string.sperre_abbrechen)) }
            .build()
        prompt.authenticate(info)
    }

    companion object {
        const val SCHONFRIST_MS = 30_000L
    }
}
