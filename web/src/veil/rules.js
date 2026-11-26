// Veil rule-based detectors. Pure JavaScript, no network, no model.
//
// Rules are precise for structured identifiers (dates, phone numbers, emails,
// record numbers) and for names that follow a title or a label. Free-text names
// and places are hard for rules, which is why Veil adds Gemini Nano on the
// device (see model.js). The evaluation in /eval measures both.
//
// Entity types follow the spirit of the HIPAA Safe Harbor identifier list.

export const TYPES = ["NAME", "DATE", "AGE", "PHONE", "EMAIL", "ID", "ADDRESS", "URL"];

const MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
// Apostrophes only inside names (O'Brien, D'Souza), never a possessive "'s".
const CAP_WORD = "[A-Z][a-z]+(?:['’][A-Z][a-z]+)?(?:-[A-Z][a-z]+)?";
const NAME = `${CAP_WORD}(?:\\s+${CAP_WORD}){0,3}`;

// Each rule: type, regex (global), and optionally which capture group is the identifier.
const RULES = [
  { type: "EMAIL", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  { type: "URL", re: /\bhttps?:\/\/[^\s)]+|\bwww\.[^\s)]+/g },

  // Labelled record numbers: "MRN: 00482913", "Insurance ID AB-99812", "CNIC 42101-1234567-1".
  {
    type: "ID",
    re: /\b(?:MRN|MR#|Hospital\s+No\.?|Patient\s+ID|Record\s+No\.?|Reg(?:istration)?\s+No\.?|CNIC|NIC|SSN|NHS\s+(?:No\.?|Number)|Insurance(?:\s+(?:No\.?|ID|Number))?|Policy\s+(?:No\.?|Number)|Passport(?:\s+No\.?)?)\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{3,})/gi,
    group: 1,
  },
  // Unlabelled national ID / SSN shapes.
  { type: "ID", re: /\b\d{5}-\d{7}-\d\b|\b\d{3}-\d{2}-\d{4}\b/g },

  // Dates. A year on its own is kept (allowed under Safe Harbor).
  { type: "DATE", re: /\b\d{4}-\d{2}-\d{2}\b/g },
  { type: "DATE", re: /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g },
  { type: "DATE", re: new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\.?(?:,?\\s+\\d{4})?\\b`, "g") },
  { type: "DATE", re: new RegExp(`\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`, "g") },

  // Ages over 89 must be removed; younger ages are kept because they matter clinically.
  { type: "AGE", re: /\b(?:9\d|1[01]\d)(?=[\s-]*(?:years?|yrs?|y\/o|yo)\b)/gi },
  { type: "AGE", re: /\b(?:aged?|age:)\s*(9\d|1[01]\d)\b/gi, group: 1 },

  // Phone numbers: international or local, with spaces, dashes or brackets.
  // International (+country code, 8-15 digits with spaces or dashes), bracketed area codes,
  // local numbers starting with 0, and grouped digits like 555-123-4567.
  { type: "PHONE", re: /\+\d{1,3}(?:[\s-]?\d){7,13}\b/g },
  { type: "PHONE", re: /\(\d{2,5}\)\s?\d{3,4}[\s-]?\d{3,4}\b/g },
  { type: "PHONE", re: /\b0\d{2,4}[\s-]?\d{6,8}\b/g },
  { type: "PHONE", re: /\b\d{3}[\s-]\d{3}[\s-]\d{4}\b/g },

  // Street addresses and house numbers.
  {
    type: "ADDRESS",
    re: /\b(?:House|Flat|Apt\.?|Apartment|Plot)\s*(?:No\.?|#)?\s*\d+[A-Z]?(?:,\s*(?:Street|St\.?|Road|Rd\.?|Block|Sector|Lane)\s*\d+[A-Z]?)?/gi,
  },
  {
    type: "ADDRESS",
    re: new RegExp(`\\b\\d{1,5}\\s+(?:${CAP_WORD}\\s+){1,3}(?:Street|St\\.?|Road|Rd\\.?|Avenue|Ave\\.?|Lane|Ln\\.?|Boulevard|Blvd\\.?|Drive|Way|Close|Court|Crescent)\\b`, "g"),
  },

  // Names after a title: "Mrs. Amina Khan", "Dr Farid Siddiqui". The title is kept.
  { type: "NAME", re: new RegExp(`\\b(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Sister|Nurse)\\.?\\s+(${NAME})`, "g"), group: 1 },

  // Names after a label: "Patient: Amina Khan", "Mother - Rubina", "NOK: Tariq Khan".
  {
    type: "NAME",
    re: new RegExp(
      `\\b(?:Patient|Pt|Name|Mother|Father|Husband|Wife|Son|Daughter|Brother|Sister|Guardian|Carer|Caregiver|Next of kin|NOK|Emergency contact|Referred by|Seen by|GP)\\s*(?:name)?\\s*[:\\-–]\\s*(${NAME})`,
      "g",
    ),
    group: 1,
  },
];

// Words that look like names after a label but aren't.
const NOT_NAMES = new Set([
  "Patient", "The", "Male", "Female", "Unknown", "None", "Not", "No", "Yes", "Self", "Pain", "History",
]);

export function detectWithRules(text) {
  const spans = [];
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    for (const m of text.matchAll(rule.re)) {
      let value = m[0];
      let start = m.index;
      if (rule.group) {
        value = m[rule.group];
        if (!value) continue;
        start = m.index + m[0].lastIndexOf(value); // the captured value ends every pattern
      }
      if (rule.type === "NAME" && NOT_NAMES.has(value.split(/\s+/)[0])) continue;
      if (rule.type === "PHONE" && value.replace(/\D/g, "").length < 7) continue;
      spans.push({ start, end: start + value.length, type: rule.type, text: value, source: "rules" });
    }
  }
  return spans;
}
