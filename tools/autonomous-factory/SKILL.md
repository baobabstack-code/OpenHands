---
name: autonomous-factory
description: Pure Software & Mobile Engineering workflow for OpenHands combining 6 engineering MCP servers (GitHub, Graphify, Playwright, Expo, Run.cloud, Craft Anything), Strix defensive security, Desktop (/desktop/), QA Recording Gallery (/media/), and fast $0 LiteLLM models.
---

# Autonomous Software & Mobile Engineering (OpenHands)

OpenHands is dedicated **exclusively to Software & Mobile Engineering** (architecture, coding, PRs, mobile builds, browser E2E QA, and defensive security). Video rendering, social publishing, voice agents, and B2B outreach live separately in the **Baobab** project (`https://os.baobabmail.dev`).

## Connected Engineering MCP Servers (6 Live)

1. **`github`** — GitHub repos, PRs, issues, actions (`https://api.githubcopilot.com/mcp/`).
2. **`graphify`** — Codebase knowledge graphs & blast radius (`https://mcp.baobabstack.duckdns.org/mcp`). Query before large repo edits.
3. **`playwright`** — Headless Chromium QA, accessibility snapshots, console/network checks, screenshots, and PDFs (stdio `playwright-mcp`, reuses `/usr/bin/chromium`, see `playwright-browser-qa` skill).
4. **`expo`** — Expo / React Native mobile builds & EAS (`https://mcp.expo.dev/mcp`).
5. **`run-cloud`** — Cloud deployment & simulator runtime management (`https://mcp.run.cloud/mcp`).
6. **`craft-anything`** — UI/component/asset crafting (`https://craft-mcp.baobabstack.duckdns.org/mcp`).

## Built-In Engineering Tools

- **QA Recordings & Artifacts Gallery:** `https://openhands.baobabstack.duckdns.org/media/` — instant browser playback (`HTTP 206`) for Playwright E2E demo recordings and screenshots in `/projects`.
- **Virtual Desktop (noVNC):** `https://openhands.baobabstack.duckdns.org/desktop/` (`DISPLAY=:99`).
- **Strix Security Gate (`strix`):** Defensive security testing on owned repos/apps (`strix -n --target /projects/<repo>`), using `STRIX_LLM=litellm_proxy/deepseek-flash`.
- **Fast $0 LiteLLM Models:** `deepseek-flash` (3s grounded coding/tool calls), `groq-qwen` (0.9s fast chat/routing), `groq-gpt-oss` (1.5s fast fallback).

## Strict Anti-Hallucination & Fast Execution Rules

1. **Verify before claiming:** Never invent file paths, test results, or API responses. Run unit tests, lint, and Playwright E2E checks after code changes.
2. **Fast & parallel execution:** Batch independent reads, searches, and checks in parallel instead of calling tools sequentially.
3. **Stay concise & honest:** Report exact verified outputs, errors, and blockers immediately without filler or guesswork.

## Recommended Build → Verify → Secure Loop (Owned Assets Only)

1. **Map:** Query `graphify` MCP for modules & blast radius.
2. **Build:** Implement cleanly in `/projects/<repo>` with unit tests.
3. **Verify:** Exercise the running UI with `playwright` MCP (console + network + DOM checks).
4. **Secure:** Run `strix -n --target /projects/<repo>` (or staging URL) for exploit-verified defensive checks, patch root causes, re-run tests, and open a PR.
