package app.veil.data

import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.firestore
import com.google.firebase.remoteconfig.remoteConfig
import com.google.firebase.remoteconfig.remoteConfigSettings
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull

data class Policy(val writerModel: String, val onDeviceModelOption: String)

enum class SendOutcome { SENT, QUEUED }

/** Clinic workspace in Firestore. Only anonymized notes are ever written here. */
class ClinicRepository {
    private val db = Firebase.firestore
    private val auth = Firebase.auth

    suspend fun uid(): String = auth.currentUser?.uid ?: auth.signInAnonymously().await().user!!.uid

    /** The clinic's policy comes from Remote Config, like on the web, with safe defaults. */
    suspend fun loadPolicy(): Policy {
        val rc = Firebase.remoteConfig
        rc.setConfigSettingsAsync(remoteConfigSettings { minimumFetchIntervalInSeconds = 3600 })
        rc.setDefaultsAsync(mapOf("writer_model" to "gemini-3.5-flash-lite", "on_device_model_option" to "PREVIEW"))
        withTimeoutOrNull(4000) { runCatching { rc.fetchAndActivate().await() } }
        return Policy(rc.getString("writer_model"), rc.getString("on_device_model_option"))
    }

    /** Adds this phone to the clinic. Returns the clinic name, or null if the code is wrong. */
    suspend fun join(code: String): String? {
        val uid = uid()
        val ref = db.collection("clinics").document(code)
        // Already a member is fine: the rules then refuse the update, and the read below succeeds.
        runCatching { ref.update("memberUids", FieldValue.arrayUnion(uid)).await() }
        return runCatching { ref.get().await().getString("name") }.getOrNull()
    }

    suspend fun clinicName(code: String): String? =
        runCatching { db.collection("clinics").document(code).get().await().getString("name") }.getOrNull()

    /**
     * Sends an anonymized field note. Firestore keeps it on the phone and sends it
     * as soon as there is a connection, so this works with no signal too.
     */
    suspend fun sendFieldNote(
        code: String,
        anonymizedText: String,
        entityCounts: Map<String, Int>,
        detector: String,
        inferenceSource: String,
        model: String?,
    ): SendOutcome {
        val data = buildMap<String, Any> {
            put("text", anonymizedText)
            put("entityCounts", entityCounts)
            put("detector", detector)
            put("inferenceSource", inferenceSource)
            if (model != null) put("model", model.take(60))
            put("createdBy", uid())
            put("createdAt", FieldValue.serverTimestamp())
        }
        val write = db.collection("clinics").document(code).collection("fieldNotes").add(data)
        return if (withTimeoutOrNull(6000) { write.await() } != null) SendOutcome.SENT else SendOutcome.QUEUED
    }
}
