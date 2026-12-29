---
name: viral-drama-studio
description: Turn any one-line idea into a high-retention, monetizable short-form viral drama series (YouTube Shorts, Facebook Reels, TikTok) at $0 cost—idea scorecard, human dialogue rewriter, 3-panel character & set sheets, second-by-second shot director, and automated multi-voice Edge-TTS + FFmpeg/Remotion/HyperFrames assembly.
---

# Viral Drama Studio ($0 Autonomous Series Pipeline)

Turn any single-sentence premise into a bingeable, high-retention vertical drama episode (9:16, 1080x1920, 30–60s) engineered for **YouTube Shorts, Facebook Reels, and TikTok monetization** with zero paid APIs.

## Stage 1 — Idea Scorecard & Twist Ladder
Before writing a single line of dialogue, score the user's premise (1–5) on five retention pillars:
- **Hook (0–2s):** Does the very first sentence drop the viewer straight into a betrayal, secret, or confrontation?
- **Rage / Emotion Factor:** Does it provoke comments ("I would have walked out!", "Part 2 NOW!")?
- **Relatability:** Everyday high-stakes setting (marriage, family, workplace, inheritance, hidden phone, secret child).
- **Looks Expensive:** Visual contrast (luxury penthouse, airport lounge, wedding hall, courtroom, private jet, upscale kitchen).
- **Series Potential:** Can this sustain 3–5 escalating cliffhanger episodes?

If any score is below 4, rewrite and sharpen the premise first, then output a **3-Episode Twist Ladder** (Episode 1 discovery → Episode 2 receipt/proof → Episode 3 public confrontation).

## Stage 2 — Human Dialogue Rules (Zero AI-Speak)
Write a tight 30–45s script (~75–110 words) obeying these strict dialogue rules:
- **Start mid-action at 0.0s** — never start with greetings, exposition, or "Let me tell you a story."
- **Ban robotic emotion statements** (NEVER: *"I am so hurt and betrayed right now"*). Replace with clipped, loaded human lines (*"Eleven years, Damon. Eleven years."* / *"…Say what, baby?"* / *"Don't touch my bag."*).
- **One quotable comment-bait line** people repeat in the comments.
- **Hard cliffhanger at the final 2 seconds** + subtle series CTA (*"Part 2 drops tonight — follow so you don't miss what's in the envelope."*).

## Stage 3 — Visual Consistency Sheets (Cast & Sets)
Generate reusable reference prompts so characters and sets stay identical across every shot:
- **Character Sheet (per lead):** `Ultra-realistic 35mm cinematic photograph, 3-panel character turnaround sheet (front view, back view, close-up portrait), exact age/hair/wardrobe/accessories, soft natural key lighting, neutral studio backdrop, consistent face.`
- **Location Sheet (per set):** `Cinematic wide establishing shot, architectural photography, exact time of day, color palette, lens (35mm anamorphic), practical lighting.`
- Generate images at **$0** using `/usr/local/bin/generate-media` (Hugging Face Inference / Pollinations.ai) and save to `./assets/cast/` and `./assets/sets/`.

## Stage 4 — Second-by-Second Shot Director
Break the episode into **8–12 timed shots** (each 2.0–4.5s) in a table:
| Time | Shot & Lens | Visual Action | Dialogue / Voice | SFX / Music |
|---|---|---|---|---|
| `0.0–2.5s` | Tight CU, 50mm | Child holds up tablet; mother freezes | `ELI`: "Mommy. Daddy got another baby." | Room tone drops; subtle sub-bass hit |

**Broken-render rule:** If a single shot renders poorly, regenerate **only that shot's timestamp slice** instead of redoing the whole episode.

## Stage 5 — $0 Automated Assembly & Export
1. **Multi-character voiceover ($0):** Generate distinct realistic voices per character with **Edge-TTS** (`edge-tts --voice en-US-JennyNeural`, `en-US-GuyNeural`, `en-US-AnaNeural`, etc.) with word-level timestamps for burned-in captions.
2. **Scene clips & motion ($0):** Animate generated keyframes with Ken Burns pan/push-in via **FFmpeg** (or compose dynamic overlays/captions via **HyperFrames** / **Remotion**).
3. **Final vertical render:** Export `1080x1920`, 30fps, H.264/AAC (`-movflags +faststart`), loudness-normalized (`-14 LUFS`), with bold high-contrast center-safe captions.
4. **Publish:** Queue Episode 1 + thumbnail + caption + hashtags in **Postiz** (`https://postiz.baobabstack.duckdns.org`) for YouTube Shorts, Facebook Reels, and TikTok.
