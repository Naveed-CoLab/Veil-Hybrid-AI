// Run: npm test   (inside web/)
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectWithRules } from "../src/veil/rules.js";
import { combine, spanKey } from "../src/veil/spans.js";
import { pseudonymize, reidentify, missingTokens } from "../src/veil/pseudonymize.js";

const note = "Patient: Amina Khan\nMRN: 00482913\nSeen 12/03/2026. Amina has asthma. Mrs Khan's daughter Sana called from 0300-1234567. Review with Dr Farooq on 4 April 2026.";

test("rules find labelled names, titled names, IDs, dates and phones", () => {
  const found = detectWithRules(note).map((s) => `${s.type}:${s.text}`);
  for (const want of ["NAME:Amina Khan", "ID:00482913", "DATE:12/03/2026", "PHONE:0300-1234567", "NAME:Farooq", "DATE:4 April 2026"]) {
    assert.ok(found.includes(want), `missing ${want} in ${found}`);
  }
});

test("name parts share one token and the token map round-trips", () => {
  const spans = combine(note, { rules: detectWithRules(note), model: [{ text: "Sana", type: "NAME" }] });
  const { text, map } = pseudonymize(note, spans);
  assert.ok(!/Amina|Khan|Sana|Farooq|00482913|1234567/.test(text), text);
  assert.equal(text.match(/\[PERSON_1\]/g).length, 3, text); // "Amina Khan", "Amina", "Khan"
  assert.equal(map["[PERSON_1]"], "Amina Khan");
  const reply = "Dear Dr [PERSON_3],\nI am referring [PERSON_1] ([ID_1]), seen on [DATE_1].";
  const back = reidentify(reply, map);
  assert.match(back.text, /referring Amina Khan \(00482913\), seen on 12\/03\/2026/);
  assert.deepEqual(back.unknownTokens, []);
});

test("tokens the cloud invents are reported, not guessed", () => {
  const { map } = pseudonymize("Amina Khan", [{ start: 0, end: 10, type: "NAME", text: "Amina Khan" }]);
  const back = reidentify("Hello [PERSON_1] and [PERSON_9]", map);
  assert.equal(back.text, "Hello Amina Khan and [PERSON_9]");
  assert.deepEqual(back.unknownTokens, ["[PERSON_9]"]);
  assert.deepEqual(missingTokens("nothing here", map), ["[PERSON_1]"]);
});

test("clinician can remove a false positive everywhere", () => {
  const text = "Dr Parkinson reviewed tremor. Dr Parkinson will call.";
  const rules = detectWithRules(text);
  const removed = new Set([spanKey({ type: "NAME", text: "Parkinson" })]);
  assert.equal(combine(text, { rules, removed }).length, 0);
});

test("clinical numbers are not removed", () => {
  const spans = detectWithRules("BP 142/94, HbA1c 8.9%, Metformin 500 mg, Sats 88%, temp 39.2 C, PHQ-9 16, a 54-year-old");
  assert.deepEqual(spans, []);
});
