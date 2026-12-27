---
name: video-studio
description: Create, edit, caption, convert, and verify videos using HyperFrames (HTML/CSS/JS to MP4) and ffmpeg-skill (FFmpeg editing, silence removal, shorts, and visual frame verification). Use when creating product demos, launch videos, explainer clips, social shorts, or editing existing footage.
---

# Video & Launch Studio (`generate-media` + `hyperframes` + `ffmpeg-skill`)

You have **AI image generation (`generate-media`)**, **HyperFrames (`hyperframes`)**, and **`ffmpeg-skill`** (plus `ffmpeg` / `ffprobe` and `$HF_TOKEN`) pre-installed in this container.

## 0. Generate AI Images & B-Roll Visuals (`generate-media`)

Generate photorealistic hero images, backgrounds, or storyboards before animating them:

```bash
generate-media --prompt "cinematic dark dashboard hero background, subtle amber glow" --out /projects/hero.jpg --width 1280 --height 720
```

- Uses Hugging Face Inference (`$HF_TOKEN`) when credits are available and automatically falls back to free **Pollinations.ai** (`--provider auto|hf|pollinations`).

## 1. Create Videos from HTML/CSS/JS (`hyperframes`)

Use `hyperframes` to generate deterministic, frame-accurate MP4 videos from HTML, CSS, JavaScript, SVG charts, and media assets (product demos, launch videos, kinetic typography, animated data charts, explainers).

- Check CLI options: `hyperframes --help`
- Typical workflow:
  1. Create a clean project folder under `/projects/<video-name>` with `index.html` and deterministic time-driven animations (`window.__hf` / seekable timeline).
  2. Render to MP4 with `hyperframes render` (or `hyperframes build` per `hyperframes --help`).
  3. Inspect rendered frames with `ffmpeg-skill` before delivering the final MP4.

## 2. Edit, Caption & Verify Videos (`ffmpeg-skill`)

Use `ffmpeg-skill` (and `ffmpeg` / `ffprobe`) for post-production editing and quality verification:

- Check available commands/tools: `ffmpeg-skill --help`
- **Probe first**: inspect duration, resolution, audio tracks, and codecs with `ffprobe` or `ffmpeg-skill` before editing.
- **Edit in a single encode**: trim, cut silences, burn captions, mix audio, or convert 16:9 demos into 9:16 vertical shorts.
- **Verify last**: extract key frames / contact sheet and inspect audio levels and duration to confirm the final MP4 is clean and artifact-free.

## Combined Code-to-Launch-Video Pipeline

1. Query `graphify` MCP to summarize what shipped in the repo.
2. Render the main 16:9 product demo / launch video with `hyperframes`.
3. Post-process, caption, and cut a 9:16 vertical social clip with `ffmpeg-skill`.
4. Visually verify the output frames and report the final MP4 paths under `/projects/`.
