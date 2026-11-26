// Combines identifier spans from rules, the on-device model and the clinician's
// own review into one clean, non-overlapping list.

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every occurrence of `phrase` in `text`, on word boundaries. */
export function findAll(text, phrase, { ignoreCase = false } = {}) {
  const trimmed = phrase.trim();
  if (trimmed.length < 2) return [];
  const re = new RegExp(`(?<![\\w])${escapeRegex(trimmed)}(?![\\w])`, ignoreCase ? "gi" : "g");
  return [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length, text: m[0] }));
}

/** Turns {text, type} items (from the model or the clinician) into spans. */
export function locate(text, items, source) {
  const spans = [];
  for (const item of items) {
    for (const hit of findAll(text, item.text, { ignoreCase: item.type === "NAME" })) {
      spans.push({ ...hit, type: item.type, source });
    }
  }
  return spans;
}

/**
 * Once "Amina Khan" is known to be a name, "Amina" and "Mrs Khan" elsewhere in
 * the note are the same person. Finds those parts so nothing slips through.
 */
export function propagateNames(text, spans) {
  const extra = [];
  const fullNames = new Set(spans.filter((s) => s.type === "NAME").map((s) => s.text));
  for (const name of fullNames) {
    extra.push(...locate(text, [{ text: name, type: "NAME" }], "propagated"));
    for (const part of name.split(/\s+/)) {
      if (part.length >= 3 && /^[A-Z]/.test(part)) {
        extra.push(...locate(text, [{ text: part, type: "NAME" }], "propagated"));
      }
    }
  }
  return spans.concat(extra);
}

/** Sorts spans and resolves overlaps, preferring the longer span. */
export function merge(spans) {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const out = [];
  for (const span of sorted) {
    const last = out[out.length - 1];
    if (last && span.start < last.end) {
      if (span.end - span.start > last.end - last.start) out[out.length - 1] = span;
      continue;
    }
    out.push(span);
  }
  return out;
}

/** Full pipeline: rules + model + clinician additions, minus clinician removals. */
export function combine(text, { rules = [], model = [], added = [], removed = new Set() }) {
  let spans = rules.concat(locate(text, model, "on_device"), locate(text, added, "clinician"));
  spans = propagateNames(text, spans.filter((s) => !removed.has(spanKey(s))));
  return merge(spans).filter((s) => !removed.has(spanKey(s)));
}

export const spanKey = (s) => `${s.type}:${s.text.toLowerCase()}`;

export function countByType(spans) {
  const counts = {};
  for (const s of spans) counts[s.type] = (counts[s.type] ?? 0) + 1;
  return counts;
}
