// Veil hybrid AI (web), built on Firebase AI Logic hybrid inference.
//
// The inference mode follows the sensitivity of the data:
//
//  Step                         Data                     Mode              Model
//  ---------------------------  -----------------------  ----------------  -----------------------
//  Find identifying details     raw note (identifiable)  ONLY_ON_DEVICE    Gemini Nano in Chrome
//  Write the document           anonymized note          PREFER_IN_CLOUD   writer_model (Remote Config),
//                                                                          Gemini Nano if the cloud is busy or offline
//  Polish the final document    re-identified document   ONLY_ON_DEVICE    Gemini Nano in Chrome
//
// Identifiable text is only ever given to ONLY_ON_DEVICE models, which cannot
// fall back to the cloud. Only the anonymized note may go to the cloud, so the
// writer can safely fall back in either direction. Every response reports
// `inferenceSource`, and the app shows it.

import { getGenerativeModel, InferenceMode, InferenceSource } from "firebase/ai";
import { ai } from "./firebase.js";
import { TYPES } from "./veil/rules.js";

const ENGLISH = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
};

const IDENTIFIER_SCHEMA = {
  type: "object",
  properties: {
    identifiers: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string", description: "Copied exactly as written in the note" },
          type: { type: "string", enum: TYPES },
        },
        required: ["text", "type"],
      },
    },
  },
  required: ["identifiers"],
};

const DETECT_PROMPT = `Find every detail in this clinical note that could identify a person.
Include: names of patients, relatives, carers and staff (NAME); towns, neighbourhoods,
streets, buildings and other places smaller than a country (ADDRESS); dates (DATE);
ages over 89 (AGE); phone numbers (PHONE); emails (EMAIL); record, ID and insurance
numbers (ID); web links (URL).
Do NOT include medicines, diseases (even named ones like Parkinson's disease or Down
syndrome), body parts, tests, doses or measurements.
Copy each detail exactly as it is written. If there are none, return an empty list.
Note:
`;

const SYSTEM_INSTRUCTION = `You are a clinical documentation assistant.
The note was de-identified on the clinician's own device. Placeholders such as [PERSON_1],
[DATE_2], [ID_1], [PHONE_1] and [ADDRESS_1] stand for removed details.
Rules:
- Copy placeholders exactly where they are needed. Never guess, describe or replace what a placeholder stands for.
- Use only facts written in the note. Do not add diagnoses, tests, medicines or doses that are not in the note.
- If something the document normally needs is missing, write [MISSING: what is missing].
- Write plain text without Markdown symbols.`;

export const DOCUMENTS = {
  referral: {
    label: "Referral letter",
    prompt: "Write a referral letter from the treating clinician to a specialist: reason for referral, relevant history, findings and tests, current medicines, and the specific question for the specialist.",
  },
  discharge: {
    label: "Discharge summary",
    prompt: "Write a discharge summary with these headings: Diagnosis, Presenting complaint, Course, Medicines on discharge, Follow-up, Advice given.",
  },
  soap: {
    label: "SOAP note",
    prompt: "Rewrite this as a clear SOAP note with the headings Subjective, Objective, Assessment and Plan. Keep every clinical detail.",
  },
  patient: {
    label: "Explanation for the patient",
    prompt: "Write a short, warm explanation for the patient in plain {language}, written in the usual script for {language} (for example, Urdu in Urdu script), for a reading age of about 11: what was found, what the plan is, and when to get help urgently.",
  },
};

let models = null;

export const deviceAI = {
  supported: typeof self !== "undefined" && "LanguageModel" in self,
  ready: false,
};

export function createModels(config) {
  models = {
    detector: getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_ON_DEVICE,
      onDeviceParams: { createOptions: ENGLISH, promptOptions: { responseConstraint: IDENTIFIER_SCHEMA } },
    }),
    // Hybrid fallback: the cloud model writes; if it is overloaded or the computer is
    // offline, Gemini Nano writes from the same anonymized note on this computer.
    writer: getGenerativeModel(ai, {
      mode: InferenceMode.PREFER_IN_CLOUD,
      inCloudParams: { model: config.writerModel, systemInstruction: SYSTEM_INSTRUCTION },
      onDeviceParams: { createOptions: ENGLISH },
    }),
    polisher: getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_ON_DEVICE,
      onDeviceParams: { createOptions: ENGLISH },
    }),
  };
  models.writerModel = config.writerModel;
  return models;
}

/**
 * Reports whether Chrome's built-in model can run here, without downloading
 * or running anything: "available", "downloadable", "downloading" or "unavailable".
 */
export async function checkDeviceAI() {
  if (!deviceAI.supported) return "unavailable";
  try {
    return await self.LanguageModel.availability(ENGLISH);
  } catch {
    return "unavailable";
  }
}

/** Must be called from a user click (Chrome requirement). */
export async function turnOnDeviceAI(onProgress) {
  if (!deviceAI.supported) return false;
  try {
    await models.detector.initializeDeviceModel(onProgress);
    await models.polisher.initializeDeviceModel();
    await models.writer.initializeDeviceModel();
    deviceAI.ready = true;
  } catch (err) {
    console.warn("On-device model unavailable", err);
    deviceAI.ready = false;
  }
  return deviceAI.ready;
}

/** Splits long notes into paragraph chunks the on-device model handles well. */
function chunks(text, max = 2000) {
  const parts = [];
  let current = "";
  for (const para of text.split(/(\n+)/)) {
    if ((current + para).length > max && current) {
      parts.push(current);
      current = "";
    }
    current += para;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

/**
 * Keeps the model's answers to the policy, whatever it returns:
 * - ages are only identifying from 90 up (Safe Harbor); "54-year-old" stays, it matters clinically
 * - labels are not identifiers: "MRN: 00482913" hides only "00482913"
 */
export function cleanDetail(raw, type) {
  let text = raw.trim();
  if (type === "AGE") {
    const n = parseInt((text.match(/\d+/) ?? [])[0], 10);
    if (!(n >= 90)) return null;
  }
  if (type === "ID" || type === "PHONE" || type === "EMAIL") {
    text = text.replace(/^[A-Za-z][A-Za-z .#]{0,20}[:#]\s*/, "");
  }
  return text.length >= 2 ? text : null;
}

/** On-device only. The raw note never leaves this computer. */
export async function detectOnDevice(text) {
  if (!deviceAI.ready) return { items: [], source: null };
  const items = [];
  let source = null;
  for (const chunk of chunks(text)) {
    const result = await models.detector.generateContent(DETECT_PROMPT + chunk);
    source = result.response.inferenceSource;
    try {
      const data = JSON.parse(result.response.text());
      for (const item of data.identifiers ?? []) {
        if (!TYPES.includes(item.type) || typeof item.text !== "string") continue;
        const text = cleanDetail(item.text, item.type);
        if (text && chunk.includes(text)) items.push({ text, type: item.type });
      }
    } catch (err) {
      console.warn("Could not read on-device result", err);
    }
  }
  return { items, source };
}

/**
 * Only ever called with anonymized text. Written in the cloud, or by Gemini Nano
 * on this computer when the cloud is unavailable. The on-device model doesn't
 * receive the cloud system instruction, so the rules are also in the prompt.
 */
export async function writeDocument(anonymizedNote, docType, language = "English") {
  const doc = DOCUMENTS[docType];
  const result = await models.writer.generateContent(
    `${SYSTEM_INSTRUCTION}\n\nTask: ${doc.prompt.replaceAll("{language}", language)}\n\nDe-identified note:\n${anonymizedNote}`,
  );
  const source = result.response.inferenceSource ?? InferenceSource.IN_CLOUD;
  return {
    text: result.response.text(),
    source,
    model: source === InferenceSource.ON_DEVICE ? "Gemini Nano (on this computer)" : models.writerModel,
  };
}

/** On-device only: works on the real, re-identified document. */
export async function polishPrivately(document, instruction) {
  const result = await models.polisher.generateContent(
    `${instruction} Keep every fact, name, date and number exactly as written. Return only the new text.\n\n${document}`,
  );
  return { text: result.response.text(), source: result.response.inferenceSource };
}

export { InferenceSource };
