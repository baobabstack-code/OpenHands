---
name: viral-drama-studio
description: Turn any one-line idea into a high-retention, monetizable short-form viral drama series (YouTube Shorts, Facebook Reels, TikTok) at $0 cost in under 5 minutes—idea scorecard, human dialogue, parallel Edge-TTS + keyframes, single-pass FFmpeg render, ffprobe verification, and instant /media + Postiz preview.
---

# Viral Drama Studio (<5-Minute $0 Autonomous Series Pipeline)

Turn any single-sentence premise into a bingeable, high-retention vertical drama episode (9:16, 1080x1920, 30–60s) engineered for **YouTube Shorts, Facebook Reels, and TikTok monetization** with zero paid APIs.

## <5-Minute Fast Render SLA (MANDATORY)

- **Target total time:** **under 3–5 minutes** from prompt to verified playable MP4.
- **Default engine:** **FFmpeg-first single-pass render** — do NOT run Chromium/Remotion/HyperFrames frame-by-frame CPU rendering for routine drama episodes.
- **Parallel asset generation:** Generate all **6–8 scene keyframes** (`generate-media --timeout 25000`) and all character **Edge-TTS audio lines** in parallel inside a single batch script instead of calling tools one by one.
- **Single-pass FFmpeg encode:** Use `-c:v libx264 -preset veryfast -threads 0 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart` with Ken Burns motion and burned high-contrast center-safe captions.
- **Zero-hallucination check:** Always run `ffprobe` on the finished MP4 (non-zero size, expected duration, video + audio tracks) before reporting success, upload to Postiz Media Library for an instant HTTPS preview URL, and include the OpenHands Video Gallery link (`https://openhands.baobabstack.duckdns.org/media/`).

## Stage 1 — Idea Scorecard & Twist Ladder

Score the premise (1–5) on five retention pillars:

- **Hook (0–2s):** Drops the viewer straight into a betrayal, secret, or confrontation?
- **Rage / Emotion Factor:** Provokes comments ("I would have walked out!", "Part 2 NOW!")?
- **Relatability:** Everyday high-stakes setting (marriage, family, workplace, inheritance, hidden phone, secret child).
- **Looks Expensive:** Visual contrast (luxury penthouse, airport lounge, wedding hall, courtroom, upscale kitchen).
- **Series Potential:** Sustains 3–5 escalating cliffhanger episodes?

If any score is below 4, sharpen the premise first and output a **3-Episode Twist Ladder** (Episode 1 discovery → Episode 2 receipt/proof → Episode 3 public confrontation).

## Stage 2 — Human Dialogue Rules (Zero AI-Speak)

Write a tight 30–45s script (~75–110 words):

- **Start mid-action at 0.0s** — never greetings or exposition.
- **Ban robotic emotion statements** (NEVER: _"I am so hurt and betrayed right now"_). Use clipped, loaded human lines.
- **One quotable comment-bait line** people repeat in the comments.
- **Hard cliffhanger at the final 2 seconds** + subtle Part 2 CTA.

## Stage 3 — Visual Consistency Sheets (Cast & Sets)

Generate **6–8 consistent keyframes** in parallel using `/usr/local/bin/generate-media --width 1080 --height 1920 --timeout 25000` (Hugging Face `FLUX.1-schnell` / Pollinations.ai fallback) and save under `./assets/cast/` and `./assets/sets/`.

## Stage 4 — Second-by-Second Shot Director

Break the episode into **6–10 timed shots** (each 3.0–5.0s) in a concise table (`Time | Shot & Lens | Visual Action | Dialogue / Voice | SFX / Music`).
**Broken-render rule:** Regenerate only the bad shot's slice instead of redoing the whole episode.

## Stage 5 — $0 Fast Assembly, Verification & Preview

1. **Multi-character voiceover ($0):**
   - **English / global voices (`edge-tts`):** Generate distinct voices in parallel (`en-US-JennyNeural`, `en-US-GuyNeural`, `en-US-AnaNeural`, etc.) with `.vtt`/`.srt` timings.
   - **Shona / African languages + code-switching (`$AFRICA_TTS_URL`, `https://tts.baobabmail.dev`):** Use `POST $AFRICA_TTS_URL/v1/audio/speech` (`Authorization: Bearer $AFRICA_TTS_API_KEY`) with `voice` set to ISO 639-3 (`sna` Shona, `zul` Zulu, `ven` Venda, `swh` Swahili, `eng` English) or `POST /v1/tts` with `voice_wav_base64` for 3–10s character voice cloning.
2. **Single-pass FFmpeg assembly:** Ken Burns pan/push-in + crossfade + audio ducking + `-14 LUFS` loudness normalization + burned captions: `1080x1920`, `30fps`, `-c:v libx264 -preset veryfast -threads 0 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart`.
3. **Verify with `ffprobe`:** Confirm video + audio streams, exact duration, and file size before claiming completion.
4. **Instant Preview Links:**
   - Upload to Postiz Media Library (`POST $POSTIZ_URL/api/public/v1/upload`, default `https://postiz.baobabmail.dev`) for a direct HTTPS preview URL.
   - Link the OpenHands Video Gallery (`https://openhands.baobabstack.duckdns.org/media/`) so the user can watch and download immediately.

## Postiz Public API v1 Publishing Recipe

- **Auth header:** `Authorization: $POSTIZ_API_KEY` _(raw API key, **NOT** `Bearer ...`)_
- **List channels:** `GET $POSTIZ_URL/api/public/v1/integrations`
- **Upload MP4:** `POST $POSTIZ_URL/api/public/v1/upload` (`multipart/form-data`, field `file`) → returns `{ "id": "...", "path": "..." }`
- **Create / schedule post:** `POST $POSTIZ_URL/api/public/v1/posts` MUST include top-level `"type"` (`"now" | "schedule" | "draft"`), `"date"` (ISO-8601 UTC), `"shortLink": false`, `"tags": []`, and per-post `"value": [{ "content": "...", "image": [{ "id": "...", "path": "..." }] }]` plus `"settings"` with `"__type"`:
  - **YouTube:** `{"__type":"youtube","title":"...","type":"public","selfDeclaredMadeForKids":"no"}`
  - **TikTok:** `{"__type":"tiktok","title":"...","privacy_level":"PUBLIC_TO_EVERYONE","duet":true,"stitch":true,"comment":true,"autoAddMusic":"no","brand_content_toggle":false,"brand_organic_toggle":false,"content_posting_method":"DIRECT_POST"}`
  - **Facebook:** `{"__type":"facebook","post_type":"post","title":"..."}`
  - **Instagram:** `{"__type":"instagram","post_type":"post"}`
- **Common pitfall:** Omitting `shortLink`, `tags`, `settings.__type`, or passing string URLs in `image` instead of `{ "id", "path" }` causes Postiz to return HTTP 400/500.
