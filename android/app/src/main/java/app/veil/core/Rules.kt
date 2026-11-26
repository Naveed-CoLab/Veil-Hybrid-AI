package app.veil.core

// Veil rule-based detectors. Pure Kotlin, no network, no model.
// A line-by-line port of web/src/veil/rules.js, so the phone and the web app
// hide exactly the same structured identifiers.
//
// Rules are precise for structured identifiers (dates, phone numbers, emails,
// record numbers) and for names that follow a title or a label. Free-text names
// and places are hard for rules, which is why Veil adds Gemini Nano 4 on the phone.

val TYPES = listOf("NAME", "DATE", "AGE", "PHONE", "EMAIL", "ID", "ADDRESS", "URL")

data class Span(
    val start: Int,
    val end: Int,
    val type: String,
    val text: String,
    val source: String,
)

private const val MONTH =
    "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"

// Apostrophes only inside names (O'Brien, D'Souza), never a possessive "'s".
private const val CAP_WORD = "[A-Z][a-z]+(?:['’][A-Z][a-z]+)?(?:-[A-Z][a-z]+)?"
private const val NAME = "$CAP_WORD(?:\\s+$CAP_WORD){0,3}"

private class Rule(val type: String, pattern: String, ignoreCase: Boolean = false, val group: Int = 0) {
    val re = if (ignoreCase) Regex(pattern, RegexOption.IGNORE_CASE) else Regex(pattern)
}

private val RULES = listOf(
    Rule("EMAIL", "[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+"),
    Rule("URL", "\\bhttps?://[^\\s)]+|\\bwww\\.[^\\s)]+"),

    // Labelled record numbers: "MRN: 00482913", "Insurance ID AB-99812", "CNIC 42101-1234567-1".
    Rule(
        "ID",
        "\\b(?:MRN|MR#|Hospital\\s+No\\.?|Patient\\s+ID|Record\\s+No\\.?|Reg(?:istration)?\\s+No\\.?|CNIC|NIC|SSN|NHS\\s+(?:No\\.?|Number)|Insurance(?:\\s+(?:No\\.?|ID|Number))?|Policy\\s+(?:No\\.?|Number)|Passport(?:\\s+No\\.?)?)\\s*[:#]?\\s*([A-Z0-9][A-Z0-9-]{3,})",
        ignoreCase = true,
        group = 1,
    ),
    // Unlabelled national ID / SSN shapes.
    Rule("ID", "\\b\\d{5}-\\d{7}-\\d\\b|\\b\\d{3}-\\d{2}-\\d{4}\\b"),

    // Dates. A year on its own is kept (allowed under Safe Harbor).
    Rule("DATE", "\\b\\d{4}-\\d{2}-\\d{2}\\b"),
    Rule("DATE", "\\b\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}\\b"),
    Rule("DATE", "\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?$MONTH\\.?(?:,?\\s+\\d{4})?\\b"),
    Rule("DATE", "\\b$MONTH\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b"),

    // Ages over 89 must be removed; younger ages are kept because they matter clinically.
    Rule("AGE", "\\b(?:9\\d|1[01]\\d)(?=[\\s-]*(?:years?|yrs?|y/o|yo)\\b)", ignoreCase = true),
    Rule("AGE", "\\b(?:aged?|age:)\\s*(9\\d|1[01]\\d)\\b", ignoreCase = true, group = 1),

    // Phone numbers: international or local, with spaces, dashes or brackets.
    Rule("PHONE", "\\+\\d{1,3}(?:[\\s-]?\\d){7,13}\\b"),
    Rule("PHONE", "\\(\\d{2,5}\\)\\s?\\d{3,4}[\\s-]?\\d{3,4}\\b"),
    Rule("PHONE", "\\b0\\d{2,4}[\\s-]?\\d{6,8}\\b"),
    Rule("PHONE", "\\b\\d{3}[\\s-]\\d{3}[\\s-]\\d{4}\\b"),

    // Street addresses and house numbers.
    Rule(
        "ADDRESS",
        "\\b(?:House|Flat|Apt\\.?|Apartment|Plot)\\s*(?:No\\.?|#)?\\s*\\d+[A-Z]?(?:,\\s*(?:Street|St\\.?|Road|Rd\\.?|Block|Sector|Lane)\\s*\\d+[A-Z]?)?",
        ignoreCase = true,
    ),
    Rule(
        "ADDRESS",
        "\\b\\d{1,5}\\s+(?:$CAP_WORD\\s+){1,3}(?:Street|St\\.?|Road|Rd\\.?|Avenue|Ave\\.?|Lane|Ln\\.?|Boulevard|Blvd\\.?|Drive|Way|Close|Court|Crescent)\\b",
    ),

    // Names after a title: "Mrs. Amina Khan", "Dr Farid Siddiqui". The title is kept.
    Rule("NAME", "\\b(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Sister|Nurse)\\.?\\s+($NAME)", group = 1),

    // Names after a label: "Patient: Amina Khan", "Mother - Rubina", "NOK: Tariq Khan".
    Rule(
        "NAME",
        "\\b(?:Patient|Pt|Name|Mother|Father|Husband|Wife|Son|Daughter|Brother|Sister|Guardian|Carer|Caregiver|Next of kin|NOK|Emergency contact|Referred by|Seen by|GP)\\s*(?:name)?\\s*[:\\-–]\\s*($NAME)",
        group = 1,
    ),
)

// Words that look like names after a label but aren't.
private val NOT_NAMES = setOf(
    "Patient", "The", "Male", "Female", "Unknown", "None", "Not", "No", "Yes", "Self", "Pain", "History",
)

fun detectWithRules(text: String): List<Span> {
    val spans = mutableListOf<Span>()
    for (rule in RULES) {
        for (m in rule.re.findAll(text)) {
            var value = m.value
            var start = m.range.first
            if (rule.group > 0) {
                value = m.groups[rule.group]?.value ?: continue
                if (value.isEmpty()) continue
                start = m.range.first + m.value.lastIndexOf(value) // the captured value ends every pattern
            }
            if (rule.type == "NAME" && value.split(Regex("\\s+")).first() in NOT_NAMES) continue
            if (rule.type == "PHONE" && value.count { it.isDigit() } < 7) continue
            spans += Span(start, start + value.length, rule.type, value, "rules")
        }
    }
    return spans
}
