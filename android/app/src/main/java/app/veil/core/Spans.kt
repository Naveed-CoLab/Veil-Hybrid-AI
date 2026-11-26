package app.veil.core

// Combines identifier spans from rules, the on-device model and the health
// worker's own review into one clean, non-overlapping list.
// A port of web/src/veil/spans.js.

/** A detail found by the model or added by hand, before it is located in the text. */
data class Item(val text: String, val type: String)

/** Every occurrence of [phrase] in [text], on word boundaries. */
fun findAll(text: String, phrase: String, ignoreCase: Boolean = false): List<IntRange> {
    val trimmed = phrase.trim()
    if (trimmed.length < 2) return emptyList()
    val pattern = "(?<![\\w])" + Regex.escape(trimmed) + "(?![\\w])"
    val re = if (ignoreCase) Regex(pattern, RegexOption.IGNORE_CASE) else Regex(pattern)
    return re.findAll(text).map { it.range }.toList()
}

/** Turns {text, type} items (from the model or the health worker) into spans. */
fun locate(text: String, items: List<Item>, source: String): List<Span> =
    items.flatMap { item ->
        findAll(text, item.text, ignoreCase = item.type == "NAME").map { r ->
            Span(r.first, r.last + 1, item.type, text.substring(r.first, r.last + 1), source)
        }
    }

/**
 * Once "Amina Khan" is known to be a name, "Amina" and "Mrs Khan" elsewhere in
 * the note are the same person. Finds those parts so nothing slips through.
 */
fun propagateNames(text: String, spans: List<Span>): List<Span> {
    val extra = mutableListOf<Span>()
    val fullNames = spans.filter { it.type == "NAME" }.map { it.text }.toSet()
    for (name in fullNames) {
        extra += locate(text, listOf(Item(name, "NAME")), "propagated")
        for (part in name.split(Regex("\\s+"))) {
            if (part.length >= 3 && part[0] in 'A'..'Z') {
                extra += locate(text, listOf(Item(part, "NAME")), "propagated")
            }
        }
    }
    return spans + extra
}

/** Sorts spans and resolves overlaps, preferring the longer span. */
fun merge(spans: List<Span>): List<Span> {
    val sorted = spans.sortedWith(compareBy<Span> { it.start }.thenByDescending { it.end - it.start })
    val out = mutableListOf<Span>()
    for (span in sorted) {
        val last = out.lastOrNull()
        if (last != null && span.start < last.end) {
            if (span.end - span.start > last.end - last.start) out[out.size - 1] = span
            continue
        }
        out += span
    }
    return out
}

fun spanKey(type: String, text: String) = "$type:${text.lowercase()}"
fun spanKey(span: Span) = spanKey(span.type, span.text)

/** Full pipeline: rules + model + health-worker additions, minus removals. */
fun combine(
    text: String,
    rules: List<Span> = emptyList(),
    model: List<Item> = emptyList(),
    added: List<Item> = emptyList(),
    removed: Set<String> = emptySet(),
): List<Span> {
    var spans = rules + locate(text, model, "on_device") + locate(text, added, "worker")
    spans = propagateNames(text, spans.filter { spanKey(it) !in removed })
    return merge(spans).filter { spanKey(it) !in removed }
}

fun countByType(spans: List<Span>): Map<String, Int> =
    spans.groupingBy { it.type }.eachCount()
