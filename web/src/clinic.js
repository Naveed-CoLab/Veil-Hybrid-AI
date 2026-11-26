// Clinic workspace in Firestore. Nothing identifying is ever stored here:
// the audit trail holds counts and settings, and field notes arrive already
// anonymized from the health worker's phone.
import {
  doc, getDoc, setDoc, updateDoc, arrayUnion, collection, addDoc, query, orderBy, limit,
  onSnapshot, serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebase.js";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}

export async function createClinic(uid, name) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    try {
      await setDoc(doc(db, "clinics", code), {
        name: name.slice(0, 60),
        ownerUid: uid,
        memberUids: [uid],
        createdAt: serverTimestamp(),
      });
      return code;
    } catch (err) {
      if (err.code !== "permission-denied") throw err; // taken: try another code
    }
  }
  throw new Error("Could not create a clinic code");
}

export async function joinClinic(uid, code) {
  try {
    await updateDoc(doc(db, "clinics", code), { memberUids: arrayUnion(uid) });
  } catch (err) {
    // Already a member is fine; anything else means the code is wrong.
    if (!(await getClinic(code))) throw new Error("not-found");
  }
}

export async function getClinic(code) {
  try {
    const snap = await getDoc(doc(db, "clinics", code));
    return snap.exists() ? { code, ...snap.data() } : null;
  } catch {
    return null;
  }
}

/** One row per cloud request: what kinds of details were removed, never the details. */
export function logAudit(code, uid, entry) {
  return addDoc(collection(db, "clinics", code, "audit"), {
    docType: entry.docType,
    model: entry.model,
    detector: entry.detector,
    entityCounts: entry.entityCounts,
    manualAdded: entry.manualAdded,
    manualRemoved: entry.manualRemoved,
    charsSent: entry.charsSent,
    origin: entry.origin,
    inferenceSource: entry.inferenceSource,
    createdBy: uid,
    createdAt: serverTimestamp(),
  });
}

export function watchAudit(code, onRows) {
  const q = query(collection(db, "clinics", code, "audit"), orderBy("createdAt", "desc"), limit(100));
  return onSnapshot(q, (snap) => onRows(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

export function watchFieldNotes(code, onRows) {
  const q = query(collection(db, "clinics", code, "fieldNotes"), orderBy("createdAt", "desc"), limit(50));
  return onSnapshot(q, (snap) => onRows(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}
