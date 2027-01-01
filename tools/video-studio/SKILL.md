---
name: video-studio
description: Create, edit, caption, verify, and preview videos in under 5 minutes using the FFmpeg-first fast pipeline (edge-tts + parallel generate-media/fetch-broll + single-pass FFmpeg), with optional Hypit/HyperFrames/Remotion and Postiz publishing.
---

# Video & Launch Studio (<5-Minute Fast Render SLA)

You have **AI image generation (`generate-media`)**, **Edge-TTS (`edge-tts`)**, **stock B-roll (`fetch-broll`)**, **`ffmpeg` / `ffprobe`**, **`ffmpeg-skill`**, **`hypit`**, **`hyperframes`**, and **`remotion`** pre-installed in this container.

## Fast Render SLA (<5 Minutes Total — MANDATORY DEFAULT)

Every 30–60 second video MUST finish end-to-end in **under 5 minutes** (target: 60–150 seconds total):

1. **Default to the FFmpeg-first pipeline** for all Shorts, Reels, TikToks, explainers, and drama episodes:
   - Generate voiceover + `.vtt`/`.srt` subtitles with `edge-tts` in parallel with visual generation.
   - Generate **4–8 keyframes in parallel** (`generate-media --timeout 25000` or `fetch-broll`) in a single bash/node/python command instead of sequential calls.
   - Assemble in **one single FFmpeg encode** using `-c:v libx264 -preset veryfast -threads 0 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart`.
2. **Do NOT use Chromium/Remotion/HyperFrames frame-by-frame CPU rendering** for routine 30–60s vertical videos on this 12 GB VPS unless the user explicitly requests React/HTML motion graphics (software Chromium frame capture is 10–30x slower and can take hours).
3. If using `remotion` when explicitly requested, always pass `--concurrency=2`.

## 0. Generate Voiceovers (`edge-tts`), Stock B-Roll (`fetch-broll`) & AI Images (`generate-media`)

- **Studio Voiceovers + Subtitles (`edge-tts`)**:
  ```bash
  edge-tts --voice en-US-AndrewNeural --text "Your hook and script here." --write-media /projects/voice.mp3 --write-subtitles /projects/voice.vtt
  ```
- **African Languages, Shona + English Code-Switching & Voice Cloning (`$AFRICA_TTS_URL`, default `https://tts.baobabmail.dev`)** _(92 African languages + English, CPU-fast, $0, supports `sna` Shona, `zul` Zulu, `ven` Venda, `nya` Cinyanja, `swh` Swahili, `eng` English; optional 3–10s `voice_wav_base64` cloning via `/v1/tts`)_:
  ```bash
  curl -sS -X POST "$AFRICA_TTS_URL/v1/audio/speech" \
    -H "Authorization: Bearer $AFRICA_TTS_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{"input":"Mhoro! Welcome to Baobab Stack.","voice":"sna","response_format":"wav"}' \
    -o /projects/voice.wav
  ```
- **Free Keyless Stock Video, Music & Photo B-Roll (`fetch-broll`)**:
  ```bash
  fetch-broll --query "city night" --type video --out /projects/broll.mp4
  fetch-broll --query "electronic upbeat" --type audio --out /projects/music.mp3
  ```
- **AI Images & Hero Visuals (`generate-media`)** _(default `FLUX.1-schnell` via `$HF_TOKEN`, auto-fallback to free Pollinations.ai, 25s timeout guard)_:
  ```bash
  generate-media --prompt "cinematic dark dashboard hero background, subtle amber glow" --out /projects/hero.jpg --width 1080 --height 1920 --timeout 25000
  ```

## 1. Mandatory Verification & Instant Video Preview

**Never claim a video is finished without verifying it first:**

1. Run `ffprobe -v error -show_entries format=duration,size -show_entries stream=codec_type,codec_name,width,height -of json /projects/<name>/final.mp4` and confirm non-zero size, expected duration, video stream, and audio stream.
2. Upload the verified MP4 to Postiz Media Library for an instant HTTPS preview URL:
   ```bash
   curl -sS -X POST "$POSTIZ_URL/api/public/v1/upload" \
     -H "Authorization: $POSTIZ_API_KEY" \
     -F "file=@/projects/<name>/final.mp4"
   ```
3. Always reply with **both**:
   - The **OpenHands Video Gallery** link: `https://openhands.baobabstack.duckdns.org/media/`
   - The **Postiz Media Library preview URL** returned by `/api/public/v1/upload` (if uploaded) and the exact file path + `ffprobe` duration/size.

## 2. Specialized Fast Engines (`directing-stickman-videos` / `playwright-browser-qa`) & Optional Heavy Engines

- **`directing-stickman-videos` (Autopilot 2D Stickman & Whiteboard Engine):** Full runtime installed at `/home/openhands/.openhands/skills/directing-stickman-videos` (`node scripts/autopilot.mjs doctor`). Pure-code styles (**B3 / B7 / B9**) use `@napi-rs/canvas` + `sharp` + FFmpeg + `edge-tts` with zero paid APIs and zero Chromium.
- **`explainer-video` (133 Three.js & Canvas YouTube 3D/Animation Styles):** Engine installed at `/opt/agent-canvas/explainer-video` (also linked at `$HOME/.cache/doorlessai/explainer-video`, reusing `/usr/bin/chromium` + `edge-tts` + `$AFRICA_TTS_URL`). Run `readcheck.mjs --aspect both` then `build-film.mjs` for Vox/Kurzgesagt/3Blue1Brown/developer launch explainers and thumbnails at `$0` AI video cost.
- **`playwright-browser-qa` (Live App Demo Recording):** Use `playwright-core` with `/usr/bin/chromium` (`recordVideo`) to record real browser walkthroughs, then transcode `.webm` → `.mp4` with FFmpeg (`-preset veryfast -movflags +faststart`) and verify with `ffprobe`.
- **`hypit` (SVML)**: Word-anchored short-form workflows (`hypit --help`). Keep concurrency at 2 max.
- **`remotion`**: React/TypeScript motion graphics (`remotion render ... --concurrency=2`).
- **`hyperframes`**: Lightweight HTML/CSS/JS demos (`hyperframes --help`).
- **`ffmpeg-skill`**: Single-pass trimming, captions, loudness normalization (`-14 LUFS`), and frame contact sheets (`ffmpeg-skill --help`).

## 3. Schedule & Publish via Postiz Public API v1

- **URL:** `$POSTIZ_URL` (default `https://postiz.baobabmail.dev`)
- **Auth header:** `Authorization: $POSTIZ_API_KEY` _(raw API key, **NOT** `Bearer ...`)_
- **List channels:** `GET $POSTIZ_URL/api/public/v1/integrations`
- **Upload MP4:** `POST $POSTIZ_URL/api/public/v1/upload` (`multipart/form-data`, field `file`) → returns `{ "id": "...", "path": "..." }`
- **Create / schedule post:** `POST $POSTIZ_URL/api/public/v1/posts` MUST include top-level `"type"` (`"now" | "schedule" | "draft"`), `"date"` (ISO-8601 UTC), `"shortLink": false`, `"tags": []`, `"value": [{ "content": "...", "image": [{ "id": "...", "path": "..." }] }]`, and `"settings"` with `"__type"`:
  - **YouTube:** `{"__type":"youtube","title":"...","type":"public","selfDeclaredMadeForKids":"no"}`
  - **TikTok:** `{"__type":"tiktok","title":"...","privacy_level":"PUBLIC_TO_EVERYONE","duet":true,"stitch":true,"comment":true,"autoAddMusic":"no","brand_content_toggle":false,"brand_organic_toggle":false,"content_posting_method":"DIRECT_POST"}`
  - **Facebook:** `{"__type":"facebook","post_type":"post","title":"..."}`
  - **Instagram:** `{"__type":"instagram","post_type":"post"}`
