package app.veil.data

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

/** A note as it was sent, plus the placeholder map that only this phone has. */
@Serializable
data class SentNote(
    val id: Long,
    val clinicCode: String,
    val anonymized: String,
    val map: Map<String, String>,
    val counts: Map<String, Int>,
    val queued: Boolean,
)

/**
 * Private storage on this phone. The real names (the placeholder map) are kept
 * here so the health worker can look back at a visit. They are never uploaded.
 */
class LocalStore(context: Context) {
    private val prefs = context.getSharedPreferences("veil", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true }
    private val listSerializer = ListSerializer(SentNote.serializer())

    var clinicCode: String?
        get() = prefs.getString("clinicCode", null)
        set(value) = prefs.edit().putString("clinicCode", value).apply()

    var clinicName: String?
        get() = prefs.getString("clinicName", null)
        set(value) = prefs.edit().putString("clinicName", value).apply()

    fun notes(): List<SentNote> =
        prefs.getString("notes", null)?.let { runCatching { json.decodeFromString(listSerializer, it) }.getOrNull() } ?: emptyList()

    fun addNote(note: SentNote) {
        val all = (listOf(note) + notes()).take(50)
        prefs.edit().putString("notes", json.encodeToString(listSerializer, all)).apply()
    }

    fun leaveClinic() {
        prefs.edit().remove("clinicCode").remove("clinicName").apply()
    }
}
