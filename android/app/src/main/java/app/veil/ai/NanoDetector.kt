package app.veil.ai

import app.veil.core.Item
import app.veil.core.TYPES
import com.google.firebase.Firebase
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.OnDeviceModelOption
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.ai
import com.google.firebase.ai.annotations.Generable
import com.google.firebase.ai.annotations.Guide
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable

// Veil hybrid AI on Android, built on Firebase AI Logic.
//
//  Step                        Data                    Mode            Model
//  --------------------------  ----------------------  --------------  -----------------------------
//  Find identifying details    raw note (identifiable) ONLY_ON_DEVICE  Gemini Nano 4 (PREVIEW option)
//
// The raw note is only ever given to an ONLY_ON_DEVICE model, which cannot fall back
// to the cloud. Only the anonymized note leaves the phone, and only to the clinic.

@Serializable
enum class DetailType { NAME, DATE, AGE, PHONE, EMAIL, ID, ADDRESS, URL }

@Serializable
@Generable(description = "One detail in a clinical note that could identify a person")
data class FoundDetail(
    @Guide(description = "The detail, copied exactly as it is written in the note")
    val text: String,
    @Guide(description = "NAME for people, ADDRESS for places smaller than a country, DATE, AGE over 89, PHONE, EMAIL, ID for record numbers, URL")
    val type: DetailType,
) {
    companion object
}

@Serializable
@Generable(description = "Every identifying detail found in the note")
data class FoundDetails(
    @Guide(description = "Identifying details in the order they appear. Empty if there are none.")
    val details: List<FoundDetail> = emptyList(),
) {
    companion object
}

private const val DETECT_PROMPT = """Find every detail in this clinical note that could identify a person.
Include: names of patients, relatives, carers and staff (NAME); towns, villages, neighbourhoods,
streets, schools, buildings and other places smaller than a country (ADDRESS); dates (DATE);
ages over 89 (AGE); phone numbers (PHONE); emails (EMAIL); record, ID and insurance numbers (ID); web links (URL).
Do NOT include medicines, diseases, body parts, tests, doses or measurements.
Copy each detail exactly as it is written.
Note:
"""

/**
 * Keeps the model's answers to the policy, whatever it returns (same as the web app):
 * ages are only identifying from 90 up, and labels like "MRN:" are not identifiers.
 */
fun cleanDetail(raw: String, type: String): String? {
    var text = raw.trim()
    if (type == "AGE") {
        val n = Regex("\\d+").find(text)?.value?.toIntOrNull() ?: return null
        if (n < 90) return null
    }
    if (type == "ID" || type == "PHONE" || type == "EMAIL") {
        text = text.replace(Regex("^[A-Za-z][A-Za-z .#]{0,20}[:#]\\s*"), "")
    }
    return text.takeIf { it.length >= 2 }
}

sealed interface Detection {
    data class Found(val items: List<Item>, val onDevice: Boolean) : Detection
    data class Failed(val reason: String) : Detection
}

@OptIn(PublicPreviewAPI::class)
class NanoDetector(cloudModelName: String, modelOption: String) {

    val option: OnDeviceModelOption = when (modelOption.uppercase()) {
        "STABLE" -> OnDeviceModelOption.STABLE
        "PREVIEW_FAST" -> OnDeviceModelOption.PREVIEW_FAST
        else -> OnDeviceModelOption.PREVIEW // Gemini Nano 4 Full [Preview]
    }

    private val model = Firebase.ai(backend = GenerativeBackend.googleAI()).generativeModel(
        // A cloud model name is required by the SDK even though this model never uses the cloud.
        modelName = cloudModelName,
        onDeviceConfig = OnDeviceConfig(
            mode = InferenceMode.ONLY_ON_DEVICE,
            maxOutputTokens = 200, // on-device output should stay under 256 tokens
            temperature = 0f,
            topK = 1,
            modelOption = option,
        ),
    )

    suspend fun status(): OnDeviceModelStatus? = model.onDeviceExtension?.checkStatus()

    fun download(): Flow<DownloadStatus>? = model.onDeviceExtension?.download()

    /** For example "nano-v4-full". Shown in the app so it's clear which model ran. */
    suspend fun modelName(): String? = runCatching { model.onDeviceExtension?.getModelName() }.getOrNull()

    suspend fun warmUp() {
        runCatching { model.onDeviceExtension?.warmUp() }
    }

    /** On-device only. The raw note never leaves this phone. */
    suspend fun detect(note: String): Detection {
        val items = mutableListOf<Item>()
        var onDevice = true
        for (chunk in chunks(note)) {
            val response = try {
                withBusyRetry { model.generateObject(FoundDetails.firebaseAISchema(), DETECT_PROMPT + chunk) }
            } catch (e: Exception) {
                return Detection.Failed(e.message ?: e.javaClass.simpleName)
            }
            onDevice = onDevice && response.response.inferenceSource == InferenceSource.ON_DEVICE
            val found = runCatching { response.getObject() }.getOrNull() ?: continue
            for (d in found.details) {
                val text = cleanDetail(d.text, d.type.name) ?: continue
                // Keep only details that really appear in this part of the note.
                if (d.type.name in TYPES && chunk.contains(text)) items += Item(text, d.type.name)
            }
        }
        return Detection.Found(items, onDevice)
    }

    /** AICore has per-app quotas: on BUSY, retry with exponential backoff. */
    private suspend fun <T> withBusyRetry(block: suspend () -> T): T {
        var wait = 800L
        repeat(3) {
            try {
                return block()
            } catch (e: Exception) {
                if (!(e.message ?: "").contains("BUSY", ignoreCase = true)) throw e
                delay(wait)
                wait *= 2
            }
        }
        return block()
    }

    /** About 1,500 characters per request keeps prompt and answer inside on-device limits. */
    private fun chunks(text: String, max: Int = 1500): List<String> {
        val parts = mutableListOf<String>()
        val current = StringBuilder()
        for (para in text.split(Regex("(?<=\n)"))) {
            if (current.length + para.length > max && current.isNotEmpty()) {
                parts += current.toString()
                current.clear()
            }
            current.append(para)
        }
        if (current.isNotBlank()) parts += current.toString()
        return parts
    }
}
