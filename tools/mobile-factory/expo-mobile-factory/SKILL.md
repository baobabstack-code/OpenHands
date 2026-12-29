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
3. Schedule the launch reel across **YouTube Shorts, Facebook Reels, and TikTok** via **Postiz** (`https://postiz.baobabstack.duckdns.org`).
