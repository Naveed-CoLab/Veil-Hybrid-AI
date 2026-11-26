import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getRemoteConfig, fetchAndActivate, getValue } from "firebase/remote-config";
import { getAI, GoogleAIBackend } from "firebase/ai";

const env = import.meta.env;

export const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});

// App Check is enforced for Firebase AI Logic. On localhost we use the debug
// provider (register the printed token in the Firebase console). The hosted
// build uses reCAPTCHA Enterprise so judges can use it without any setup.
if (env.DEV) {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = env.VITE_APPCHECK_DEBUG_TOKEN || true;
}
initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY),
  isTokenAutoRefreshEnabled: true,
});

export const auth = getAuth(app);
export const db = getFirestore(app);
export const ai = getAI(app, { backend: new GoogleAIBackend() });

export function signedInUser() {
  return new Promise((resolve, reject) => {
    const stop = onAuthStateChanged(auth, (user) => {
      if (user) {
        stop();
        resolve(user);
      }
    });
    signInAnonymously(auth).catch(reject);
  });
}

// Remote Config holds the clinic's privacy policy and model choice, so it can
// change for every device without shipping an update.
const remoteConfig = getRemoteConfig(app);
remoteConfig.settings.minimumFetchIntervalMillis = env.DEV ? 60_000 : 3_600_000;
remoteConfig.defaultConfig = {
  writer_model: "gemini-3.5-flash-lite",
  allow_cloud: true,
  allow_without_device_ai: true,
  remove_types: "NAME,DATE,AGE,PHONE,EMAIL,ID,ADDRESS,URL",
};

export async function loadPolicy() {
  try {
    await fetchAndActivate(remoteConfig);
  } catch (err) {
    console.warn("Remote Config fetch failed, using defaults", err);
  }
  return {
    writerModel: getValue(remoteConfig, "writer_model").asString(),
    allowCloud: getValue(remoteConfig, "allow_cloud").asBoolean(),
    allowWithoutDeviceAI: getValue(remoteConfig, "allow_without_device_ai").asBoolean(),
    removeTypes: new Set(getValue(remoteConfig, "remove_types").asString().split(",").map((t) => t.trim())),
  };
}
