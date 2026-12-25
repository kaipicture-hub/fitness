package de.kaipicture.fitness

import android.content.Context
import android.net.Uri
import de.kaipicture.fitness.kern.HaUrl
import de.kaipicture.fitness.kern.Pkce
import java.io.IOException

/** Anmeldung bei Home Assistant: Start (Custom Tab, PKCE) und Abschluss über die Rückleitung `fitapp://auth-callback`. */
object HaLogin {
    // Auflage A1, noch nicht aktiv: verifizierter App-Link als redirect_uri (Manifest + docs/pages). Zum Umschalten müssen
    // `starte`/`abschliessen` und die Prüfung in MainActivity.behandleIntent diese Werte statt AppConfig.REDIRECT_* nutzen.
    const val APP_LINK_HOST = "kaipicture-hub.github.io"
    const val APP_LINK_URI = "https://$APP_LINK_HOST/fitness/auth-callback"

    /** Bereitet den Login vor und liefert die Adresse für den Custom Tab. */
    fun starte(c: Context, haEingabe: String): String {
        val ha = HaUrl.normalisiere(haEingabe)
        val verifier = Pkce.neuerVerifier()
        val state = Pkce.neuerState()
        Dienste.tokens(c).speichereLoginVersuch(ha, verifier, state)
        return Pkce.authorizeUrl(ha, BuildConfig.HA_CLIENT_ID, AppConfig.REDIRECT_URI, state, Pkce.challenge(verifier))
    }

    /** Wird mit der Rückleitung aufgerufen (Arbeits-Thread). Meldet das Ergebnis als Ereignis `ha.login`. */
    fun abschliessen(c: Context, rueckleitung: Uri) {
        val tokens = Dienste.tokens(c)
        val versuch = tokens.liesLoginVersuch()
        if (versuch == null) {
            Ereignisse.melde("ha.login", """{"ok":false,"fehler":"Kein Anmeldeversuch offen"}""")
            return
        }
        val r = Pkce.pruefeRueckleitung(rueckleitung.toString(), AppConfig.REDIRECT_SCHEMA, AppConfig.REDIRECT_HOST, versuch.state)
        // Fremde Rückleitung (falscher State, z. B. von einer anderen App gesendet) verbraucht den offenen Versuch nicht.
        if (r.stateOk) tokens.verwerfeLoginVersuch()
        if (r.code == null) {
            Ereignisse.melde("ha.login", """{"ok":false,"fehler":${de.kaipicture.fitness.kern.Json.quote(r.fehler ?: "Anmeldung fehlgeschlagen")}}""")
            return
        }
        try {
            val ha = Dienste.ha(c)
            ha.loginAbschliessen(versuch.haUrl, r.code, versuch.verifier)
            val slugs = try { ha.findeSlugs() } catch (_: Exception) { emptyList() }
            if (slugs.size == 1) tokens.slug = slugs[0]
            SyncWorker.planePeriodisch(c)
            Ereignisse.melde("ha.login", """{"ok":true,"slugs":${slugs.size},"slugGesetzt":${slugs.size == 1}}""")
        } catch (_: IOException) {
            Ereignisse.melde("ha.login", """{"ok":false,"fehler":"Home Assistant nicht erreichbar oder Anmeldung abgelehnt"}""")
        } catch (_: Exception) {
            Ereignisse.melde("ha.login", """{"ok":false,"fehler":"Anmeldung fehlgeschlagen"}""")
        }
    }
}
