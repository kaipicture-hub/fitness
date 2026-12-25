package de.kaipicture.fitness.kern

/** Fehler beim Lesen von JSON (Text enthält nie Nutzdaten, nur Position/Art). */
class JsonFehler(meldung: String) : Exception(meldung)

/** Bereits gültiges JSON, das unverändert eingebettet wird (spart Parsen/Neuschreiben großer Daten). */
class RohJson(val text: String)

/**
 * Minimaler JSON-Leser/-Schreiber ohne Fremdbibliothek (läuft auf der JVM und in Android; keine org.json-Stubs im Unit-Test).
 * Werte: null, Boolean, Long, Double, String, List<Any?>, Map<String, Any?> (Reihenfolge erhalten).
 * Strikt: kein Text nach dem Wert, keine Steuerzeichen in Strings, Tiefenbegrenzung (gegen Stapelüberlauf durch Fremddaten).
 */
object Json {
    const val STANDARD_TIEFE = 32

    fun parse(text: String, maxTiefe: Int = STANDARD_TIEFE): Any? {
        val p = Leser(text, maxTiefe)
        p.leerraum()
        val w = p.wert(0)
        p.leerraum()
        if (p.i != text.length) throw JsonFehler("Text nach dem Wert bei ${p.i}")
        return w
    }

    @Suppress("UNCHECKED_CAST")
    fun parseObjekt(text: String, maxTiefe: Int = STANDARD_TIEFE): Map<String, Any?> =
        parse(text, maxTiefe) as? Map<String, Any?> ?: throw JsonFehler("Objekt erwartet")

    fun write(wert: Any?): String = StringBuilder().also { schreibe(it, wert) }.toString()

    fun quote(s: String): String = StringBuilder(s.length + 2).also { quote(it, s) }.toString()

    private fun schreibe(sb: StringBuilder, w: Any?) {
        when (w) {
            null -> sb.append("null")
            is RohJson -> sb.append(w.text)
            is Boolean -> sb.append(if (w) "true" else "false")
            is Int -> sb.append(w)
            is Long -> sb.append(w)
            is Double -> {
                if (w.isNaN() || w.isInfinite()) throw JsonFehler("Zahl nicht darstellbar")
                sb.append(w)
            }
            is Float -> schreibe(sb, w.toDouble())
            is String -> quote(sb, w)
            is Map<*, *> -> {
                sb.append('{')
                var erst = true
                for ((k, v) in w) {
                    if (k !is String) throw JsonFehler("Schlüssel kein Text")
                    if (!erst) sb.append(',')
                    erst = false
                    quote(sb, k)
                    sb.append(':')
                    schreibe(sb, v)
                }
                sb.append('}')
            }
            is List<*> -> {
                sb.append('[')
                var erst = true
                for (v in w) {
                    if (!erst) sb.append(',')
                    erst = false
                    schreibe(sb, v)
                }
                sb.append(']')
            }
            else -> throw JsonFehler("Typ nicht darstellbar")
        }
    }

    private fun quote(sb: StringBuilder, s: String) {
        sb.append('"')
        for (c in s) {
            when {
                c == '"' -> sb.append("\\\"")
                c == '\\' -> sb.append("\\\\")
                c == '\n' -> sb.append("\\n")
                c == '\r' -> sb.append("\\r")
                c == '\t' -> sb.append("\\t")
                c < ' ' || c == '\u2028' || c == '\u2029' -> sb.append("\\u").append(String.format("%04x", c.code))
                else -> sb.append(c)
            }
        }
        sb.append('"')
    }

    private class Leser(val s: String, val maxTiefe: Int) {
        var i = 0

        fun leerraum() {
            while (i < s.length && (s[i] == ' ' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t')) i++
        }

        fun wert(tiefe: Int): Any? {
            if (tiefe > maxTiefe) throw JsonFehler("zu tief verschachtelt")
            if (i >= s.length) throw JsonFehler("unerwartetes Ende")
            return when (val c = s[i]) {
                '{' -> objekt(tiefe)
                '[' -> liste(tiefe)
                '"' -> text()
                't' -> literal("true", true)
                'f' -> literal("false", false)
                'n' -> literal("null", null)
                else -> if (c == '-' || c in '0'..'9') zahl() else throw JsonFehler("unerwartetes Zeichen bei $i")
            }
        }

        private fun literal(wort: String, wert: Any?): Any? {
            if (!s.startsWith(wort, i)) throw JsonFehler("ungültiges Literal bei $i")
            i += wort.length
            return wert
        }

        private fun objekt(tiefe: Int): Map<String, Any?> {
            val m = LinkedHashMap<String, Any?>()
            i++ // {
            leerraum()
            if (i < s.length && s[i] == '}') { i++; return m }
            while (true) {
                leerraum()
                if (i >= s.length || s[i] != '"') throw JsonFehler("Schlüssel erwartet bei $i")
                val k = text()
                leerraum()
                if (i >= s.length || s[i] != ':') throw JsonFehler("':' erwartet bei $i")
                i++
                leerraum()
                m[k] = wert(tiefe + 1)
                leerraum()
                if (i >= s.length) throw JsonFehler("unerwartetes Ende")
                when (s[i++]) {
                    ',' -> continue
                    '}' -> return m
                    else -> throw JsonFehler("',' oder '}' erwartet bei ${i - 1}")
                }
            }
        }

        private fun liste(tiefe: Int): List<Any?> {
            val l = ArrayList<Any?>()
            i++ // [
            leerraum()
            if (i < s.length && s[i] == ']') { i++; return l }
            while (true) {
                leerraum()
                l.add(wert(tiefe + 1))
                leerraum()
                if (i >= s.length) throw JsonFehler("unerwartetes Ende")
                when (s[i++]) {
                    ',' -> continue
                    ']' -> return l
                    else -> throw JsonFehler("',' oder ']' erwartet bei ${i - 1}")
                }
            }
        }

        private fun text(): String {
            i++ // "
            val sb = StringBuilder()
            while (true) {
                if (i >= s.length) throw JsonFehler("Text nicht beendet")
                val c = s[i++]
                when {
                    c == '"' -> return sb.toString()
                    c == '\\' -> {
                        if (i >= s.length) throw JsonFehler("Escape unvollständig")
                        when (val e = s[i++]) {
                            '"' -> sb.append('"')
                            '\\' -> sb.append('\\')
                            '/' -> sb.append('/')
                            'b' -> sb.append('\b')
                            'f' -> sb.append('\u000c')
                            'n' -> sb.append('\n')
                            'r' -> sb.append('\r')
                            't' -> sb.append('\t')
                            'u' -> {
                                if (i + 4 > s.length) throw JsonFehler("\\u unvollständig")
                                val code = s.substring(i, i + 4).toIntOrNull(16) ?: throw JsonFehler("\\u ungültig")
                                sb.append(code.toChar())
                                i += 4
                            }
                            else -> throw JsonFehler("Escape \\$e ungültig")
                        }
                    }
                    c < ' ' -> throw JsonFehler("Steuerzeichen im Text")
                    else -> sb.append(c)
                }
            }
        }

        private fun zahl(): Any {
            val start = i
            if (s[i] == '-') i++
            if (i >= s.length) throw JsonFehler("Zahl unvollständig")
            if (s[i] == '0') i++
            else if (s[i] in '1'..'9') while (i < s.length && s[i] in '0'..'9') i++
            else throw JsonFehler("Zahl ungültig bei $i")
            var gleitkomma = false
            if (i < s.length && s[i] == '.') {
                gleitkomma = true
                i++
                val a = i
                while (i < s.length && s[i] in '0'..'9') i++
                if (i == a) throw JsonFehler("Nachkommastellen fehlen")
            }
            if (i < s.length && (s[i] == 'e' || s[i] == 'E')) {
                gleitkomma = true
                i++
                if (i < s.length && (s[i] == '+' || s[i] == '-')) i++
                val a = i
                while (i < s.length && s[i] in '0'..'9') i++
                if (i == a) throw JsonFehler("Exponent fehlt")
            }
            val t = s.substring(start, i)
            if (!gleitkomma) t.toLongOrNull()?.let { return it }
            val d = t.toDouble()
            if (d.isNaN() || d.isInfinite()) throw JsonFehler("Zahl zu groß")
            return d
        }
    }
}
