---
name: video-studio
description: Create, clone, edit, caption, convert, and verify videos using generate-media (AI visuals), Hypit (word-anchored SVML for short-form social, UGC ads & viral video clones), HyperFrames (HTML/CSS/JS demos), and ffmpeg-skill (post-production & frame verification).
---

# Video & Launch Studio (`generate-media` + `hypit` + `hyperframes` + `ffmpeg-skill`)

You have **AI image generation (`generate-media`)**, **Hypit (`hypit`)**, **HyperFrames (`hyperframes`)**, and **`ffmpeg-skill`** (plus `ffmpeg` / `ffprobe` and `$HF_TOKEN`) pre-installed in this container.

## 0. Generate Voiceovers (`edge-tts`), Stock B-Roll (`fetch-broll`) & AI Images (`generate-media`)

- **Studio Voiceovers + Subtitles (`edge-tts`)**:
  ```bash
  edge-tts --voice en-US-AndrewNeural --text "Your hook and script here." --write-media /projects/voice.mp3 --write-subtitles /projects/voice.vtt
  ```
  (List voices with `edge-tts --list-voices`.)
- **Free HD Stock Video/Photo B-Roll (`fetch-broll`)** *(uses `$PEXELS_API_KEY` or `$PIXABAY_API_KEY`)*:
  ```bash
  fetch-broll --query "developer coding neon desk" --type video --orientation portrait --out /projects/broll.mp4
  ```
- **AI Images & Hero Visuals (`generate-media`)** *(uses `$HF_TOKEN` with automatic free Pollinations.ai fallback)*:
  ```bash
  generate-media --prompt "cinematic dark dashboard hero background, subtle amber glow" --out /projects/hero.jpg --width 1280 --height 720
  ```

## 1. Short-Form Social, UGC Ads & Viral Video Cloning (`hypit` / SVML)

Use `hypit` (`@hypit/hypit`) for spoken-word short-form marketing, TikTok/Reels/Shorts, UGC ads, podcast clips, and multi-variant campaigns:

- Check CLI options: `hypit --help`
- **Word-anchored `.svml` workflows**: anchor B-roll, pop-ups, ranking boards, SFX, and karaoke captions to spoken words instead of fixed timestamps so script edits auto-retime the entire video.
- **Clone & spin variants**: inspect a reference clip's pacing/hooks, capture it as a reusable `.svml` workflow under `/projects/<campaign>`, then swap hooks, products, or personas to render multiple ad variants.
- **VPS memory safety**: this Coolify server has 12 GB RAM shared with other services — always keep Chromium render concurrency low (2–4 workers) rather than spawning dozens of parallel browsers.

## 2. Create Product Demos & Motion Graphics (`hyperframes`)

Use `hyperframes` to generate deterministic, frame-accurate MP4 videos from HTML, CSS, JavaScript, SVG charts, and media assets (product demos, launch videos, kinetic typography, animated data charts, explainers).

- Check CLI options: `hyperframes --help`
- Typical workflow:
  1. Create a clean project folder under `/projects/<video-name>` with `index.html` and deterministic time-driven animations (`window.__hf` / seekable timeline).
  2. Render to MP4 with `hyperframes render` (or `hyperframes build` per `hyperframes --help`).
  3. Inspect rendered frames with `ffmpeg-skill` before delivering the final MP4.

## 3. Edit, Caption & Verify Videos (`ffmpeg-skill`)

Use `ffmpeg-skill` (and `ffmpeg` / `ffprobe`) for post-production editing and quality verification:

- Check available commands/tools: `ffmpeg-skill --help`
- **Probe first**: inspect duration, resolution, audio tracks, and codecs with `ffprobe` or `ffmpeg-skill` before editing.
- **Edit in a single encode**: trim, cut silences, burn captions, mix audio, or convert 16:9 demos into 9:16 vertical shorts.
- **Verify last**: extract key frames / contact sheet and inspect audio levels and duration to confirm the final MP4 is clean and artifact-free.

## 4. Schedule & Publish to Facebook, YouTube & TikTok (`Postiz`)

- **Postiz** is deployed at `$POSTIZ_URL` (`https://postiz.baobabstack.duckdns.org`).
- Once `$POSTIZ_API_KEY` is configured, upload finished MP4s and schedule/draft posts across Facebook, YouTube, and TikTok via the Postiz Public API (`$POSTIZ_URL/api/public/v1/...`).

## Combined End-to-End Distribution Pipeline

1. Write hooks/scripts using your bundled `copywriting` / `boring-marketing-creative` skills.
2. Generate narration + `.vtt` word timings with `edge-tts`.
3. Pull HD stock B-roll (`fetch-broll`) and/or AI visuals (`generate-media`).
4. Assemble word-synced 9:16 social/UGC variants in `hypit` (SVML) or 16:9 demos in `hyperframes`.
5. Polish and verify frames with `ffmpeg-skill`, then queue for Facebook, YouTube, and TikTok in Postiz.
