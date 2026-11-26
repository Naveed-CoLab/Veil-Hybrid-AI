package app.veil.core

// Replaces identifiers with consistent tokens, and puts them back afterwards.
//
//   "Amina Khan ... Mrs Khan ... Amina"  ->  "[PERSON_1] ... Mrs [PERSON_1] ... [PERSON_1]"
//
// The token map never leaves this phone. The clinic only ever sees tokens.
// A port of web/src/veil/pseudonymize.js.

private val LABEL = mapOf(
    "NAME" to "PERSON", "DATE" to "DATE", "AGE" to "AGE", "PHONE" to "PHONE",
    "EMAIL" to "EMAIL", "ID" to "ID", "ADDRESS" to "ADDRESS", "URL" to "URL",
)

val TOKEN_RE = Regex("\\[(PERSON|DATE|AGE|PHONE|EMAIL|ID|ADDRESS|URL)_(\\d+)]")

data class Pseudonymized(val text: String, val map: Map<String, String>)
data class Restored(val text: String, val unknownTokens: List<String>)

private fun normalize(s: String) = s.lowercase().replace(Regex("\\s+"), " ").trim()

/** [spans] must be merged and non-overlapping (see [combine]). */
fun pseudonymize(text: String, spans: List<Span>): Pseudonymized {
    val counters = mutableMapOf<String, Int>()
    val keyToToken = mutableMapOf<String, String>()
    val map = linkedMapOf<String, String>()

    // Group name parts with the longest full name they belong to, so
    // "Amina", "Khan" and "Amina Khan" share one token.
    val fullNames = spans
        .filter { it.type == "NAME" && it.text.trim().contains(Regex("\\s")) }
        .map { it.text.trim() }
        .sortedByDescending { it.length }

    fun personOf(name: String): String {
        val n = normalize(name)
        return fullNames.firstOrNull { normalize(it) == n || normalize(it).split(" ").contains(n) } ?: name
    }

    val out = StringBuilder()
    var cursor = 0
    for (span in spans) {
        val canonical = if (span.type == "NAME") personOf(span.text) else span.text
        val key = "${span.type}:${normalize(canonical)}"
        val token = keyToToken.getOrPut(key) {
            val label = LABEL[span.type] ?: "ID"
            val n = (counters[label] ?: 0) + 1
            counters[label] = n
            "[${label}_$n]".also { map[it] = canonical }
        }
        out.append(text, cursor, span.start).append(token)
        cursor = span.end
    }
    out.append(text, cursor, text.length)
    return Pseudonymized(out.toString(), map)
}

/** Puts the real values back, on this phone. Reports tokens that weren't in the map. */
fun reidentify(text: String, map: Map<String, String>): Restored {
    val unknown = linkedSetOf<String>()
    val restored = TOKEN_RE.replace(text) { m ->
        map[m.value] ?: m.value.also { unknown += it }
    }
    return Restored(restored, unknown.toList())
}
