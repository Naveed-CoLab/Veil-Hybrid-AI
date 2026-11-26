// Replaces identifiers with consistent tokens, and puts them back afterwards.
//
//   "Amina Khan ... Mrs Khan ... Amina"  ->  "[PERSON_1] ... Mrs [PERSON_1] ... [PERSON_1]"
//
// The token map never leaves this device. The cloud only ever sees tokens.

const LABEL = {
  NAME: "PERSON",
  DATE: "DATE",
  AGE: "AGE",
  PHONE: "PHONE",
  EMAIL: "EMAIL",
  ID: "ID",
  ADDRESS: "ADDRESS",
  URL: "URL",
};

export const TOKEN_RE = /\[(PERSON|DATE|AGE|PHONE|EMAIL|ID|ADDRESS|URL)_(\d+)\]/g;

const normalize = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * @param {string} text
 * @param {Array<{start:number,end:number,type:string,text:string}>} spans  merged, non-overlapping
 * @returns {{ text: string, map: Record<string,string> }}
 */
export function pseudonymize(text, spans) {
  const counters = {};
  const keyToToken = new Map();
  const map = {};

  // Group name parts with the longest full name they belong to, so
  // "Amina", "Khan" and "Amina Khan" share one token.
  const fullNames = spans
    .filter((s) => s.type === "NAME" && /\s/.test(s.text.trim()))
    .map((s) => s.text.trim())
    .sort((a, b) => b.length - a.length);

  const personOf = (name) => {
    const n = normalize(name);
    const full = fullNames.find((f) => normalize(f) === n || normalize(f).split(" ").includes(n));
    return full ?? name;
  };

  let out = "";
  let cursor = 0;
  for (const span of spans) {
    const canonical = span.type === "NAME" ? personOf(span.text) : span.text;
    const key = `${span.type}:${normalize(canonical)}`;
    let token = keyToToken.get(key);
    if (!token) {
      const label = LABEL[span.type] ?? "ID";
      counters[label] = (counters[label] ?? 0) + 1;
      token = `[${label}_${counters[label]}]`;
      keyToToken.set(key, token);
      map[token] = canonical;
    }
    out += text.slice(cursor, span.start) + token;
    cursor = span.end;
  }
  out += text.slice(cursor);
  return { text: out, map };
}

/**
 * Puts the real values back, on this device.
 * Reports tokens the cloud model made up, so the clinician can check them.
 */
export function reidentify(text, map) {
  const unknown = new Set();
  const restored = text.replace(TOKEN_RE, (token) => {
    if (token in map) return map[token];
    unknown.add(token);
    return token;
  });
  return { text: restored, unknownTokens: [...unknown] };
}

/** Tokens that were sent but are missing from the reply (not an error, just useful to know). */
export function missingTokens(reply, map) {
  return Object.keys(map).filter((t) => !reply.includes(t));
}
