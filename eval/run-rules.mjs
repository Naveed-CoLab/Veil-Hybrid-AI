// Rules-only baseline, runnable anywhere: `node eval/run-rules.mjs`.
// The rules + Gemini Nano score needs Chrome: open /eval.html in the web app.
import { readFileSync } from "node:fs";
import { detectWithRules } from "../web/src/veil/rules.js";
import { combine } from "../web/src/veil/spans.js";
import { scoreNote, summarize, toMarkdown } from "./score.js";

const notes = JSON.parse(readFileSync(new URL("./notes.json", import.meta.url)));
const results = notes.map((n) => scoreNote(n, combine(n.text, { rules: detectWithRules(n.text) })));
console.log(toMarkdown("Rules only", summarize(results)));
