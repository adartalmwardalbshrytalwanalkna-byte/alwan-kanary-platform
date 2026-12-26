# Alwan Local AI — Android prototype

Experimental companion application for the LT_8501 / Android 13 device.

## What this prototype does
- Lets the user select a local `.litertlm` model file using Android's document picker.
- Copies it into private app storage and initializes LiteRT-LM off the UI thread.
- Runs a prompt locally and displays the generated response.
- Does not connect to Supabase, Vercel, email, or any remote service.
- Does not contain API keys, Supabase service-role credentials, or platform admin credentials.

## Important model-format limitation
The model downloaded inside Google AI Edge Gallery may be stored in the app's private storage and may not be exportable. This prototype accepts a LiteRT-LM `.litertlm` model file. Do not rename another model format to `.litertlm`; obtain a compatible file from the official LiteRT Community model distribution.

## Build
Open this folder in Android Studio (JDK 17, Android SDK 36) and let Gradle sync. Build a debug APK from the `app` module. Install only on a test device after reviewing the build output.

## Next phases (not implemented)
1. Device enrollment with a revocable, least-privilege credential.
2. Authenticated HTTPS task polling/claiming with expiry and idempotency.
3. Server-side validation and storage of draft-only results.
4. Separate server heartbeat monitor and email alerts.
5. Manager-only approval before any publication or test/question changes.

Never store applicant names, phone numbers, national IDs, ID images, or attachments in prompts sent to the local model or external providers.
