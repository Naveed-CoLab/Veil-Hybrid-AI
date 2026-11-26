// Scoring shared by the Node runner and the in-browser eval page.
import { pseudonymize } from "../web/src/veil/pseudonymize.js";

/**
 * caught: every character of the gold identifier is inside some detected span.
 * leaked: the identifier's exact text still appears in the de-identified output.
 */
export function scoreNote(note, spans) {
  const covered = new Uint8Array(note.text.length);
  for (const s of spans) covered.fill(1, s.start, s.end);
  const { text: out } = pseudonymize(note.text, spans);
  const perType = {};
  let caught = 0, leaked = 0;
  for (const g of note.entities) {
    const t = (perType[g.type] ??= { total: 0, caught: 0 });
    t.total++;
    let ok = true;
    for (let i = g.start; i < g.end; i++) if (!covered[i]) { ok = false; break; }
    if (ok) { caught++; t.caught++; }
    if (new RegExp(`(?<![\\w])${g.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`).test(out)) leaked++;
  }
  const truePos = spans.filter((s) => note.entities.some((g) => s.start < g.end && g.start < s.end)).length;
  return { total: note.entities.length, caught, leaked, detected: spans.length, truePos, perType };
}

export function summarize(results) {
  const sum = (k) => results.reduce((a, r) => a + r[k], 0);
  const perType = {};
  for (const r of results) for (const [t, v] of Object.entries(r.perType)) {
    const p = (perType[t] ??= { total: 0, caught: 0 });
    p.total += v.total; p.caught += v.caught;
  }
  const total = sum("total"), caught = sum("caught"), detected = sum("detected"), truePos = sum("truePos");
  return {
    notes: results.length, total, caught, leaked: sum("leaked"),
    recall: total ? caught / total : 0,
    precision: detected ? truePos / detected : 0,
    perType,
  };
}

export function toMarkdown(label, s) {
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const rows = Object.entries(s.perType).sort().map(([t, v]) => `| ${t} | ${v.caught}/${v.total} | ${pct(v.caught / v.total)} |`);
  return [
    `### ${label}`,
    `${s.notes} notes, ${s.total} identifiers. Caught ${s.caught} (${pct(s.recall)}), precision ${pct(s.precision)}, **left in the text: ${s.leaked}**.`,
    "",
    "| Type | Caught | Recall |", "|---|---|---|", ...rows,
  ].join("\n");
}
