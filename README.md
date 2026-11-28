<p align="center">
  <img src="docs/veil-banner.png" alt="Veil: cloud AI for clinical paperwork. Patient identity stays on the device." width="100%">
</p>

<p align="center">
  <a href="https://veil-hybrid-ai-f1256.web.app"><b>Try the live app</b></a>
  &nbsp;|&nbsp;
  <a href="https://veil-hybrid-ai-f1256.web.app/eval.html"><b>Run the evaluation</b></a>
  &nbsp;|&nbsp;
  <a href="#how-hybrid-inference-is-used"><b>How hybrid inference is used</b></a>
  &nbsp;|&nbsp;
  <a href="android/"><b>Android app</b></a>
</p>

<table align="center">
  <tr>
    <td align="center" width="140"><img src="docs/logos/firebase.png" width="76" alt="Firebase"><br><sub><b>Firebase</b></sub></td>
    <td align="center" width="140"><img src="docs/logos/ai-logic.png" width="80" alt="Firebase AI Logic"><br><sub><b>Firebase AI Logic</b><br>Gemini Nano + Gemini</sub></td>
    <td align="center" width="140"><img src="docs/logos/firestore.png" width="80" alt="Cloud Firestore"><br><sub><b>Cloud Firestore</b><br>audit and field notes</sub></td>
    <td align="center" width="140"><img src="docs/logos/authentication.png" width="80" alt="Firebase Authentication"><br><sub><b>Firebase Authentication</b><br>anonymous sign-in</sub></td>
  </tr>
</table>

<p align="center">
  <img src="https://img.shields.io/badge/Gemini%20Nano%20%28on%20device%29-8E75B2?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini Nano (on device)">
  <img src="https://img.shields.io/badge/Gemini%20%28cloud%29-8E75B2?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini (cloud)">
  <br>
  <img src="https://img.shields.io/badge/Remote%20Config-FFCA28?style=flat-square&logo=firebase&logoColor=black" alt="Remote Config">
  <img src="https://img.shields.io/badge/App%20Check-FFCA28?style=flat-square&logo=firebase&logoColor=black" alt="App Check">
  <img src="https://img.shields.io/badge/Firebase%20Hosting-FFCA28?style=flat-square&logo=firebase&logoColor=black" alt="Firebase Hosting">
  <br>
  <img src="https://img.shields.io/badge/Chrome-4285F4?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome">
  <img src="https://img.shields.io/badge/Android-3DDC84?style=flat-square&logo=android&logoColor=black" alt="Android">
  <img src="https://img.shields.io/badge/Kotlin-7F52FF?style=flat-square&logo=kotlin&logoColor=white" alt="Kotlin">
  <img src="https://img.shields.io/badge/Jetpack%20Compose-4285F4?style=flat-square&logo=jetpackcompose&logoColor=white" alt="Jetpack Compose">
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black" alt="JavaScript">
  <img src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite">
  <img src="https://img.shields.io/badge/Google%20Antigravity-4285F4?style=flat-square&logo=google&logoColor=white" alt="Google Antigravity">
</p>

**Veil lets clinicians use cloud AI for paperwork without sending patient identity.** Gemini Nano finds names, dates, places and numbers on the clinician's own device. Gemini in the cloud writes the referral letter or discharge summary from placeholders. The real details are put back locally. On 30 synthetic notes, Gemini Nano cut identifiers left in the text **from 53 to 2**.

Built for [#BuildHybridAI 2026](https://firebasehybridaihackathon.devpost.com/) with Firebase AI Logic hybrid inference.

| | |
|---|---|
| Platforms | Web (Chrome, Gemini Nano) for clinicians, Android (Gemini Nano 4) for field health workers |
| Demo video | https://youtu.be/LyOoy4NEMiY |
| Live app | https://veil-hybrid-ai-f1256.web.app (evaluation: [/eval.html](https://veil-hybrid-ai-f1256.web.app/eval.html)) |
| Android test build | [veil-android-v1.0.0.apk](https://github.com/Naveed-CoLab/Veil-Hybrid-AI/releases/tag/v1.0.0) (GitHub Release) |
| Built with | Firebase AI Logic (Gemini Nano on device, Gemini in the cloud), Firestore, Authentication, Remote Config, App Check, Hosting. Developed in Google Antigravity |

## The problem

Clinicians spend a large part of their day on documentation: referral letters, discharge summaries, explanations for patients. US physicians average 57.8 hours a week, 13 of them on documentation, orders and referrals, and 22.5% spend more than 8 hours a week in the record system after hours ([AMA, 2024 data](https://ama-assn.org/practice-management/physician-health/doctors-work-fewer-hours-ehr-still-follows-them-home)).

Doctors already want AI for this: 81% use AI at work, and 30% use it for care plans and progress notes. But 86% say data privacy is critical before AI can be adopted more widely ([AMA, March 2026](https://ama-assn.org/practice-management/digital-health/more-80-physicians-use-ai-professionally-ama-survey)). 57% of health workers have seen or used AI tools their employer didn't approve, mostly to work faster ([Wolters Kluwer, January 2026](https://healthjournalism.org/blog/2026/02/shadow-ai-on-the-rise-in-health-care-as-patients-report-less-trust-surveys-say/)), and healthcare has had the most expensive data breaches of any industry for 13 years ([IBM 2026](https://www.chiefhealthcareexecutive.com/view/cost-of-breaches-healthcare-still-leads-all-sectors-and-ai-is-used-in-more-attacks)).

Clinical notes are full of identifying details, and privacy law and professional rules mean they can't simply be pasted into an online service. So clinicians either do the paperwork by hand, or take a risk with patient privacy.

Hybrid inference makes a third option possible: the part that touches identity runs on the device, and the part that needs a large model runs in the cloud on text that no longer identifies anyone.

## How it works

1. **Find (on device).** Rules catch structured identifiers. Gemini Nano, running in Chrome on the clinician's computer, reads the note and finds what rules can't: names of patients, relatives and staff written in free text, towns, neighbourhoods and workplaces.
2. **Review (clinician).** Every detail is shown under a highlighted "veil". The clinician clicks anything that isn't identifying, or selects anything missed and hides it. Name parts are linked: once "Emily Carter" is found, "Emily" and "Mrs Carter" are hidden too.
3. **Replace (on device).** Details become consistent placeholders: `[PERSON_1]`, `[DATE_1]`, `[ID_1]`. The placeholder map never leaves the device. The clinician can open "What will leave this computer" and read the exact text that will be sent.
4. **Write (cloud, with on-device fallback).** Gemini writes a referral letter, discharge summary, SOAP note or patient explanation (in other languages too) from the anonymized note only. It is told to copy placeholders, never guess them, and never add facts. If the cloud model is overloaded or the computer is offline, Gemini Nano writes the document on the computer from the same anonymized note, and the trail says so.
5. **Restore (on device).** The real details are put back locally. Placeholders the model invented are flagged, and `[MISSING: ...]` gaps are listed for the clinician to fill.
6. **Polish privately (on device).** "Make shorter, privately" edits the final, identifiable document with Gemini Nano, so the real document never goes online.
7. **Audit (Firestore).** Each cloud request is logged with what kinds of details were removed, how they were found, which model wrote it and how many characters were sent. Never the note.

In the field, a health worker's Android phone does steps 1 to 3 with Gemini Nano 4, even offline, and sends only the anonymized note to the clinic. The identities stay on the phone.

## How hybrid inference is used

The inference mode is chosen by how identifiable the data is. Identifiable text is only ever given to `ONLY_ON_DEVICE` models, which cannot fall back to the cloud. Anonymized text can go either way, so the writer uses `PREFER_IN_CLOUD`: the large cloud model when it's available, Gemini Nano on the device when it isn't.

| Step | Data | Platform | Mode | Model |
|---|---|---|---|---|
| Find identifiers | raw note | Web | `ONLY_ON_DEVICE` + JSON `responseConstraint` | Gemini Nano in Chrome |
| Find identifiers | raw visit note | Android | `ONLY_ON_DEVICE` + `@Generable` structured output | Gemini Nano 4 (`OnDeviceModelOption.PREVIEW`) |
| Write the document | anonymized note | Web | `PREFER_IN_CLOUD` | `writer_model` from Remote Config; Gemini Nano if the cloud is unavailable |
| Polish the final document | identifiable document | Web | `ONLY_ON_DEVICE` | Gemini Nano in Chrome |

Every step shows where it ran, using `inferenceSource`, in a panel beside the note: what stays on this computer, the exact text sent to the cloud, and a live trail of each step ("On this computer", "In Google Cloud").

If on-device AI isn't available, rules still run locally, and the clinic's policy (Remote Config) decides whether the clinician may continue after confirming a manual check.

### Where Firebase AI Logic is called

| File | What it does |
|---|---|
| [`web/src/ai.js`](web/src/ai.js) | The three models and their modes, `initializeDeviceModel`, on-device detection with a JSON schema, cloud writing with a system instruction, private polish |
| [`web/src/firebase.js`](web/src/firebase.js) | `getAI`, App Check, Auth, Firestore, Remote Config policy |
| [`web/src/veil/`](web/src/veil/) | De-identification engine: rules, span merging and name linking, pseudonymization and re-identification |
| [`android/`](android/) | Field capture with Gemini Nano 4 on device |

### Other Firebase products

- **App Check** (required): reCAPTCHA Enterprise on the hosted site, debug provider on localhost and on the sideloaded Android test build.
- **Remote Config** ([template](firebase/remoteconfig.template.json)) is the clinic's privacy policy: which identifier types to remove, whether cloud writing is allowed, whether it's allowed without on-device AI, and which cloud model to use.
- **Firestore** ([rules](firebase/firestore.rules)): clinic workspaces, an append-only privacy audit trail, and anonymized field notes. The rules reject any audit entry that contains text.
- **Authentication**: anonymous sign-in; joining a clinic requires its 6-character code.
- **Hosting**: the web app and the evaluation page.

## Measured results

`eval/notes.json` holds 30 synthetic clinical notes with 162 labelled identifiers (all invented). Run `npm run eval` in `web/` for the rules baseline, and open `/eval.html` in Chrome for rules plus Gemini Nano.

| Detector | Identifiers caught | Left in the text | Names caught | Places caught | Precision |
|---|---|---|---|---|---|
| Rules only | 106 / 162 (65.4%) | 53 | 37 / 87 (42.5%) | 6 / 12 (50.0%) | 100% |
| **Rules + Gemini Nano on device** | **160 / 162 (98.8%)** | **2** | **86 / 87 (98.9%)** | **11 / 12 (91.7%)** | 85.0% |

**Gemini Nano on the clinician's own computer cuts identifiers left in the text from 53 to 2**, without any note leaving the device. Rules alone catch 100% of dates, ID numbers, phone numbers, emails and ages over 89, with no false positives on clinical values such as blood pressure, doses and lab results; free-text names and places are where the on-device model is needed. Nano's extra false alarms (precision 85%) err on the safe side: the clinician clicks a curtain to show any word that isn't identifying, and the review step is the final safeguard for the last few misses.

Measured in Chrome with Gemini Nano on a laptop that Chrome rates "Low" performance (8 GB GPU): 25.9 s per note on average. Faster machines are quicker; the rules run in about 20 ms for all 30 notes.

Unit tests: `npm test` in `web/`.

## Architecture

```mermaid
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "Segoe UI, Helvetica, Arial, sans-serif", "fontSize": "15px", "primaryColor": "#FFFFFF", "primaryTextColor": "#15302E", "primaryBorderColor": "#B4C4C0", "lineColor": "#566A67", "edgeLabelBackground": "#FFFFFF"}}}%%
flowchart LR
  N["Clinical note"] --> D["Find identifiers<br/>rules + Gemini Nano<br/>ONLY_ON_DEVICE"]
  D --> V["Clinician review"]
  V --> P["Placeholders<br/>the map stays on the device"]
  P -- "anonymized note only" --> C["Gemini in the cloud<br/>writes the document<br/>PREFER_IN_CLOUD"]
  P -. "cloud unavailable" .-> W["Gemini Nano writes<br/>on the device"]
  C --> O["Real details put back<br/>on the device"]
  W --> O
  O --> S["Make shorter, privately<br/>Gemini Nano, ONLY_ON_DEVICE"]
  P -. "counts only, never text" .-> A[("Firestore<br/>privacy audit")]
  RC["Remote Config<br/>clinic policy"] -.-> V

  classDef local fill:#DCEFE6,stroke:#1E6B52,stroke-width:1.5px,color:#15302E;
  classDef cloud fill:#E3E8F8,stroke:#3E55A8,stroke-width:1.5px,color:#15302E;
  classDef firebase fill:#FBEFD6,stroke:#7A4A00,stroke-width:1.5px,color:#15302E;
  class N,D,V,P,W,O,S local;
  class C cloud;
  class A,RC firebase;
```

**Green** runs on the device, **blue** runs in the cloud, **amber** is Firebase. Only the anonymized note crosses to the cloud.

## Setup

1. **Firebase**: create a project. In **AI Logic**, choose the Gemini Developer API. Enable **Anonymous** sign-in. Create **Firestore**. Register a web app (and an Android app `app.veil`) with **App Check**.
2. Deploy rules and policy:
   ```bash
   npm install -g firebase-tools && firebase login
   cp .firebaserc.example .firebaserc   # set your project id
   firebase deploy --only firestore:rules,remoteconfig
   ```
3. Web:
   ```bash
   cd web
   cp .env.example .env.local   # Firebase web config and reCAPTCHA Enterprise site key
   npm install
   npm run dev
   ```
   In Chrome (desktop, 139+), enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart, then click **Turn on private AI**. Register the App Check debug token printed in the console.
4. Deploy: `firebase deploy --only hosting`.
5. Android: see [`android/README.md`](android/README.md).

## Testing instructions for judges

1. Open the [live app](https://veil-hybrid-ai-f1256.web.app) in Chrome on a desktop and choose **Try Veil with a sample note**. It opens a demo workspace with a synthetic note.
2. Choose **Turn on private AI** at the top (the **?** button explains how to enable Gemini Nano in Chrome). Without it, Veil still works with built-in rules and asks you to confirm a manual check.
3. Choose **Find identifying details**. Each detail is hidden under a curtain; click one to show it, or select missed text and choose **Hide**.
4. The panel on the right shows what stays on your computer, the exact text that will be sent (**Show the exact text**), and where each step runs.
5. Choose **Write with Gemini**. The letter comes back with the real details restored, and missing information is flagged.
6. Open **Privacy audit** for the record of what was removed, with no patient data, and **Field notes** for notes anonymized on Android phones.
7. Open [/eval.html](https://veil-hybrid-ai-f1256.web.app/eval.html) to reproduce the measurements.

## Built with

- **Firebase AI Logic** hybrid inference: Gemini Nano in Chrome and Gemini Nano 4 on Android (on device), Gemini in the cloud
- **Firebase**: App Check, Authentication, Firestore, Remote Config, Hosting
- **Web**: plain JavaScript and Vite; **Android**: Kotlin and Jetpack Compose
- **Tools**: developed in Google Antigravity

## Safety

Veil drafts documents only from what the clinician wrote and never gives medical advice. The model is instructed not to add diagnoses, tests, medicines or doses. Every draft must be checked by the clinician. All notes in this repository are synthetic.

## License

Apache License 2.0. See [LICENSE](LICENSE).
