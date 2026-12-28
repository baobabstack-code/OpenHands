---
name: video-studio
description: Create, clone, edit, caption, convert, and verify videos using generate-media (AI visuals), Hypit (word-anchored SVML for short-form social, UGC ads & viral video clones), HyperFrames (HTML/CSS/JS demos), and ffmpeg-skill (post-production & frame verification).
---

# Video & Launch Studio (`generate-media` + `hypit` + `hyperframes` + `ffmpeg-skill`)

You have **AI image generation (`generate-media`)**, **Hypit (`hypit`)**, **HyperFrames (`hyperframes`)**, and **`ffmpeg-skill`** (plus `ffmpeg` / `ffprobe` and `$HF_TOKEN`) pre-installed in this container.

## 0. Generate AI Images & B-Roll Visuals (`generate-media`)

Generate photorealistic hero images, B-roll panels, or storyboards before animating them:

```bash
generate-media --prompt "cinematic dark dashboard hero background, subtle amber glow" --out /projects/hero.jpg --width 1280 --height 720
```

- Uses Hugging Face Inference (`$HF_TOKEN`) when credits are available and automatically falls back to free **Pollinations.ai** (`--provider auto|hf|pollinations`).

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

## Combined Media & Launch Pipeline

1. Query `graphify` MCP to summarize what shipped or what product value to pitch.
2. Generate custom B-roll / visuals with `generate-media`.
3. Use `hypit` (SVML) for word-synced short-form social / UGC ad variants, or `hyperframes` for HTML/CSS/JS product demos & data visuals.
4. Polish, cut, and visually verify the final MP4s with `ffmpeg-skill`, then report the output paths under `/projects/`.
