// Generates synthetic clinical notes with labelled identifiers for evaluation.
// Every person, number and place is invented. Deterministic (seeded), so results
// are reproducible: `node eval/generate-notes.mjs` rewrites eval/notes.json.

import { writeFileSync } from "node:fs";

let seed = 20261124;
const rand = () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const digits = (n) => Array.from({ length: n }, () => Math.floor(rand() * 10)).join("");

const FIRST = ["Amina", "Bilal", "Maria", "Wei", "Oluwaseun", "Priya", "Daniel", "Fatima", "Kwame", "Sofia", "Hana", "Yusuf", "Elena", "Tariq", "Grace", "Rahul", "Zainab", "Lucas", "Mei", "Imran", "Nadia", "Samuel", "Ayesha", "Diego"];
const LAST = ["Khan", "Ahmed", "Gonzalez", "Chen", "Adeyemi", "Raman", "Okafor", "Siddiqui", "Mensah", "Rossi", "Sato", "Qureshi", "Novak", "Malik", "Osei", "Sharma", "Hussain", "Ferreira", "Lin", "Baig", "Petrova", "Abiola", "Javed", "Moreno"];
const DOCTOR_LAST = ["Farooq", "Lindqvist", "Okoye", "Haddad", "Brennan", "Iqbal", "Tanaka", "Mwangi"];
const TOWNS = ["Gulshan-e-Iqbal", "North Nazimabad", "Clifton", "Riverside", "Elm Park", "Saddar", "Westbrook", "Model Town"];
const STREETS = ["Willow", "Station", "Mill", "Garden", "Canal", "Church"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const person = () => ({ first: pick(FIRST), last: pick(LAST) });
const date = () => {
  const d = 1 + Math.floor(rand() * 28), m = 1 + Math.floor(rand() * 12);
  return pick([
    `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/2026`,
    `${d} ${MONTHS[m - 1]} 2026`,
    `${MONTHS[m - 1]} ${d}, 2026`,
    `2026-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
  ]);
};
const phone = () => pick([`0300-${digits(7)}`, `+92 321 ${digits(7)}`, `(021) ${digits(4)}-${digits(4)}`, `+44 7700 ${digits(6)}`]);
const mrn = () => pick([`MRN: ${digits(8)}`, `MRN ${digits(7)}`, `Hospital No. ${digits(6)}`]);
const address = () => pick([`House No. ${1 + Math.floor(rand() * 400)}, Street ${1 + Math.floor(rand() * 30)}`, `${10 + Math.floor(rand() * 900)} ${pick(STREETS)} Road`]);

// {P} patient full, {PF} patient first, {PL} patient last, {R} relative full, {RF} relative first,
// {D} doctor last name (written after "Dr"), {DATE}/{DATE2}, {PHONE}, {MRN}, {ADDR}, {TOWN}, {AGE90}, {EMAIL}
const TEMPLATES = [
  "Patient: {P}\n{MRN}\nSeen on {DATE}. {PF} is a 54-year-old with type 2 diabetes on Metformin 500 mg twice daily. HbA1c 8.9%. Feet examined, no ulcers. Daughter {RF} helps with medicines. Plan: add Sitagliptin, review in 3 months. Contact {PHONE}.",
  "{PF} {PL}, 34F, admitted {DATE} with fever and productive cough for 5 days. CXR: right lower lobe consolidation. Started Amoxicillin-clavulanate. Husband {R} at bedside. Discharged {DATE2}. Follow up with Dr {D} in chest clinic in 6 weeks. Father has Parkinson's disease.",
  "Antenatal visit {DATE}. {P} (G2P1), 28 weeks. BP 142/94, trace protein. Lives at {ADDR}, {TOWN}. Emergency contact: {R}, {PHONE}. Refer to Dr {D} for pre-eclampsia assessment.",
  "Referral from Dr {D}: {PF} {PL} presents with chest pain on exertion for 2 weeks, relieved by rest. ECG shows ST depression in V4-V6. Troponin negative x2. Known hypertension on Amlodipine. Please assess for angina. {MRN}.",
  "Home visit {DATE}. {P}, {AGE90} years old, lives alone in {TOWN}. Fall at home, left hip pain, unable to bear weight. Son {RF} called ambulance. X-ray: neck of femur fracture. Email for updates: {EMAIL}.",
  "Child: {PF} {PL}, 4 years. Mother - {RF}. Fever 39.2 C for 2 days, rash on trunk, drinking well. No neck stiffness. Likely viral exanthem. Paracetamol as needed. Return if worse. Phone {PHONE}.",
  "COPD exacerbation. {P} reports increased breathlessness since {DATE}. Sats 88% on air. Started prednisolone 40 mg for 5 days and doxycycline. Inhaler technique reviewed by Nurse {RF}. Lives at {ADDR}. {MRN}.",
  "Mental health review {DATE}. {PF} reports low mood for 6 weeks after losing his job at the factory. PHQ-9 score 16. No suicidal thoughts. Wife {R} supportive. Started sertraline 50 mg. Review with Dr {D} in 2 weeks.",
  "Wound check. {P} (DOB {DATE}) post appendectomy day 7. Wound clean and dry, sutures removed. {PF} asked about returning to work on {DATE2}. Advised light duties. {MRN}.",
  "Dr {D} reviewed {PF} {PL} today ({DATE}) for Down syndrome annual health check. Thyroid function normal. Hearing test due. Carer: {R}, {PHONE}, {EMAIL}.",
];

function fill(template) {
  const p = person(), r = { first: pick(FIRST), last: p.last }, doc = pick(DOCTOR_LAST);
  const values = {
    P: [`${p.first} ${p.last}`, "NAME"], PF: [p.first, "NAME"], PL: [p.last, "NAME"],
    R: [`${r.first} ${r.last}`, "NAME"], RF: [r.first, "NAME"], D: [doc, "NAME"],
    DATE: [date(), "DATE"], DATE2: [date(), "DATE"], PHONE: [phone(), "PHONE"],
    MRN: [mrn(), "ID"], ADDR: [address(), "ADDRESS"], TOWN: [pick(TOWNS), "ADDRESS"],
    AGE90: [String(90 + Math.floor(rand() * 10)), "AGE"],
    EMAIL: [`${r.first.toLowerCase()}.${r.last.toLowerCase()}${digits(2)}@mailbox.example`, "EMAIL"],
  };
  let text = "";
  const entities = [];
  let i = 0;
  for (const m of template.matchAll(/\{(\w+)\}/g)) {
    text += template.slice(i, m.index);
    const [value, type] = values[m[1]];
    // For "MRN: 1234", only the number is the identifier.
    const idValue = type === "ID" ? value.replace(/^\D+/, "") : value;
    const start = text.length + (value.length - idValue.length);
    text += value;
    entities.push({ start, end: start + idValue.length, type, text: idValue });
    i = m.index + m[0].length;
  }
  text += template.slice(i);
  return { text, entities };
}

const notes = Array.from({ length: 30 }, (_, n) => ({ id: n + 1, ...fill(TEMPLATES[n % TEMPLATES.length]) }));
writeFileSync(new URL("./notes.json", import.meta.url), JSON.stringify(notes, null, 2) + "\n");
console.log(`Wrote ${notes.length} notes with ${notes.reduce((a, n) => a + n.entities.length, 0)} labelled identifiers.`);
