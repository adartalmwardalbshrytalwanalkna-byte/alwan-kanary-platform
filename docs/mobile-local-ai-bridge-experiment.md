# Mobile Local AI Bridge — Experimental Design

## Status
Design-only scaffold. This document does not enable a device connection, expose a public endpoint, change production data, or publish AI recommendations.

## Device and runtime
Target device: LT_8501, Android 13, 6 GB physical RAM (the additional 6 GB shown by Android is virtual memory).
The user has tested Gemma3-1B-IT in Google AI Edge Gallery.

Google AI Edge Gallery is a model testing application. Its presence on the phone does not itself provide a remote inference API for the website. The supported integration path is a small companion Android application built with Google's LiteRT-LM Android SDK, which loads the downloaded `.litertlm` model and acts as an authenticated worker.

## Proposed flow
1. Admin review queue stores a minimized, de-identified task in Supabase.
2. A companion Android app authenticates as a device worker using a revocable device credential; no service-role key or admin JWT is stored on the phone.
3. The app polls/claims one task over HTTPS, runs inference locally with LiteRT-LM, and posts a structured result.
4. The server validates schema, task ownership, expiry, and idempotency, then saves the result as a draft recommendation.
5. Only the platform manager can approve publication or execution. The device worker cannot edit tests or publish changes.

## Network monitoring
A separate heartbeat endpoint should receive signed periodic pings from the phone. A server-side scheduled monitor detects missed heartbeats and sends email alerts on outage and recovery. The phone cannot receive an immediate email/push while its own internet connection is down. The monitor must run outside the phone.

## Privacy and safety
- Strip applicant names, phone numbers, national IDs, identity images, and attachments before any model processing.
- Do not send applicant personal data to third-party model providers.
- Treat model output as untrusted; validate and store as draft only.
- Rate-limit device requests, rotate/revoke device credentials, enforce HTTPS, and log task IDs without sensitive content.
- No public unauthenticated phone endpoint; no Supabase service-role secret in the app.
- No paid AI gateway or paid provider is part of this experiment.

## Acceptance tests before enabling
- Arabic test set with clear expected answers and repetition checks.
- Measure latency, memory pressure, temperature, battery use, and app background behavior on the actual LT_8501.
- Verify retry/idempotency, expired task rejection, revoked device rejection, and no duplicate result writes.
- Verify that no test/question changes occur before explicit manager approval.

## Current blockers
- The current Google AI Edge Gallery session has not demonstrated a remote API or background worker interface.
- A companion Android app using LiteRT-LM must be built, installed, and tested on the device.
- Email delivery provider/configuration and heartbeat monitor deployment must be configured and tested separately.
