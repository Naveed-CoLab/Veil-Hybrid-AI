package app.veil.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.veil.ai.Detection
import app.veil.ai.NanoDetector
import app.veil.core.Item
import app.veil.core.Span
import app.veil.core.combine
import app.veil.core.countByType
import app.veil.core.detectWithRules
import app.veil.core.pseudonymize
import app.veil.core.spanKey
import app.veil.data.ClinicRepository
import app.veil.data.LocalStore
import app.veil.data.SendOutcome
import app.veil.data.SentNote
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.type.PublicPreviewAPI
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Gemini Nano on this phone. */
sealed interface PrivateAi {
    data object Checking : PrivateAi
    data object Downloadable : PrivateAi
    data class Downloading(val megabytes: Long?) : PrivateAi
    data class Ready(val modelName: String?) : PrivateAi
    data class Unavailable(val reason: String) : PrivateAi
}

enum class Step { WRITE, REVIEW, SENT }

data class UiState(
    val starting: Boolean = true,
    val clinicCode: String? = null,
    val clinicName: String? = null,
    val joining: Boolean = false,
    val joinError: String? = null,
    val ai: PrivateAi = PrivateAi.Checking,
    val step: Step = Step.WRITE,
    val note: String = "",
    val finding: Boolean = false,
    val rules: List<Span> = emptyList(),
    val model: List<Item> = emptyList(),
    val added: List<Item> = emptyList(),
    val removed: Set<String> = emptySet(),
    val usedNano: Boolean = false,
    val nanoError: String? = null,
    val confirmed: Boolean = false,
    val sending: Boolean = false,
    val outcome: SendOutcome? = null,
    val sendError: String? = null,
    val history: List<SentNote> = emptyList(),
) {
    /** Every detail found, including ones the health worker chose to show. */
    val allSpans: List<Span> get() = combine(note, rules, model, added)
    /** The details that will be hidden. */
    val activeSpans: List<Span> get() = combine(note, rules, model, added, removed)
    val needsConfirm: Boolean get() = !usedNano
    val canSend: Boolean get() = step == Step.REVIEW && !sending && (!needsConfirm || confirmed)
}

const val SAMPLE_NOTE = """Home visit, 11/14/2026. Patient: Margaret Wilson, 67, lives alone in Riverside near the First Baptist church. Swollen left ankle for 5 days, warm and red, no fever. Taking ibuprofen from the local store. BP 148/90, pulse 92.
Her neighbor Robert (415-555-0178) helps with shopping and can bring her to clinic.
Plan: please review for cellulitis or DVT. Asked Dr Laura Bennett to see her on 11/18/2026."""

@OptIn(PublicPreviewAPI::class)
class VeilViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ClinicRepository()
    private val store = LocalStore(app)
    private var detector: NanoDetector? = null
    private var modelName: String? = null

    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state.asStateFlow()

    init {
        _state.update { it.copy(clinicCode = store.clinicCode, clinicName = store.clinicName, history = store.notes()) }
        viewModelScope.launch {
            val policy = runCatching { repo.loadPolicy() }.getOrNull()
            detector = NanoDetector(policy?.writerModel ?: "gemini-3.5-flash-lite", policy?.onDeviceModelOption ?: "PREVIEW")
            _state.update { it.copy(starting = false) }
            checkPrivateAi()
        }
    }

    // ---------- Private AI ----------
    fun checkPrivateAi() = viewModelScope.launch {
        val d = detector ?: return@launch
        _state.update { it.copy(ai = PrivateAi.Checking) }
        val status = runCatching { d.status() }
        val ai = when (status.getOrNull()) {
            OnDeviceModelStatus.AVAILABLE -> {
                modelName = d.modelName()
                launch { d.warmUp() }
                PrivateAi.Ready(modelName)
            }
            OnDeviceModelStatus.DOWNLOADABLE -> PrivateAi.Downloadable
            OnDeviceModelStatus.DOWNLOADING -> PrivateAi.Downloading(null)
            else -> PrivateAi.Unavailable(
                status.exceptionOrNull()?.message
                    ?: "Gemini Nano isn't available on this phone. Turn on AICore Developer Preview and download Gemini Nano 4 [Preview].",
            )
        }
        _state.update { it.copy(ai = ai) }
    }

    fun downloadPrivateAi() = viewModelScope.launch {
        val flow = detector?.download() ?: return@launch
        _state.update { it.copy(ai = PrivateAi.Downloading(null)) }
        runCatching {
            flow.collect { s ->
                when (s) {
                    is DownloadStatus.DownloadStarted, is DownloadStatus.DownloadCompleted -> Unit
                    is DownloadStatus.DownloadInProgress -> _state.update {
                        it.copy(ai = PrivateAi.Downloading(s.totalBytesDownloaded.toLong() / 1_000_000))
                    }
                    is DownloadStatus.DownloadFailed -> _state.update {
                        it.copy(ai = PrivateAi.Unavailable("The download failed. Check the connection and try again."))
                    }
                }
            }
        }
        checkPrivateAi()
    }

    // ---------- Clinic ----------
    fun join(rawCode: String) = viewModelScope.launch {
        val code = rawCode.trim().uppercase()
        if (!Regex("^[A-Z0-9]{6}$").matches(code)) {
            _state.update { it.copy(joinError = "The clinic code has 6 letters and numbers.") }
            return@launch
        }
        _state.update { it.copy(joining = true, joinError = null) }
        val name = runCatching { repo.join(code) }.getOrNull()
        if (name == null) {
            _state.update { it.copy(joining = false, joinError = "That code wasn't found. Check it in the Veil web app, on the Privacy audit page.") }
        } else {
            store.clinicCode = code
            store.clinicName = name
            _state.update { it.copy(joining = false, clinicCode = code, clinicName = name) }
        }
    }

    fun leaveClinic() {
        store.leaveClinic()
        _state.update { UiState(starting = false, ai = it.ai, history = it.history) }
    }

    // ---------- Write and find ----------
    fun setNote(text: String) = _state.update { it.copy(note = text) }
    fun useSample() = _state.update { it.copy(note = SAMPLE_NOTE) }

    fun findDetails() = viewModelScope.launch {
        val note = _state.value.note.trim()
        if (note.isEmpty()) return@launch
        val rules = detectWithRules(note)
        _state.update {
            it.copy(note = note, finding = true, rules = rules, model = emptyList(), added = emptyList(),
                removed = emptySet(), usedNano = false, nanoError = null, confirmed = false, outcome = null, sendError = null)
        }
        val ready = _state.value.ai is PrivateAi.Ready
        val result = if (ready) detector?.detect(note) else null
        _state.update {
            when (result) {
                is Detection.Found -> it.copy(model = result.items, usedNano = result.onDevice)
                is Detection.Failed -> it.copy(nanoError = result.reason)
                null -> it
            }.copy(finding = false, step = Step.REVIEW)
        }
    }

    fun toggle(span: Span) = _state.update {
        val key = spanKey(span)
        it.copy(removed = if (key in it.removed) it.removed - key else it.removed + key)
    }

    fun hideText(text: String, type: String) {
        val t = text.trim()
        if (t.length < 2) return
        _state.update { it.copy(added = it.added + Item(t, type), removed = it.removed - spanKey(type, t)) }
    }

    fun setConfirmed(value: Boolean) = _state.update { it.copy(confirmed = value) }
    fun editNote() = _state.update { it.copy(step = Step.WRITE) }

    // ---------- Send ----------
    fun send() = viewModelScope.launch {
        val s = _state.value
        val code = s.clinicCode ?: return@launch
        if (!s.canSend) return@launch
        val active = s.activeSpans
        val (anonymized, map) = pseudonymize(s.note, active)
        val counts = countByType(active)
        _state.update { it.copy(sending = true, sendError = null) }
        try {
            val outcome = repo.sendFieldNote(
                code = code,
                anonymizedText = anonymized,
                entityCounts = counts,
                detector = if (s.usedNano) "android_on_device" else "android_rules",
                inferenceSource = if (s.usedNano) "on_device" else "none",
                model = if (s.usedNano) modelName ?: "gemini-nano" else null,
            )
            store.addNote(SentNote(System.currentTimeMillis(), code, anonymized, map, counts, outcome == SendOutcome.QUEUED))
            _state.update { it.copy(sending = false, outcome = outcome, step = Step.SENT, history = store.notes()) }
        } catch (e: Exception) {
            _state.update { it.copy(sending = false, sendError = "The note couldn't be saved. ${e.message ?: ""}".trim()) }
        }
    }

    fun newNote() = _state.update {
        it.copy(step = Step.WRITE, note = "", rules = emptyList(), model = emptyList(), added = emptyList(),
            removed = emptySet(), usedNano = false, nanoError = null, confirmed = false, outcome = null, sendError = null)
    }
}
