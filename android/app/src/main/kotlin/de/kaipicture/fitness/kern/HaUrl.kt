package de.kaipicture.fitness.kern

import java.net.URI

/** Prüfung und Aufbau der Adressen zu Home Assistant (sync.md §1). Nur HTTPS; Klartext gibt es nicht. */
object HaUrl {
    private val SLUG = Regex("^[a-z0-9_]{1,64}$")
    private val INGRESS_PFAD = Regex("^/api/hassio_ingress/[A-Za-z0-9_-]{8,200}$")

    /** Liefert `https://host[:port][/pfad]` ohne abschließenden Schrägstrich oder wirft `RpcFehler`. */
    fun normalisiere(eingabe: String): String {
        var t = eingabe.trim()
        if (t.isEmpty() || t.length > 300) throw RpcFehler("Adresse ungültig")
        if (!t.contains("://")) t = "https://$t"
        val u = try { URI(t) } catch (_: Exception) { throw RpcFehler("Adresse ungültig") }
        if (u.scheme != "https") throw RpcFehler("Nur HTTPS ist erlaubt")
        val host = u.host
        if (host.isNullOrEmpty() || u.userInfo != null || u.rawQuery != null || u.rawFragment != null) throw RpcFehler("Adresse ungültig")
        if (u.port != -1 && (u.port < 1 || u.port > 65535)) throw RpcFehler("Adresse ungültig")
        val pfad = (u.rawPath ?: "").trimEnd('/')
        if (pfad.contains("//") || pfad.contains("..")) throw RpcFehler("Adresse ungültig")
        // java.net.URI liefert IPv6-Hosts bereits in Klammern ("[fd00::1]").
        return "https://" + (if (host.contains(':') && !host.startsWith("[")) "[$host]" else host) + (if (u.port != -1) ":${u.port}" else "") + pfad
    }

    fun wsUrl(haBasis: String): String = "wss://" + haBasis.removePrefix("https://") + "/api/websocket"

    fun slugGueltig(s: String): Boolean = SLUG.matches(s)

    /** Add-on-Slugs des Projekts enden auf `_fitness` (z. B. `<repo-hash>_fitness`). */
    fun istFitnessSlug(s: String): Boolean = slugGueltig(s) && s.endsWith("_fitness")

    /** `ingress_url` aus `supervisor/ingress/info` (z. B. `/api/hassio_ingress/<token>/`) → absolute Basis ohne Schrägstrich am Ende. */
    fun ingressBasis(haBasis: String, ingressUrl: String): String {
        val pfad = ingressUrl.trimEnd('/')
        if (!INGRESS_PFAD.matches(pfad)) throw RpcFehler("unerwartete Ingress-Adresse")
        return haBasis.trimEnd('/') + pfad
    }

    /**
     * API-Pfad der Add-on-API prüfen (nur `/api/v1/...`, keine Umleitung auf andere Hosts oder Pfade).
     * Prozentkodierte Punkte/Schrägstriche sind verboten: OkHttp löst `%2e%2e` als `..` auf (Ausbruch aus `/api/v1/`).
     */
    fun apiPfadGueltig(pfad: String): Boolean {
        if (pfad.length > 512 || !pfad.startsWith("/api/v1/")) return false
        if (pfad.contains("..") || pfad.contains("//") || pfad.contains('\\') || pfad.any { it <= ' ' || it == '#' }) return false
        val weg = pfad.substringBefore('?').lowercase()
        return !(weg.contains("%2e") || weg.contains("%2f") || weg.contains("%5c") || weg.contains("%25"))
    }

    /** Hosts, die `extern.oeffne` im Custom Tab öffnen darf: HA-Host des Nutzers und die Release-Seite. */
    fun hostVon(url: String): String? = try { URI(url).host } catch (_: Exception) { null }
}
