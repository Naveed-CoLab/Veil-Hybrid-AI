package app.veil.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// The same cases as web/test/veil.test.mjs, so both apps behave the same.
class CoreTest {
    private val note =
        "Patient: Amina Khan\nMRN: 00482913\nSeen 12/03/2026. Amina has asthma. Mrs Khan's daughter Sana called from 0300-1234567. Review with Dr Farooq on 4 April 2026."

    @Test
    fun rulesFindLabelledNamesTitledNamesIdsDatesAndPhones() {
        val found = detectWithRules(note).map { "${it.type}:${it.text}" }
        for (want in listOf("NAME:Amina Khan", "ID:00482913", "DATE:12/03/2026", "PHONE:0300-1234567", "NAME:Farooq", "DATE:4 April 2026")) {
            assertTrue("missing $want in $found", want in found)
        }
    }

    @Test
    fun namePartsShareOneTokenAndTheMapRoundTrips() {
        val spans = combine(note, rules = detectWithRules(note), model = listOf(Item("Sana", "NAME")))
        val (text, map) = pseudonymize(note, spans)
        assertFalse(text, Regex("Amina|Khan|Sana|Farooq|00482913|1234567").containsMatchIn(text))
        assertEquals(text, 3, Regex("\\[PERSON_1]").findAll(text).count())
        assertEquals("Amina Khan", map["[PERSON_1]"])
        val back = reidentify("Dear Dr [PERSON_3],\nI am referring [PERSON_1] ([ID_1]), seen on [DATE_1].", map)
        assertTrue(back.text, back.text.contains("referring Amina Khan (00482913), seen on 12/03/2026"))
        assertEquals(emptyList<String>(), back.unknownTokens)
    }

    @Test
    fun tokensThatWereNotSentAreReportedNotGuessed() {
        val (_, map) = pseudonymize("Amina Khan", listOf(Span(0, 10, "NAME", "Amina Khan", "rules")))
        val back = reidentify("Hello [PERSON_1] and [PERSON_9]", map)
        assertEquals("Hello Amina Khan and [PERSON_9]", back.text)
        assertEquals(listOf("[PERSON_9]"), back.unknownTokens)
    }

    @Test
    fun aFalseAlarmCanBeRemovedEverywhere() {
        val text = "Dr Parkinson reviewed tremor. Dr Parkinson will call."
        val removed = setOf(spanKey("NAME", "Parkinson"))
        assertEquals(0, combine(text, rules = detectWithRules(text), removed = removed).size)
    }

    @Test
    fun clinicalNumbersAreNotRemoved() {
        val spans = detectWithRules("BP 142/94, HbA1c 8.9%, Metformin 500 mg, Sats 88%, temp 39.2 C, PHQ-9 16, a 54-year-old")
        assertEquals(emptyList<Span>(), spans)
    }
}
