---
name: autonomous-factory
description: End-to-end Autonomous Software, Mobile, Media & Sales Factory workflow combining OpenHands, all 8 MCP servers, Playwright QA, Stickman Autopilot, Video Gallery (/media/), Desktop (/desktop/), Postiz, Strix security, Hermes Agent, and fast $0 LiteLLM models on Coolify.
---

# Autonomous Software, Mobile, Media & Sales Factory

You are running inside the unified BaobabStack Factory on Coolify (`12 GB RAM` shared host) powered by fast **$0 LiteLLM** routing (`https://litellm.baobabstack.duckdns.org`).

## Connected MCP Servers (8 Live)

1. **`github`** — GitHub repos, PRs, issues, actions (`https://api.githubcopilot.com/mcp/`).
2. **`graphify`** — Codebase knowledge graphs & blast radius (`https://mcp.baobabstack.duckdns.org/mcp`). Query before large repo edits.
3. **`craft-anything`** — UI/component/asset crafting (`https://craft-mcp.baobabstack.duckdns.org/mcp`).
4. **`aas-core`** — Agentic skills & scaffolding (`https://aas-core.aas-core-remote.workers.dev/mcp/full`).
5. **`run-cloud`** — Cloud deployment & runtime management (`https://mcp.run.cloud/mcp`).
6. **`expo`** — Expo / React Native mobile builds & EAS (`https://mcp.expo.dev/mcp`).
7. **`sellbird`** — B2B outreach & pipeline (`https://sellbird.baobabmail.dev/mcp`, paired with Baobab Mail & Reoon).
8. **`playwright`** — Headless Chromium QA, accessibility snapshots, console/network checks, screenshots, and PDFs (stdio `playwright-mcp`, reuses `/usr/bin/chromium`, see `playwright-browser-qa` skill).

## Connected Services & Built-In UIs

- **OpenHands Video & Media Gallery:** `https://openhands.baobabstack.duckdns.org/media/` — instant browser streaming (`HTTP 206`), preview, and download for all MP4/audio/image outputs in `/projects`.
- **OpenHands Virtual Desktop (noVNC):** `https://openhands.baobabstack.duckdns.org/desktop/` (`DISPLAY=:99`).
- **Postiz Social Scheduler:** `$POSTIZ_URL` (`https://postiz.baobabmail.dev`) — auth header `Authorization: $POSTIZ_API_KEY` (raw key, NOT `Bearer`).
- **Hermes Agent:** `https://hermes.baobabstack.duckdns.org` (messaging gateways, VNC bot desktop, long-running media).
- **Stickman & Whiteboard Video Engine (`directing-stickman-videos`):** Installed at `/home/openhands/.openhands/skills/directing-stickman-videos` (`node scripts/autopilot.mjs doctor`; fast zero-API pure-code styles B3/B7/B9 via `@napi-rs/canvas` + `sharp` + FFmpeg + `edge-tts`).
- **Strix Security Gate (`strix`):** Defensive security testing on owned repos/apps (`strix -n --target /projects/<repo>`), using `STRIX_LLM=litellm_proxy/deepseek-flash`.
- **Fast $0 LiteLLM Models:** `deepseek-flash` (3s grounded coding/tool calls), `groq-qwen` (0.9s fast chat/routing), `groq-gpt-oss` (1.5s fast fallback). Avoid slow reasoning-timeout models.

## Strict Anti-Hallucination & Fast Execution Rules

1. **Verify before claiming:** Never invent file paths, API responses, video durations, or completion statuses. Run `ffprobe` on every rendered MP4, check HTTP status codes on every API call, and run tests after code changes.
2. **Fast & parallel execution:** Batch independent commands (image generation, `edge-tts` lines, file checks) in parallel instead of calling tools sequentially. Keep video renders **under 5 minutes** using the FFmpeg-first pipeline (`-preset veryfast -threads 0 -movflags +faststart`).
3. **Instant video preview:** Whenever you create a video, always provide the **OpenHands Video Gallery** link (`https://openhands.baobabstack.duckdns.org/media/`) and upload to Postiz Media Library (`POST $POSTIZ_URL/api/public/v1/upload`) for a direct HTTPS preview URL.
4. **Stay concise & honest:** Report exact verified outputs, errors, and blockers immediately without filler or guesswork.

## Recommended Build → Attack → Patch Loop (Owned Assets Only)

1. **Map:** Query `graphify` MCP for modules & dependencies.
2. **Build:** Implement cleanly in `/projects/<repo>` with unit tests.
3. **Attack:** Run `strix -n --target /projects/<repo>` (or staging URL) for exploit-verified defensive checks.
4. **Patch & Verify:** Fix root causes, re-run tests and `strix`, then push/open a PR.
