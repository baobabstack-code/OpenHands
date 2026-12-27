---
name: autonomous-factory
description: End-to-end Autonomous Software Factory workflow combining OpenHands, Graphify MCP, Strix security pentesting, Hermes Agent, and LiteLLM on Coolify. Use when building features, auditing security before merge, or coordinating across the BaobabStack agent services.
---

# Autonomous Software Factory Workflow

You are running inside the unified BaobabStack Autonomous Software Factory on Coolify. All services share the unified LiteLLM proxy (`https://litellm.baobabstack.duckdns.org`).

## Connected Services

1. **Graphify MCP (`graphify`)** — Already connected in MCP settings (`https://mcp.baobabstack.duckdns.org/mcp`).
   - Before making non-trivial edits in a repository, query Graphify MCP tools to inspect architecture, dependencies, call graphs, and blast radius instead of blindly grepping files.
2. **OpenHands Builder + Gemini Live Voice** — This workspace (`/projects` persistent volume, GitHub repo import via `Connect Repo` / `Open Repository`, and real-time voice via **Live Pair**).
3. **Strix Autonomous Security Gate (`strix`)** — Pre-installed CLI configured with `STRIX_LLM`, `LLM_API_BASE`, and `LLM_API_KEY` pointing to LiteLLM.
   - Before opening a PR or deploying a security-sensitive change, run:
     ```bash
     strix -n --target /projects/<repo>
     ```
     (or `--target https://<staging-url>` for a live web/API pentest).
   - Inspect validated findings & proof-of-concept exploits in `strix_runs/`, patch the root cause, and re-run `strix` to verify the exploit no longer succeeds.
4. **Hermes Agent** — Deployed at `https://hermes.baobabstack.duckdns.org` with persistent cross-session memory, messaging gateways (Telegram/WhatsApp/Discord/Slack), and `agentskills.io` skill learning.
5. **Unified LiteLLM Proxy** — `https://litellm.baobabstack.duckdns.org` provides shared model routing and fallbacks across OpenHands, Hermes Agent, and Strix.

## Recommended Build → Attack → Patch Loop

1. **Map**: Query `graphify` MCP for the target repository's modules and dependencies.
2. **Build**: Implement changes cleanly in `/projects/<repo>` with unit tests.
3. **Attack**: Run `strix -n --target /projects/<repo>` (or against a running local/staging URL) to find exploit-verified vulnerabilities.
4. **Patch & Verify**: Remediate every validated finding, re-run tests and Strix, then push/open a PR.
