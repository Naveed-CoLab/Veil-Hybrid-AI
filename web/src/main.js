import "./styles.css";
import { signedInUser, loadPolicy } from "./firebase.js";
import { createModels, turnOnDeviceAI, checkDeviceAI, deviceAI, detectOnDevice, writeDocument, polishPrivately, DOCUMENTS, InferenceSource } from "./ai.js";
import { detectWithRules } from "./veil/rules.js";
import { combine, spanKey, countByType } from "./veil/spans.js";
import { pseudonymize, reidentify, TOKEN_RE } from "./veil/pseudonymize.js";
import { createClinic, joinClinic, getClinic, logAudit, watchAudit, watchFieldNotes } from "./clinic.js";

const $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const TYPE_LABEL = { NAME: "person", DATE: "date", AGE: "age", PHONE: "phone", EMAIL: "email", ID: "ID", ADDRESS: "place", URL: "link" };
const TYPE_PLURAL = { person: "people" };
const plural = (n, word) => `${n} ${n === 1 ? word : TYPE_PLURAL[word] ?? `${word}s`}`;
const listCounts = (counts) => Object.entries(counts ?? {}).map(([t, n]) => plural(n, TYPE_LABEL[t] ?? t)).join(", ");
const formatNumber = (n) => new Intl.NumberFormat("en").format(n);

const SAMPLE = `Patient: Emily Carter    MRN: 00482913
Seen 03/12/2026 in diabetes clinic.

Emily is a 54-year-old woman with type 2 diabetes and hypertension. She lives with her husband David in Maple Grove and teaches at Lincoln Elementary School. She reports tingling in both feet for 2 months and blurred vision since February. HbA1c 9.1% (7.8% last year). BP 152/96. Monofilament: reduced sensation in both feet. Fundoscopy limited by small pupils.

Medicines: Metformin 1 g twice daily, Amlodipine 5 mg daily.
Her daughter Sarah (415-555-0132) asked about diet support.

Plan: refer to Dr Miller, ophthalmology, for retinal screening. Podiatry referral. Start Empagliflozin 10 mg daily. Review on April 4, 2026.`;

const state = {
  user: null,
  clinic: null,
  policy: null,
  step: "note",
  note: "",
  rules: [],
  model: [],
  added: [],
  removed: new Set(),
  detector: "rules",
  origin: "web",
  output: null,
  sent: null, // { chars, model } once the cloud has been used for this note
  trail: { find: "pending", write: "pending", restore: "pending", shorten: null },
};

// ---------- Small helpers ----------
let toastTimer;
function toast(message) {
  const t = $("toast");
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2400);
}

function busy(button, label) {
  button.dataset.label ??= button.textContent;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.textContent = label;
}
function idle(button) {
  button.removeAttribute("aria-busy");
  if (button.dataset.label) button.textContent = button.dataset.label;
  button.disabled = false;
}

/** Text with [PERSON_1]-style placeholders drawn as tokens. */
function withTokens(text) {
  const frag = document.createDocumentFragment();
  let cursor = 0;
  for (const m of text.matchAll(new RegExp(TOKEN_RE.source, "g"))) {
    frag.append(text.slice(cursor, m.index), el("span", { className: "token", textContent: m[0] }));
    cursor = m.index + m[0].length;
  }
  frag.append(text.slice(cursor));
  return frag;
}

// ---------- Views ----------
function showView(name) {
  for (const v of ["setup", "write", "field", "audit"]) $(`view-${v}`).hidden = v !== name;
  $("loading").hidden = true;
  $("tabs").hidden = name === "setup";
  $("clinic-switch").hidden = name === "setup";
  for (const b of $("tabs").querySelectorAll("button")) {
    if (b.dataset.tab === name) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
}

const STEPS = ["note", "review", "document"];
function goTo(step) {
  state.step = step;
  $("step-note").hidden = step !== "note";
  $("step-review").hidden = step !== "review";
  $("result").hidden = step !== "document";
  // Furthest step this note has reached: earlier steps can be revisited.
  const reached = Math.max(state.output ? 2 : state.note ? 1 : 0, STEPS.indexOf(step));
  for (const li of $("stepper").children) {
    const i = STEPS.indexOf(li.dataset.step);
    const status = li.dataset.step === step ? "current" : i <= reached ? "done" : "todo";
    li.dataset.status = status;
    const button = li.querySelector("button");
    button.disabled = status !== "done";
    if (status === "current") button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }
  renderRail();
  updateWriteButton();
}

// ---------- Private AI (Gemini Nano in Chrome) ----------
const DEVICE_TEXT = {
  checking: "Checking this browser…",
  available: "Private AI is ready to turn on.",
  downloadable: "Private AI needs a one-time download.",
  downloading: "Chrome is downloading private AI.",
  unavailable: "Private AI isn't available in this browser. Rules still run here.",
  on: "Private AI on: Gemini Nano, on this computer",
};

function setDevice(kind, text) {
  const ui = kind === "on" ? "on" : kind === "unavailable" ? "unavailable" : kind === "loading" ? "loading" : kind === "checking" ? "checking" : "off";
  $("device").dataset.state = ui;
  $("device-status").textContent = text ?? DEVICE_TEXT[kind];
  $("device-on").hidden = !["available", "downloadable", "downloading"].includes(kind);
  $("device-progress").hidden = kind !== "loading";
  const status = $("ai-help-status");
  status.className = `dialog-status ${ui === "on" ? "on" : ui === "unavailable" ? "off" : ""}`;
  status.textContent = `Right now: ${text ?? DEVICE_TEXT[kind]}`;
}

async function onDeviceOn() {
  $("device-on").disabled = true;
  setDevice("loading", "Preparing private AI on this computer…");
  const ready = await turnOnDeviceAI((p) => {
    const value = typeof p === "number" ? p : (p?.loaded ?? 0);
    $("device-progress").value = value;
    setDevice("loading", `Downloading private AI: ${Math.round(value * 100)}%`);
  });
  $("device-on").disabled = false;
  if (ready) {
    setDevice("on");
    toast("Private AI is on");
  } else {
    setDevice("unavailable", "Private AI couldn't start in this browser. Rules still run here.");
  }
  if (state.note && state.step === "review" && state.origin === "web") await findDetails(); // re-check with the model
  updateWriteButton();
}

// ---------- Setup ----------
async function openClinic(code) {
  const clinic = await getClinic(code);
  if (!clinic) {
    localStorage.removeItem("veil.clinic");
    showView("setup");
    return false;
  }
  state.clinic = clinic;
  localStorage.setItem("veil.clinic", code);
  $("clinic-name").textContent = clinic.name;
  $("clinic-code-chip").textContent = code;
  $("clinic-code").textContent = code;
  watchAudit(code, renderAudit);
  watchFieldNotes(code, renderFieldNotes);
  showView("write");
  goTo("note");
  return true;
}

async function withSetup(button, label, work, failMessage) {
  $("setup-error").textContent = "";
  busy(button, label);
  try {
    await work();
  } catch (err) {
    console.error(err);
    $("setup-error").textContent = failMessage;
  } finally {
    idle(button);
  }
}

function onCreate(e) {
  e.preventDefault();
  const button = e.submitter ?? $("create-form").querySelector("button");
  withSetup(button, "Creating workspace…", async () => {
    await openClinic(await createClinic(state.user.uid, $("clinic-input").value.trim()));
  }, "Couldn't create the workspace. Check your connection and try again.");
}

function onJoin(e) {
  e.preventDefault();
  const button = e.submitter ?? $("join-form").querySelector("button");
  const code = $("join-code").value.trim().toUpperCase();
  withSetup(button, "Joining…", async () => {
    await joinClinic(state.user.uid, code);
    await openClinic(code);
  }, "That code wasn't found. Ask your clinic for its 6-character code.");
}

function onDemo() {
  withSetup($("demo"), "Opening demo workspace…", async () => {
    await openClinic(await createClinic(state.user.uid, "Demo clinic (synthetic data)"));
    $("note").value = SAMPLE;
    $("find").focus();
  }, "Couldn't open the demo workspace. Check your connection and try again.");
}

// ---------- Step 1: find and review ----------
async function findDetails() {
  state.note = $("note").value.trim();
  if (!state.note) {
    $("find-hint").textContent = "Paste or type a note first, or use the sample note.";
    $("note").focus();
    return;
  }
  Object.assign(state, { origin: "web", added: [], removed: new Set(), model: [], detector: "rules", output: null, sent: null });
  const allowed = (s) => state.policy.removeTypes.has(s.type);
  state.rules = detectWithRules(state.note).filter(allowed);
  state.trail = { find: "active", write: "pending", restore: "pending", shorten: null };
  renderRail();

  busy($("find"), deviceAI.ready ? "Gemini Nano is reading the note on this computer…" : "Checking the note…");
  try {
    if (deviceAI.ready) {
      const { items } = await detectOnDevice(state.note);
      state.model = items.filter(allowed);
      state.detector = "rules+on_device";
    }
  } catch (err) {
    console.warn("On-device detection failed; rules only", err);
  } finally {
    idle($("find"));
  }
  state.trail.find = "done";
  $("find-hint").textContent = "Runs on this computer. Nothing is sent.";
  showReview();
}

function showReview() {
  $("origin-banner").hidden = state.origin === "web";
  if (state.origin !== "web") {
    $("origin-banner").textContent = "This note was anonymized on a health worker's phone. The real names stay on that phone, so the document keeps the placeholders.";
  }
  $("write-error").textContent = "";
  goTo("review");
  renderReview();
}

function allSpans() {
  return combine(state.note, { rules: state.rules, model: state.model, added: state.added });
}

function activeSpans() {
  return combine(state.note, { rules: state.rules, model: state.model, added: state.added, removed: state.removed });
}

function renderReview() {
  const box = $("review");
  box.replaceChildren();
  let cursor = 0;
  for (const span of allSpans()) {
    box.append(state.note.slice(cursor, span.start));
    const hidden = !state.removed.has(spanKey(span));
    const label = TYPE_LABEL[span.type];
    const mark = el("mark", {
      className: `pii t-${span.type}${hidden ? "" : " shown"}`,
      textContent: state.note.slice(span.start, span.end),
      tabIndex: 0,
      title: hidden ? `Hidden as ${label}. Click to show it if it isn't identifying.` : "Shown. Click to hide it again.",
    });
    mark.dataset.key = spanKey(span);
    mark.dataset.label = label;
    mark.setAttribute("role", "button");
    mark.setAttribute("aria-pressed", String(hidden));
    mark.setAttribute("aria-label", `${mark.textContent}, ${hidden ? `hidden as ${label}` : "shown"}`);
    box.append(mark);
    cursor = span.end;
  }
  box.append(state.note.slice(cursor));
  $("confirm-wrap").hidden = deviceAI.ready || state.origin !== "web";
  renderRail();
  updateWriteButton();
}

function toggleMark(target) {
  const mark = target.closest("mark.pii");
  if (!mark) return;
  const key = mark.dataset.key;
  if (state.removed.has(key)) state.removed.delete(key);
  else state.removed.add(key);
  renderReview();
  $("review").querySelector(`mark[data-key="${CSS.escape(key)}"]`)?.focus();
}

function hideSelection() {
  const sel = window.getSelection();
  const text = sel?.toString().trim();
  if (!text || text.length < 2 || !$("review").contains(sel.anchorNode)) {
    $("write-error").textContent = "Select the text you want to hide in the note first.";
    return;
  }
  $("write-error").textContent = "";
  state.added.push({ text, type: $("hide-type").value });
  state.removed.delete(spanKey({ type: $("hide-type").value, text }));
  sel.removeAllRanges();
  renderReview();
  toast(`Hidden as ${TYPE_LABEL[$("hide-type").value]}`);
}

function editNote() {
  $("note").value = state.note || $("note").value;
  goTo("note");
  $("note").focus();
}

// ---------- The boundary rail ----------
function renderRail() {
  const reviewing = state.step !== "note" && state.note;
  const active = reviewing ? activeSpans() : [];
  const counts = countByType(active);

  // Stays on this computer
  const chips = $("stay-chips");
  chips.replaceChildren(...Object.entries(counts).map(([t, n]) => el("li", { textContent: plural(n, TYPE_LABEL[t]) })));
  if (!reviewing) {
    $("found-summary").textContent = "Nothing checked yet. Veil finds identifying details before anything leaves.";
  } else if (state.origin !== "web") {
    $("found-summary").textContent = "Identities were removed on the health worker's phone and never reached this clinic.";
  } else if (!active.length) {
    $("found-summary").textContent = "No identifying details found. Read the note yourself before you continue.";
  } else {
    const by = state.detector === "rules+on_device" ? "Gemini Nano and built-in rules" : "built-in rules";
    $("found-summary").textContent = `${plural(active.length, "detail")} hidden, found by ${by}. The real values stay here.`;
  }

  // Sent to the cloud
  const leaving = reviewing ? pseudonymize(state.note, active).text : "";
  $("leaving").hidden = !reviewing;
  $("leaving-text").replaceChildren(withTokens(leaving));
  if (state.sent?.source === InferenceSource.ON_DEVICE) {
    $("leave-meta").textContent = `Gemini in the cloud was unavailable, so Gemini Nano wrote the document on this computer from the same ${formatNumber(state.sent.chars)} characters with placeholders.`;
  } else if (state.sent) {
    $("leave-meta").textContent = `Sent ${formatNumber(state.sent.chars)} characters to ${state.sent.model}. Placeholders only.`;
  } else if (reviewing) {
    $("leave-meta").textContent = `${formatNumber(leaving.length)} characters with placeholders, only when you choose Write.`;
  } else {
    $("leave-meta").textContent = "Nothing yet. Veil sends only the anonymized note, and only when you choose Write.";
  }

  renderTrail();
}

function renderTrail() {
  const fromPhone = state.origin !== "web";
  const model = state.sent?.model ?? state.policy?.writerModel ?? "Gemini";
  const findWhere = fromPhone
    ? state.phoneDetector === "android_on_device" ? "On the health worker's phone, with Gemini Nano" : "On the health worker's phone, with built-in rules"
    : deviceAI.ready ? "On this computer, with Gemini Nano and rules" : "On this computer, with built-in rules";
  const steps = [
    { kind: "local", title: "Find identifying details", where: findWhere, status: fromPhone ? "done" : state.trail.find },
    state.sent?.source === InferenceSource.ON_DEVICE
      ? { kind: "local", title: "Write the document", where: "On this computer, with Gemini Nano, because the cloud was unavailable", status: state.trail.write }
      : { kind: "cloud", title: "Write the document", where: `In Google Cloud, with ${model}, from placeholders only. Gemini Nano takes over if the cloud is unavailable`, status: state.trail.write },
    fromPhone
      ? { kind: "local", title: "Put real details back", where: "Not needed: the real names stay on the phone", status: "skipped" }
      : { kind: "local", title: "Put real details back", where: "On this computer", status: state.trail.restore },
  ];
  if (state.trail.shorten) steps.push({ kind: "local", title: "Shorten the document", where: "On this computer, with Gemini Nano", status: state.trail.shorten });
  $("trail").replaceChildren(...steps.map((s) => {
    const li = el("li", { className: s.kind },
      el("span", { className: "step-title", textContent: s.title }),
      el("span", { className: "step-where", textContent: s.where }));
    li.dataset.status = s.status;
    return li;
  }));
}

// ---------- Step 2: write ----------
function updateWriteButton() {
  const reviewing = state.step === "review";
  const needsConfirm = !deviceAI.ready && state.origin === "web";
  const policy = state.policy;
  let hint = "Sends only the anonymized text shown on the right.";
  let allowed = reviewing && policy?.allowCloud;
  if (policy && !policy.allowCloud) hint = "Your clinic's policy doesn't allow writing with cloud AI.";
  else if (needsConfirm && !policy?.allowWithoutDeviceAI) {
    allowed = false;
    hint = "Your clinic requires private AI before anything is sent. Turn on private AI at the top of the page.";
  } else if (needsConfirm && !$("confirm").checked) {
    allowed = false;
    hint = "Confirm above that you checked every name and place.";
  }
  $("write").disabled = !allowed;
  $("write-hint").textContent = reviewing ? hint : "";
}

function explainWriteError(err) {
  const text = `${err?.code ?? ""} ${err?.message ?? err}`;
  if (!navigator.onLine) return "You're offline. Connect to the internet to write with Gemini. Finding details still works offline.";
  if (/high demand|overloaded|unavailable|resource.?exhausted|quota|\b(429|500|503)\b/i.test(text)) {
    return "Gemini is busy right now. Your note stayed on this computer. Try again in a minute.";
  }
  if (/app.?check|attestation|\b403\b/i.test(text)) return "This browser couldn't be verified by App Check. Refresh the page and try again.";
  return "Gemini couldn't write the document. Your note stayed on this computer. Try again.";
}

async function onWrite() {
  $("write-error").textContent = "";
  const active = activeSpans();
  const { text: anonymized, map } = pseudonymize(state.note, active);
  const docType = $("doc-type").value;
  state.trail.write = "active";
  renderTrail();
  busy($("write"), "Gemini is writing from the anonymized note…");
  try {
    const result = await writeDocument(anonymized, docType, $("language").value);
    const restored = reidentify(result.text, map);
    state.output = restored.text;
    state.sent = { chars: anonymized.length, model: result.model, source: result.source };
    state.trail.write = "done";
    state.trail.restore = state.origin === "web" ? "done" : "skipped";
    state.trail.shorten = null;
    $("output").value = restored.text;
    renderWarnings(restored.unknownTokens, restored.text);
    $("shorten").hidden = !deviceAI.ready || state.origin !== "web";
    goTo("document");
    $("doc-title").textContent = DOCUMENTS[docType].label;
    if (result.source === InferenceSource.ON_DEVICE) toast("Gemini in the cloud was busy, so Gemini Nano wrote this on your computer");

    logAudit(state.clinic.code, state.user.uid, {
      docType,
      model: result.model,
      // A phone without Gemini Nano used rules only: record that honestly.
      detector: state.origin === "web" ? state.detector : state.phoneDetector === "android_on_device" ? "android_on_device" : "rules",
      entityCounts: countByType(active),
      manualAdded: state.added.length,
      manualRemoved: state.removed.size,
      charsSent: anonymized.length,
      origin: state.origin,
      inferenceSource: result.source,
    }).catch((err) => console.warn("Audit entry not saved", err));
  } catch (err) {
    console.error(err);
    state.trail.write = "pending";
    renderTrail();
    $("write-error").textContent = explainWriteError(err);
  } finally {
    idle($("write"));
    updateWriteButton();
  }
}

function renderWarnings(unknownTokens, text) {
  const missing = [...text.matchAll(/\[MISSING:([^\]]+)\]/g)].map((m) => m[1].trim());
  const items = [];
  if (missing.length) {
    items.push(el("li", {}, el("strong", { textContent: "Missing information. " }),
      `Gemini marked what the note doesn't say: ${missing.join("; ")}. Fill these in before you use the document.`));
  }
  if (unknownTokens.length) {
    items.push(el("li", {}, el("strong", { textContent: "Check these lines. " }),
      `Gemini used placeholders that weren't in your note (${unknownTokens.join(", ")}).`));
  }
  $("warnings").replaceChildren(...items);
  $("warnings").hidden = !items.length;
}

async function onShorten() {
  state.trail.shorten = "active";
  renderTrail();
  busy($("shorten"), "Gemini Nano is editing on this computer…");
  try {
    const r = await polishPrivately($("output").value, "Make this document shorter and clearer.");
    $("output").value = r.text;
    state.trail.shorten = "done";
    toast("Shortened on this computer");
  } catch (err) {
    console.error(err);
    state.trail.shorten = null;
    toast("Couldn't shorten the document. Try again.");
  } finally {
    idle($("shorten"));
    renderTrail();
  }
}

function newNote() {
  Object.assign(state, {
    note: "", rules: [], model: [], added: [], removed: new Set(), origin: "web", output: null, sent: null,
    trail: { find: "pending", write: "pending", restore: "pending", shorten: null },
  });
  $("note").value = "";
  $("confirm").checked = false;
  goTo("note");
  $("note").focus();
}

// ---------- Field notes and audit ----------
/** "nano-v4-full" -> "Gemini Nano 4 on the phone". */
function phoneDetector(r) {
  if (r.detector !== "android_on_device") return "Built-in rules on the phone";
  const version = /v(\d+)/.exec(r.model ?? "")?.[1];
  return version ? `Gemini Nano ${version} on the phone` : "Gemini Nano on the phone";
}

function renderFieldNotes(rows) {
  $("field-count").hidden = !rows.length;
  $("field-count").textContent = rows.length;
  const list = $("field-list");
  list.replaceChildren();
  if (!rows.length) {
    list.append(el("li", { className: "empty", textContent: `No field notes yet. Health workers send them from the Veil Android app after joining with your clinic code, ${state.clinic?.code ?? ""}.` }));
    return;
  }
  for (const r of rows) {
    const when = r.createdAt?.toDate?.().toLocaleString("en", { dateStyle: "medium", timeStyle: "short" }) ?? "Just now";
    const counts = listCounts(r.entityCounts);
    const open = el("button", { type: "button", className: "secondary small", textContent: "Write a document" });
    open.addEventListener("click", () => {
      Object.assign(state, {
        note: r.text, rules: [], model: [], added: [], removed: new Set(), origin: "android", phoneDetector: r.detector, output: null, sent: null,
        trail: { find: "done", write: "pending", restore: "skipped", shorten: null },
      });
      showView("write");
      showReview();
    });
    const excerpt = r.text.length > 260 ? `${r.text.slice(0, 260)}…` : r.text;
    list.append(el("li", {},
      el("p", { className: "meta", textContent: `Received ${when}. ${phoneDetector(r)} removed ${counts || "nothing"}.` }),
      el("p", { className: "excerpt" }, withTokens(excerpt)),
      open,
    ));
  }
}

const DETECTOR = {
  "rules+on_device": ["Gemini Nano and rules", ""],
  rules: ["Rules, checked by clinician", "rules"],
  android_on_device: ["Phone, Gemini Nano", ""],
};

function renderAudit(rows) {
  const sum = (key) => rows.reduce((a, r) => a + (Number(r[key]) || 0), 0);
  const removed = rows.reduce((a, r) => a + Object.values(r.entityCounts ?? {}).reduce((x, y) => x + y, 0), 0);
  $("audit-summary").replaceChildren(
    ...[
      ["Documents written", formatNumber(rows.length)],
      ["Details removed before sending", formatNumber(removed)],
      ["Characters sent", formatNumber(sum("charsSent"))],
      ["Note text stored", "None"],
    ].map(([k, v]) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v }))),
  );

  const body = $("audit-rows");
  body.replaceChildren();
  if (!rows.length) {
    body.append(el("tr", {}, el("td", { colSpan: 6, className: "empty", textContent: "Nothing written yet. Each time you write a document, an entry appears here." })));
    return;
  }
  for (const r of rows) {
    const [detectorText, detectorClass] = DETECTOR[r.detector] ?? [r.detector, ""];
    body.append(el("tr", {},
      el("td", { textContent: r.createdAt?.toDate?.().toLocaleString("en", { dateStyle: "medium", timeStyle: "short" }) ?? "Just now" }),
      el("td", { textContent: DOCUMENTS[r.docType]?.label ?? r.docType }),
      el("td", { textContent: listCounts(r.entityCounts) || "None found" }),
      el("td", {}, el("span", { className: `detector ${detectorClass}`, textContent: detectorText })),
      el("td", { textContent: r.model }),
      el("td", { className: "num", textContent: formatNumber(r.charsSent ?? 0) }),
    ));
  }
}

// ---------- Start ----------
async function start() {
  const [user, policy] = await Promise.all([signedInUser(), loadPolicy()]);
  state.user = user;
  state.policy = policy;
  createModels(policy);

  for (const [value, doc] of Object.entries(DOCUMENTS)) $("doc-type").append(el("option", { value, textContent: doc.label }));
  checkDeviceAI().then((availability) => setDevice(availability in DEVICE_TEXT ? availability : "unavailable"));

  $("device-on").addEventListener("click", onDeviceOn);
  $("device-help").addEventListener("click", () => $("ai-help").showModal());
  $("demo").addEventListener("click", onDemo);
  $("create-form").addEventListener("submit", onCreate);
  $("join-form").addEventListener("submit", onJoin);
  $("sample").addEventListener("click", () => {
    $("note").value = SAMPLE;
    $("find-hint").textContent = "Runs on this computer. Nothing is sent.";
    $("find").focus();
  });
  $("note").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) findDetails();
  });
  $("find").addEventListener("click", findDetails);
  $("review").addEventListener("click", (e) => toggleMark(e.target));
  $("review").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleMark(e.target);
    }
  });
  $("hide").addEventListener("click", hideSelection);
  $("edit").addEventListener("click", editNote);
  $("back-review").addEventListener("click", () => goTo("review"));
  $("confirm").addEventListener("change", updateWriteButton);
  $("doc-type").addEventListener("change", () => ($("lang-wrap").hidden = $("doc-type").value !== "patient"));
  $("write").addEventListener("click", onWrite);
  $("copy").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("output").value);
    toast("Document copied");
  });
  $("clinic-code-chip").addEventListener("click", async () => {
    await navigator.clipboard.writeText(state.clinic.code);
    toast("Clinic code copied");
  });
  $("shorten").addEventListener("click", onShorten);
  $("switch-clinic").addEventListener("click", () => {
    localStorage.removeItem("veil.clinic");
    location.reload(); // stops this clinic's live listeners and opens the start screen
  });
  $("new-note").addEventListener("click", newNote);
  for (const b of $("stepper").querySelectorAll("button")) {
    b.addEventListener("click", () => (b.dataset.goto === "note" ? editNote() : goTo(b.dataset.goto)));
  }
  for (const b of $("tabs").querySelectorAll("button")) b.addEventListener("click", () => showView(b.dataset.tab));

  const saved = localStorage.getItem("veil.clinic");
  if (!(saved && (await openClinic(saved)))) showView("setup");
}

start().catch((err) => {
  console.error(err);
  $("loading").hidden = true;
  $("fatal").hidden = false;
});
