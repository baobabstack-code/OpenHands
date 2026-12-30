---
name: expo-mobile-factory
description: Build, test, record, and ship cross-platform iOS, Android, and Web mobile apps from a single TypeScript codebase at $0 using Expo, EAS Build, Run Cloud MCP (iOS Simulators & free Xcode builds), self-hosted ReDroid Android Cloud Lab, and Hermes/Postiz promo distribution.
---

# Expo Mobile App Factory ($0 End-to-End Pipeline)

Build production-ready **iOS + Android + Web** apps from a single TypeScript / React Native codebase with zero Mac hardware and zero paid build bills.

## 1. Scaffold & Develop (Single Codebase)
- Initialize new apps with Expo Router & TypeScript:
  ```bash
  npx create-expo-app@latest my-app --template default
  ```
- Keep dependencies Expo-SDK-compatible (`npx expo install <pkg>` instead of raw `npm install` for native modules) so Prebuild / EAS / Xcode builds succeed cleanly without native version mismatches.
- Use `npx expo start --web` for instant web smoke-testing during iteration, and **Expo Go** QR preview for live testing on a real phone.

## 2. Live Visual Testing & QA ($0)
- **iOS Simulators & Android Emulators (Run Cloud MCP — `run-cloud`):**
  - Use the connected `run-cloud` MCP server (`https://mcp.run.cloud/mcp`) to spin up a real cloud iPhone simulator or Pixel emulator.
  - Install the build or open the Expo URL, tap/type through critical user journeys, inspect the accessibility tree, capture screenshots, and verify zero UI crashes before shipping.
- **Self-Hosted Android Cloud Lab (ReDroid — $0 Unlimited):**
  - For unlimited Android APK testing and screen mirroring without using cloud minutes, test against the Coolify-hosted **ReDroid + ws-scrcpy** lab.

## 3. Zero-Cost Build & Store Release Strategy
- **EAS Cloud Free Tier (30 free cloud builds/month):**
  ```bash
  npx eas-cli@latest build:configure
  npx eas-cli@latest build --platform all --profile preview
  ```
  Use **EAS Submit** (`npx eas-cli submit`) for Google Play / App Store Connect uploads and **EAS Update** (`npx eas-cli update`) for instant over-the-air (OTA) JS/UI bug fixes without waiting for App Store review.
- **Unlimited $0 Overflow:**
  - **Android:** Run local builds (`npx eas-cli build --platform android --local` or `./gradlew assembleRelease`) inside OpenHands or GitHub Actions.
  - **iOS (No Mac Needed):** Use **Run Cloud's free Xcode builds** (`runcloud xcode build` / `run-cloud` MCP) or GitHub Actions `macos-latest` runners (free for public repos) to archive, sign, and export `.ipa` files for TestFlight.

## 4. App-to-Viral-Promo Pipeline (Software → Media Factory)
1. Use `run-cloud` MCP (`ios recording`) to record a clean 15–30s live walkthrough video of the finished app on an iPhone simulator.
2. Hand the recorded `.mp4` to **Hermes Agent** (`ghost-editor` / `hyperframes` / `viral-drama-studio`) to add voiceover (**Edge-TTS**), bold captions, and vertical `1080x1920` framing.
3. Schedule the launch reel across **YouTube Shorts, Facebook Reels, Instagram, and TikTok** via **Postiz** (`$POSTIZ_URL`, default `https://postiz.baobabmail.dev`).

## Postiz Public API v1 Publishing Recipe
- **Auth header:** `Authorization: $POSTIZ_API_KEY` *(raw API key, **NOT** `Bearer ...`)*
- **List channels:** `GET $POSTIZ_URL/api/public/v1/integrations`
- **Upload MP4:** `POST $POSTIZ_URL/api/public/v1/upload` (`multipart/form-data`, field `file`) → returns `{ "id": "...", "path": "..." }`
- **Create / schedule post:** `POST $POSTIZ_URL/api/public/v1/posts` MUST include top-level `"type"` (`"now" | "schedule" | "draft"`), `"date"` (ISO-8601 UTC), `"shortLink": false`, `"tags": []`, and per-post `"value": [{ "content": "...", "image": [{ "id": "...", "path": "..." }] }]` plus `"settings"` with `"__type"` matching the integration identifier:
  - **YouTube:** `{"__type":"youtube","title":"...","type":"public","selfDeclaredMadeForKids":"no"}`
  - **TikTok:** `{"__type":"tiktok","title":"...","privacy_level":"PUBLIC_TO_EVERYONE","duet":true,"stitch":true,"comment":true,"autoAddMusic":"no","brand_content_toggle":false,"brand_organic_toggle":false,"content_posting_method":"DIRECT_POST"}`
  - **Facebook:** `{"__type":"facebook","post_type":"post","title":"..."}`
  - **Instagram:** `{"__type":"instagram","post_type":"post"}`
- **Common pitfall:** Omitting `shortLink`, `tags`, `settings.__type`, or passing string URLs in `image` instead of `{ "id", "path" }` causes Postiz to return HTTP 400/500.
