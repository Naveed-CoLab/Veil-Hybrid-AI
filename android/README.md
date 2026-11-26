# Veil for Android: field capture

Community health workers write visit notes on their phones, often with weak or no signal. Veil for Android
anonymizes the note on the phone with Gemini Nano 4 and sends only the anonymized version to the clinic.
The real names stay on the phone.

## What it does

1. **Join a clinic** with the 6-character code shown in the web app's Privacy audit page.
2. **Write a visit note** (or use the synthetic sample).
3. **Find identifying details on the phone**: the same rules as the web app (a line-by-line Kotlin port that
   gives identical results on all 30 evaluation notes), plus Gemini Nano 4 through Firebase AI Logic
   (`ONLY_ON_DEVICE`, `OnDeviceModelOption.PREVIEW`) with `@Generable` structured output. Works offline.
4. **Review**: each detail sits under a coloured curtain. Tap one to show a false alarm; type in anything
   that was missed. The screen shows exactly what the clinic will receive.
5. **Send** the anonymized note to `clinics/{code}/fieldNotes`. Firestore queues it while offline.
   The placeholder map is saved only on the phone, so the health worker can look back at real names.
6. It appears in the web app's **Field notes** inbox, labelled with the model that anonymized it
   (for example "Gemini Nano 4 on the phone").

Planned, if time allows: photo of a handwritten note (ML Kit text recognition), and an optional cloud referral.

## Hybrid modes on Android

| Step | Data | Mode |
|---|---|---|
| Find identifiers | raw note | `ONLY_ON_DEVICE`, Gemini Nano 4 (`PREVIEW`) |
| Send to clinic | anonymized note | Firestore, never an AI model |

Raw notes are never given to a mode that can use the cloud. If Gemini Nano isn't available, only rules run and
the health worker must confirm they checked names and places before sending. On-device inference is validated
for English and Korean, so notes are in English.

## Code map

| File | What it does |
|---|---|
| `core/Rules.kt`, `core/Spans.kt`, `core/Pseudonymize.kt` | Pure Kotlin privacy core, ported from `web/src/veil/` |
| `ai/NanoDetector.kt` | Firebase AI Logic hybrid model: `ONLY_ON_DEVICE`, `PREVIEW`, `generateObject` with a `@Generable` schema, BUSY retry |
| `data/ClinicRepository.kt` | Anonymous Auth, Remote Config (`on_device_model_option`), join clinic, send field note |
| `data/LocalStore.kt` | Clinic code and the placeholder maps, stored only on this phone |
| `ui/` | Jetpack Compose screens: join, write, check, send |

Versions follow Google's Firebase AI Logic quickstart: AGP 9.4.1, Kotlin 2.4.21, `firebase-ai` 18.2.0,
`firebase-ai-ondevice` 16.0.0-beta08, KSP 2.3.14 with `firebase-ai-ksp-processor` 17.0.0.

## Setup

1. Use a phone that supports Gemini Nano 4 (for example Pixel 10, Galaxy S25 or S26). Emulators don't work.
   Turn on **AICore Developer Preview**: Settings > System > Developer options > AICore Settings >
   Enable AICore Developer Preview. Then download **Gemini Nano 4 [Preview]** in the AICore app's Test tab.
2. Put `google-services.json` for the Android app `app.veil` in `android/app/` (it is git-ignored).
3. Open the `android` folder in Android Studio, let Gradle sync, and run on the phone.
4. On first launch, Logcat prints an App Check debug token (tag `DebugAppCheckProvider`). Register it in
   Firebase console > App Check > Apps > the Android app > Manage debug tokens.
5. Unit tests for the privacy core: `./gradlew test` (or `gradlew.bat test` on Windows).
