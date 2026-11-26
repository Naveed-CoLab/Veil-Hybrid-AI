package app.veil.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.veil.core.Span
import app.veil.core.TOKEN_RE
import app.veil.core.countByType
import app.veil.core.pseudonymize
import app.veil.core.reidentify
import app.veil.core.spanKey
import app.veil.data.SendOutcome
import app.veil.data.SentNote
import java.text.DateFormat
import java.util.Date

private val LABEL = mapOf(
    "NAME" to "person", "DATE" to "date", "AGE" to "age", "PHONE" to "phone",
    "EMAIL" to "email", "ID" to "ID", "ADDRESS" to "place", "URL" to "link",
)

private fun plural(n: Int, word: String) = "$n ${if (n == 1) word else if (word == "person") "people" else "${word}s"}"
private fun countsText(counts: Map<String, Int>) = counts.entries.joinToString(", ") { (t, n) -> plural(n, LABEL[t] ?: t) }

@Composable
fun VeilRoot(vm: VeilViewModel) {
    val state by vm.state.collectAsStateWithLifecycle()
    when {
        state.starting -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        state.clinicCode == null -> JoinScreen(state, vm::join)
        else -> MainScreen(state, vm)
    }
}

// ---------- Join ----------
@Composable
private fun JoinScreen(state: UiState, onJoin: (String) -> Unit) {
    var code by rememberSaveable { mutableStateOf("") }
    Column(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).verticalScroll(rememberScrollState())
            .imePadding().padding(horizontal = 24.dp, vertical = 48.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Wordmark()
        Text(
            "Visit notes for your clinic. Names stay on this phone.",
            style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.ExtraBold,
        )
        Text(
            "Veil hides names, places, dates and numbers on this phone with Gemini Nano, then sends the clinic a note with placeholders. It works without signal.",
            style = MaterialTheme.typography.bodyLarge, color = Veil.colors.muted,
        )
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = code,
            onValueChange = { code = it.filter(Char::isLetterOrDigit).take(6).uppercase() },
            label = { Text("Clinic code") },
            placeholder = { Text("K7Q2MX") },
            singleLine = true,
            textStyle = MaterialTheme.typography.headlineSmall.copy(letterSpacing = 6.sp, fontWeight = FontWeight.Bold),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
            supportingText = { Text("Your clinic finds it in the Veil web app, on the Privacy audit page.") },
            isError = state.joinError != null,
            modifier = Modifier.fillMaxWidth(),
        )
        state.joinError?.let { Text(it, color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.SemiBold) }
        Button(onClick = { onJoin(code) }, enabled = !state.joining && code.length == 6, modifier = Modifier.fillMaxWidth().height(52.dp)) {
            if (state.joining) BusyLabel("Joining…") else Text("Join clinic")
        }
    }
}

// ---------- Main ----------
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MainScreen(state: UiState, vm: VeilViewModel) {
    var menu by remember { mutableStateOf(false) }
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Wordmark()
                        Spacer(Modifier.width(12.dp))
                        Text(state.clinicName ?: "", style = MaterialTheme.typography.bodyMedium, color = Veil.colors.muted, maxLines = 1)
                    }
                },
                actions = {
                    IconButton(onClick = { menu = true }) { Icon(Icons.Default.MoreVert, contentDescription = "More") }
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        DropdownMenuItem(text = { Text("Check private AI again") }, onClick = { menu = false; vm.checkPrivateAi() })
                        DropdownMenuItem(text = { Text("Leave this clinic") }, onClick = { menu = false; vm.leaveClinic() })
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
        containerColor = MaterialTheme.colorScheme.background,
    ) { padding ->
        Column(
            Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            PrivateAiStatus(state.ai, vm::downloadPrivateAi)
            Steps(state.step)
            when (state.step) {
                Step.WRITE -> WriteStep(state, vm)
                Step.REVIEW -> ReviewStep(state, vm)
                Step.SENT -> SentStep(state, vm)
            }
            if (state.step != Step.REVIEW && state.history.isNotEmpty()) History(state.history)
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun Wordmark() {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier.size(26.dp).clip(RoundedCornerShape(6.dp)).background(MaterialTheme.colorScheme.primary),
            contentAlignment = Alignment.Center,
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(2.5.dp)) {
                repeat(4) { Box(Modifier.width(2.dp).height(13.dp).background(Veil.colors.curtainPlace)) }
            }
        }
        Spacer(Modifier.width(8.dp))
        Text("Veil", fontWeight = FontWeight.ExtraBold, fontSize = 20.sp)
    }
}

@Composable
private fun PrivateAiStatus(ai: PrivateAi, onDownload: () -> Unit) {
    val c = Veil.colors
    val (dot, text) = when (ai) {
        PrivateAi.Checking -> MaterialTheme.colorScheme.outline to "Checking private AI on this phone…"
        PrivateAi.Downloadable -> c.warn to "Gemini Nano needs a one-time download."
        is PrivateAi.Downloading -> c.local to ("Downloading Gemini Nano" + (ai.megabytes?.let { ": $it MB" } ?: "…"))
        is PrivateAi.Ready -> c.local to "Private AI on: ${modelLabel(ai.modelName)}, on this phone"
        is PrivateAi.Unavailable -> c.warn to "Private AI is off. Only built-in rules will check notes."
    }
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
            .background(if (ai is PrivateAi.Ready) c.localBg else MaterialTheme.colorScheme.surfaceVariant)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(10.dp).clip(CircleShape).background(dot))
            Spacer(Modifier.width(10.dp))
            Text(text, fontWeight = FontWeight.SemiBold, color = if (ai is PrivateAi.Ready) c.local else MaterialTheme.colorScheme.onSurface)
        }
        if (ai is PrivateAi.Unavailable) Text(ai.reason, style = MaterialTheme.typography.bodySmall, color = c.muted)
        if (ai is PrivateAi.Downloadable) OutlinedButton(onClick = onDownload) { Text("Download Gemini Nano") }
    }
}

/** "nano-v4-full" -> "Gemini Nano 4 (nano-v4-full)". */
private fun modelLabel(name: String?): String {
    if (name.isNullOrBlank()) return "Gemini Nano"
    val version = Regex("v(\\d+)").find(name)?.groupValues?.get(1)
    return if (version != null) "Gemini Nano $version ($name)" else name
}

@Composable
private fun Steps(step: Step) {
    val names = listOf("Write", "Check", "Send")
    Row(verticalAlignment = Alignment.CenterVertically) {
        names.forEachIndexed { i, name ->
            val current = step.ordinal == i
            val done = step.ordinal > i
            Box(
                Modifier.size(24.dp).clip(CircleShape)
                    .background(if (current) MaterialTheme.colorScheme.primary else if (done) Veil.colors.localBg else Color.Transparent)
                    .border(1.5.dp, if (current) MaterialTheme.colorScheme.primary else if (done) Veil.colors.local else MaterialTheme.colorScheme.outline, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Text("${i + 1}", fontSize = 12.sp, fontWeight = FontWeight.Bold,
                    color = if (current) MaterialTheme.colorScheme.onPrimary else if (done) Veil.colors.local else Veil.colors.muted)
            }
            Spacer(Modifier.width(6.dp))
            Text(name, fontWeight = if (current) FontWeight.Bold else FontWeight.Normal, color = if (current || done) MaterialTheme.colorScheme.onBackground else Veil.colors.muted)
            if (i < names.lastIndex) {
                Box(Modifier.padding(horizontal = 8.dp).width(18.dp).height(1.dp).background(MaterialTheme.colorScheme.outline))
            }
        }
    }
}

// ---------- Step 1: write ----------
@Composable
private fun WriteStep(state: UiState, vm: VeilViewModel) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text("Visit note", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        TextButton(onClick = vm::useSample) { Text("Use a sample note") }
    }
    OutlinedTextField(
        value = state.note,
        onValueChange = vm::setNote,
        placeholder = { Text("Type the visit note. Use synthetic notes only while you try Veil.") },
        minLines = 9,
        modifier = Modifier.fillMaxWidth(),
    )
    Button(
        onClick = vm::findDetails,
        enabled = !state.finding && state.note.isNotBlank(),
        modifier = Modifier.fillMaxWidth().height(52.dp),
    ) {
        if (state.finding) BusyLabel(if (state.ai is PrivateAi.Ready) "Gemini Nano is reading the note…" else "Checking the note…")
        else Text("Find identifying details")
    }
    Text(
        if (state.ai is PrivateAi.Ready) "Runs on this phone. Works without signal. Nothing is sent yet."
        else "Without private AI, only built-in rules check the note. They miss many names and places.",
        style = MaterialTheme.typography.bodySmall,
        color = if (state.ai is PrivateAi.Ready) Veil.colors.muted else Veil.colors.warn,
    )
}

// ---------- Step 2: review ----------
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReviewStep(state: UiState, vm: VeilViewModel) {
    val c = Veil.colors
    val active = state.activeSpans
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text("Check what will be hidden", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        TextButton(onClick = vm::editNote) { Text("Edit") }
    }

    val foundBy = when {
        state.usedNano -> "Found by Gemini Nano and built-in rules, on this phone."
        state.nanoError != null -> "Gemini Nano couldn't check this note, so only built-in rules did. (${state.nanoError})"
        else -> "Found by built-in rules only, on this phone. Check names and places yourself."
    }
    Text(foundBy, color = if (state.usedNano) c.local else c.warn, fontWeight = FontWeight.SemiBold)

    NoteWithCurtains(state, vm::toggle)
    Text("Tap a highlighted detail if it isn't identifying. Tap again to hide it.", style = MaterialTheme.typography.bodySmall, color = c.muted)

    HideMissed(onHide = vm::hideText)

    if (active.isNotEmpty()) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            countByType(active).forEach { (t, n) ->
                Text(plural(n, LABEL[t] ?: t), color = c.local, fontWeight = FontWeight.SemiBold, fontSize = 14.sp,
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(c.localBg).padding(horizontal = 10.dp, vertical = 4.dp))
            }
        }
    }

    // What leaves the phone
    val anonymized = pseudonymize(state.note, active).text
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(c.cloudBg).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(9.dp).clip(CircleShape).background(c.cloud))
            Spacer(Modifier.width(8.dp))
            Text("What your clinic receives", fontWeight = FontWeight.Bold)
        }
        Text(withTokens(anonymized, c.cloud), fontFamily = FontFamily.Monospace, fontSize = 13.sp, lineHeight = 20.sp)
    }

    if (state.needsConfirm) {
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(c.warnBg).clickable { vm.setConfirmed(!state.confirmed) }.padding(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Checkbox(checked = state.confirmed, onCheckedChange = vm::setConfirmed)
            Text("Private AI didn't check this note. I have checked every name and place myself.", color = c.warn)
        }
    }

    Button(onClick = vm::send, enabled = state.canSend, modifier = Modifier.fillMaxWidth().height(52.dp)) {
        if (state.sending) BusyLabel("Sending…") else Text("Send to ${state.clinicName ?: "clinic"}")
    }
    state.sendError?.let { Text(it, color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.SemiBold) }
}

@Composable
private fun NoteWithCurtains(state: UiState, onToggle: (Span) -> Unit) {
    val c = Veil.colors
    val text = buildAnnotatedString {
        var cursor = 0
        for (span in state.allSpans) {
            append(state.note.substring(cursor, span.start))
            val hidden = spanKey(span) !in state.removed
            val bg = when (span.type) { "NAME" -> c.curtainPerson; "ADDRESS" -> c.curtainPlace; else -> c.curtainOther }
            val style = if (hidden) SpanStyle(background = bg, fontWeight = FontWeight.SemiBold)
            else SpanStyle(textDecoration = TextDecoration.LineThrough, color = c.muted)
            withLink(LinkAnnotation.Clickable(tag = spanKey(span), styles = TextLinkStyles(style = style)) { onToggle(span) }) {
                append(state.note.substring(span.start, span.end))
            }
            withStyle(SpanStyle(fontSize = 11.sp, color = c.muted, fontWeight = FontWeight.SemiBold)) {
                append(" ${if (hidden) LABEL[span.type] else "shown"} ")
            }
            cursor = span.end
        }
        append(state.note.substring(cursor))
    }
    Text(
        text,
        lineHeight = 26.sp,
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(10.dp)).padding(14.dp),
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HideMissed(onHide: (String, String) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    var text by rememberSaveable { mutableStateOf("") }
    var type by rememberSaveable { mutableStateOf("NAME") }
    TextButton(onClick = { open = !open }) { Text(if (open) "Close" else "Hide something that was missed") }
    AnimatedVisibility(open) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(value = text, onValueChange = { text = it }, label = { Text("Type it exactly as in the note") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("NAME" to "Person", "ADDRESS" to "Place", "DATE" to "Date", "ID" to "Number or ID").forEach { (t, label) ->
                    FilterChip(selected = type == t, onClick = { type = t }, label = { Text(label) })
                }
            }
            OutlinedButton(onClick = { onHide(text, type); text = "" }, enabled = text.trim().length >= 2) { Text("Hide") }
        }
    }
}

// ---------- Step 3: sent ----------
@Composable
private fun SentStep(state: UiState, vm: VeilViewModel) {
    val c = Veil.colors
    val queued = state.outcome == SendOutcome.QUEUED
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.CheckCircle, contentDescription = null, tint = c.local, modifier = Modifier.size(28.dp))
            Spacer(Modifier.width(10.dp))
            Text(if (queued) "Saved. It will send when there's signal." else "Sent to ${state.clinicName ?: "your clinic"}",
                style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }
        Text("Your clinic gets the note with placeholders. The real names stay on this phone.", color = c.muted)
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        Text("Where each step ran", fontWeight = FontWeight.Bold)
        TrailRow(c.local, "Found identifying details", if (state.usedNano) "On this phone, with Gemini Nano" else "On this phone, with built-in rules")
        TrailRow(c.cloud, "Sent the anonymized note", "To your clinic. Placeholders only.")
        Button(onClick = vm::newNote, modifier = Modifier.fillMaxWidth().height(52.dp)) { Text("Write another note") }
    }
}

@Composable
private fun TrailRow(color: Color, title: String, where: String) {
    Row(verticalAlignment = Alignment.Top) {
        Box(Modifier.padding(top = 5.dp).size(11.dp).clip(CircleShape).background(color))
        Spacer(Modifier.width(10.dp))
        Column {
            Text(title, fontWeight = FontWeight.SemiBold)
            Text(where, color = color, style = MaterialTheme.typography.bodySmall)
        }
    }
}

// ---------- History, only on this phone ----------
@Composable
private fun History(notes: List<SentNote>) {
    val c = Veil.colors
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        Spacer(Modifier.height(8.dp))
        Text("Earlier visits", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        Text("Real names are kept only on this phone. Tap a visit to see them.", style = MaterialTheme.typography.bodySmall, color = c.muted)
        notes.forEach { note ->
            var open by remember(note.id) { mutableStateOf(false) }
            val when_ = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(note.id))
            Column(
                Modifier.fillMaxWidth().clickable { open = !open }.padding(vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("$when_. ${if (note.queued) "Waiting for signal" else "Sent"}. Hid ${countsText(note.counts).ifEmpty { "nothing" }}.",
                    style = MaterialTheme.typography.bodySmall, color = c.muted)
                if (open) Text(reidentify(note.anonymized, note.map).text)
                else Text(withTokens(note.anonymized.take(160) + if (note.anonymized.length > 160) "…" else "", c.local), maxLines = 3)
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
    }
}

// ---------- Small parts ----------
@Composable
private fun BusyLabel(text: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
        Spacer(Modifier.width(10.dp))
        Text(text)
    }
}

private fun withTokens(text: String, color: Color): AnnotatedString = buildAnnotatedString {
    var cursor = 0
    for (m in TOKEN_RE.findAll(text)) {
        append(text.substring(cursor, m.range.first))
        withStyle(SpanStyle(color = color, fontWeight = FontWeight.Bold)) { append(m.value) }
        cursor = m.range.last + 1
    }
    append(text.substring(cursor))
}
