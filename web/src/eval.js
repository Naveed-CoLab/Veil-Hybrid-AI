// In-browser evaluation of Veil's detectors on the synthetic notes in /eval.
// "Rules and Gemini Nano" uses the same ONLY_ON_DEVICE model as the app.
import "./styles.css";
import notes from "../../eval/notes.json";
import { scoreNote, summarize, toMarkdown } from "../../eval/score.js";
import { loadPolicy } from "./firebase.js";
import { createModels, turnOnDeviceAI, detectOnDevice, deviceAI } from "./ai.js";
import { detectWithRules } from "./veil/rules.js";
import { combine } from "./veil/spans.js";

const $ = (id) => document.getElementById(id);
const runs = []; // { label, summary, note }
const TYPE_NAMES = { NAME: "Names", ADDRESS: "Places", DATE: "Dates", ID: "Record numbers", PHONE: "Phone numbers", EMAIL: "Emails", AGE: "Ages over 89", URL: "Links" };
const pct = (x) => `${(x * 100).toFixed(1)}%`;

function render() {
  $("results").hidden = false;
  $("results-head").replaceChildren(
    Object.assign(document.createElement("th"), { scope: "col", textContent: "Identifier type" }),
    ...runs.map((r) => Object.assign(document.createElement("th"), { scope: "col", className: "num", textContent: r.label })),
  );
  const types = Object.keys(runs[0].summary.perType).sort((a, b) => runs[0].summary.perType[b].total - runs[0].summary.perType[a].total);
  const row = (label, cells, strong = false) => {
    const tr = document.createElement("tr");
    if (strong) tr.className = "total";
    tr.append(Object.assign(document.createElement("th"), { scope: "row", textContent: label }));
    for (const c of cells) tr.append(Object.assign(document.createElement("td"), { className: "num", textContent: c }));
    return tr;
  };
  $("results-body").replaceChildren(
    ...types.map((t) => row(TYPE_NAMES[t] ?? t, runs.map((r) => {
      const v = r.summary.perType[t];
      return `${v.caught} / ${v.total}  (${pct(v.caught / v.total)})`;
    }))),
    row("All identifiers caught", runs.map((r) => `${r.summary.caught} / ${r.summary.total}  (${pct(r.summary.recall)})`), true),
    row("Left in the text", runs.map((r) => String(r.summary.leaked)), true),
    row("Precision", runs.map((r) => pct(r.summary.precision))),
    row("Time", runs.map((r) => r.note)),
  );
  $("out").textContent = runs.map((r) => `${toMarkdown(r.label, r.summary)}\n\n${r.note}`).join("\n\n");
  $("copy").hidden = false;
}

function addRun(label, summary, note) {
  const i = runs.findIndex((r) => r.label === label);
  if (i >= 0) runs[i] = { label, summary, note };
  else runs.push({ label, summary, note });
  render();
}

$("run-rules").addEventListener("click", () => {
  const t0 = performance.now();
  const results = notes.map((n) => scoreNote(n, combine(n.text, { rules: detectWithRules(n.text) })));
  addRun("Built-in rules", summarize(results), `${Math.round(performance.now() - t0)} ms for ${notes.length} notes`);
});

$("run-model").addEventListener("click", async () => {
  $("run-model").disabled = true;
  createModels(await loadPolicy());
  $("status").textContent = "Preparing Gemini Nano…";
  if (!(await turnOnDeviceAI((p) => ($("status").textContent = `Downloading Gemini Nano: ${Math.round(p * 100)}%`)))) {
    $("status").textContent = deviceAI.supported ? "Gemini Nano isn't available yet in this browser." : "Needs Chrome on a desktop computer.";
    $("run-model").disabled = false;
    return;
  }
  const results = [];
  let ms = 0;
  for (const [i, n] of notes.entries()) {
    $("status").textContent = `Gemini Nano is reading note ${i + 1} of ${notes.length}…`;
    const t0 = performance.now();
    const { items } = await detectOnDevice(n.text);
    ms += performance.now() - t0;
    results.push(scoreNote(n, combine(n.text, { rules: detectWithRules(n.text), model: items })));
  }
  $("status").textContent = "Done.";
  addRun("Rules and Gemini Nano", summarize(results), `${(ms / notes.length / 1000).toFixed(2)} s per note on this computer`);
  $("run-model").disabled = false;
});

$("copy").addEventListener("click", () => navigator.clipboard.writeText($("out").textContent));
