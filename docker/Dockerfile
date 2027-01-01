# syntax=docker/dockerfile:1.7

# ═══════════════════════════════════════════════════════════════════════════════
# agent-canvas all-in-one Docker image
#
# Combines three services into a single image:
#   1. Agent Server  — from ghcr.io/openhands/agent-server (upstream SDK image)
#   2. Automation    — installed via pip from openhands-automation
#   3. Frontend      — agent-canvas static build served by Node.js
#
# The entrypoint starts all three services and an ingress proxy that unifies
# them behind a single port (default 8000):
#   /api/automation/*  → automation backend (:18001)
#   /api/*, /sockets   → agent server (:18000)
#   /* (default)       → static frontend + SPA fallback
# ═══════════════════════════════════════════════════════════════════════════════

# ── Build args ────────────────────────────────────────────────────────────────
# No hardcoded defaults — values are derived from config/defaults.json.
# CI passes these via --build-arg; for local builds use:
#   node scripts/docker-build.mjs          (recommended, reads JSON for you)
#   docker build --build-arg AGENT_SERVER_IMAGE=... --build-arg AUTOMATION_VERSION=... -f docker/Dockerfile .
ARG AGENT_SERVER_IMAGE
ARG AGENT_SERVER_VERSION
ARG AUTOMATION_VERSION

# ── Stage 1: Build frontend ──────────────────────────────────────────────────
FROM node:24.22.1-slim AS frontend-build

WORKDIR /build

# Cache-friendly: package files first
COPY package.json package-lock.json ./
RUN npm ci

# Copy everything needed for the build
COPY . .

# Build the static frontend.
# VITE_POSTHOG_API_KEY is a public client key baked into the bundle. CI passes
# production for tagged releases and staging for PR/main images.
# VITE_BASE_PATH is baked into React Router/Vite so the Docker image serves
# Canvas under the Cloud subpath instead of a dedicated hostname.
# VITE_WORKING_DIR is the base directory for per-conversation working dirs. It
# must be absolute and inside a volume so they outlive the container (#18960).
ARG VITE_POSTHOG_API_KEY=""
ARG VITE_BASE_PATH="/canvas"
ARG VITE_WORKING_DIR="/home/openhands/.openhands/agent-canvas/workspaces"
ENV VITE_POSTHOG_API_KEY=${VITE_POSTHOG_API_KEY}
ENV VITE_BASE_PATH=${VITE_BASE_PATH}
ENV VITE_WORKING_DIR=${VITE_WORKING_DIR}
# Bump React Router v8's hardcoded 10s internal prerender preview-server
# timeout (1e4) to 120s with retries so builds on busy VPS hosts do not flake.
RUN node -e "const fs=require('fs'),p='node_modules/@react-router/dev/dist/vite.js';let s=fs.readFileSync(p,'utf8');const o='retryCount = 0, retryDelay = 500, maxRedirects = 0, timeout = 1e4';if(s.includes(o)){fs.writeFileSync(p,s.replace(o,'retryCount = 2, retryDelay = 1000, maxRedirects = 0, timeout = 12e4'));}" && \
    npm run build

# ── Stage 1b: Generate shell-sourceable defaults from config/defaults.json ──
# This avoids needing jq/python at container runtime to parse the JSON.
FROM node:24.22.1-slim AS config-gen
COPY config/defaults.json /tmp/
RUN node -e " \
  const c = JSON.parse(require('fs').readFileSync('/tmp/defaults.json','utf-8')); \
  const lines = [ \
    'CONFIG_AGENT_SERVER_PORT=' + c.ports.agentServer, \
    'CONFIG_AUTOMATION_PORT=' + c.ports.automation, \
    'CONFIG_PROXY_PORT=' + c.ports.proxy, \
    'CONFIG_VSCODE_PORT=' + c.ports.vscode, \
    'CONFIG_STATE_SUBDIR=' + c.paths.stateSubdir, \
    'CONFIG_CONVERSATIONS=' + c.paths.conversations, \
    'CONFIG_BASH_EVENTS=' + c.paths.bashEvents, \
    'CONFIG_AUTOMATION_DB=' + c.paths.automationDb, \
    'CONFIG_CANVAS_BASE_PATH=' + c.paths.canvasBasePath, \
    'CONFIG_VSCODE_BASE_PATH=' + c.paths.vscodeBasePath, \
    'CONFIG_POSTHOG_API_KEY=' + c.telemetry.posthogApiKey, \
    'CONFIG_POSTHOG_HOST=' + c.telemetry.posthogHost, \
  ]; \
  require('fs').writeFileSync('/tmp/defaults.env', lines.join('\n') + '\n'); \
"

# ── Stage 2: Combined image ──────────────────────────────────────────────────
FROM ${AGENT_SERVER_IMAGE} AS final

ARG AUTOMATION_VERSION
ARG AGENT_SERVER_VERSION
ARG AGENT_SERVER_SDK_GIT_REF=""
ARG OPENHANDS_BUILD_GIT_SHA=unknown
ARG OPENHANDS_BUILD_GIT_REF=unknown
ARG VITE_BASE_PATH="/canvas"
ARG VITE_POSTHOG_API_KEY=""

ARG AGENT_CANVAS_VERSION=dev
LABEL org.opencontainers.image.title="agent-canvas"
LABEL org.opencontainers.image.description="All-in-one agent-canvas: Agent Server + Automation + Frontend"
LABEL org.opencontainers.image.source="https://github.com/OpenHands/OpenHands"
LABEL org.opencontainers.image.version="${AGENT_CANVAS_VERSION}"
LABEL org.opencontainers.image.revision="${OPENHANDS_BUILD_GIT_SHA}"

ENV AGENT_CANVAS_BUILD_GIT_SHA=${OPENHANDS_BUILD_GIT_SHA}
ENV AGENT_CANVAS_BUILD_GIT_REF=${OPENHANDS_BUILD_GIT_REF}
ENV AGENT_CANVAS_BASE_PATH=${VITE_BASE_PATH}
ENV VITE_POSTHOG_API_KEY=${VITE_POSTHOG_API_KEY}

USER root

# Refresh inherited packages so the final image includes available security
# fixes. asyncpg publishes wheels for the supported Python and architectures
# and implements the PostgreSQL protocol directly, so no libpq package is needed.
ARG DEBIAN_SNAPSHOT=20260930T000000Z
RUN if command -v apt-get >/dev/null 2>&1; then \
      printf '%s\n' \
        'Types: deb' \
        "URIs: http://snapshot.debian.org/archive/debian/${DEBIAN_SNAPSHOT}/" \
        'Suites: trixie' \
        'Components: main' \
        'Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg' \
        'Check-Valid-Until: no' \
        '' \
        'Types: deb' \
        "URIs: http://snapshot.debian.org/archive/debian-security/${DEBIAN_SNAPSHOT}/" \
        'Suites: trixie-security' \
        'Components: main' \
        'Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg' \
        'Check-Valid-Until: no' \
        > /etc/apt/sources.list.d/debian.sources && \
      apt-get update && \
      apt-get upgrade -y --no-install-recommends && \
      rm -rf /var/lib/apt/lists/*; \
    fi

# Install automation server and the tool models its SDK clients deserialize.
# Match openhands-tools to the SDK already provided by the agent-server image,
# just as the local Canvas launcher does. Pin openhands-agent-server too: it
# arrives via openhands-workspace, and left unpinned the resolver downgraded it
# to dodge an openai conflict (#17531).
RUN uv pip install --system "openhands-automation==${AUTOMATION_VERSION}" "openhands-tools==${AGENT_SERVER_VERSION}" "openhands-agent-server==${AGENT_SERVER_VERSION}" 2>/dev/null \
    || pip install --no-cache-dir "openhands-automation==${AUTOMATION_VERSION}" "openhands-tools==${AGENT_SERVER_VERSION}" "openhands-agent-server==${AGENT_SERVER_VERSION}"

RUN if [ -n "${AGENT_SERVER_SDK_GIT_REF}" ]; then \
      BASE_GIT_URL="git+https://github.com/OpenHands/software-agent-sdk@${AGENT_SERVER_SDK_GIT_REF}" && \
      uv pip install --system --force-reinstall \
        "${BASE_GIT_URL}#subdirectory=openhands-sdk" \
        "${BASE_GIT_URL}#subdirectory=openhands-tools" \
        "${BASE_GIT_URL}#subdirectory=openhands-workspace"; \
    fi

# Copy the frontend build output.
# react-router.config.ts unpacks build/client/ into build/ for non-Vercel builds.
COPY --from=frontend-build /build/build /opt/agent-canvas/frontend

# Copy the static-server scripts and their production runtime deps.
COPY scripts/static-server.mjs /opt/agent-canvas/static-server.mjs
COPY scripts/gemini-live-proxy.mjs /opt/agent-canvas/gemini-live-proxy.mjs
COPY scripts/desktop-proxy.mjs /opt/agent-canvas/desktop-proxy.mjs
COPY scripts/media-gallery.mjs /opt/agent-canvas/media-gallery.mjs
COPY scripts/bind-host.mjs /opt/agent-canvas/bind-host.mjs
COPY scripts/proxy-utils.mjs /opt/agent-canvas/proxy-utils.mjs
# static-server.mjs mounts the MARS web bridge, which pulls in these modules.
COPY scripts/http-body.mjs /opt/agent-canvas/http-body.mjs
COPY scripts/mars-web-bridge.mjs /opt/agent-canvas/mars-web-bridge.mjs
COPY scripts/mars-tunnel-bridge.mjs /opt/agent-canvas/mars-tunnel-bridge.mjs
COPY scripts/mars-api.mjs /opt/agent-canvas/mars-api.mjs
COPY scripts/mars-credentials.mjs /opt/agent-canvas/mars-credentials.mjs
COPY scripts/mars-secret-store.mjs /opt/agent-canvas/mars-secret-store.mjs
COPY scripts/mars-oauth.mjs /opt/agent-canvas/mars-oauth.mjs
COPY scripts/mars-session.mjs /opt/agent-canvas/mars-session.mjs
COPY scripts/tunnel-client.mjs /opt/agent-canvas/tunnel-client.mjs
COPY scripts/tunnel-registry.mjs /opt/agent-canvas/tunnel-registry.mjs
COPY --from=frontend-build /build/node_modules/ws /opt/agent-canvas/node_modules/ws
COPY --from=frontend-build /build/node_modules/httpxy /opt/agent-canvas/node_modules/httpxy
COPY --from=frontend-build /build/node_modules/sirv /opt/agent-canvas/node_modules/sirv
COPY --from=frontend-build /build/node_modules/@polka /opt/agent-canvas/node_modules/@polka
COPY --from=frontend-build /build/node_modules/mrmime /opt/agent-canvas/node_modules/mrmime
COPY --from=frontend-build /build/node_modules/totalist /opt/agent-canvas/node_modules/totalist
# The agent-server reads public skills from the package the frontend bundles
# (EXTENSIONS_PATH in entrypoint.sh) instead of cloning the extensions repo.
COPY --from=frontend-build /build/node_modules/@openhands/extensions /opt/agent-canvas/node_modules/@openhands/extensions

# Copy the runtime-services-info builder (entrypoint.sh runs it as a CLI to
# emit the agent's <RUNTIME_SERVICES> block; same builder the dev stack uses).
COPY scripts/runtime-services-info.mjs /opt/agent-canvas/runtime-services-info.mjs

# Persisted conversations created before the client_tools migration still
# import canvas_ui_tool by qualname. Keep the compatibility module available;
# new conversations define canvas_ui_control through a JSON client tool.
COPY tools/ /opt/agent-canvas/tools/

# Copy generated defaults.env (from config/defaults.json via config-gen stage)
COPY --from=config-gen /tmp/defaults.env /opt/agent-canvas/defaults.env

# Copy the entrypoint
COPY docker/entrypoint.sh /opt/agent-canvas/entrypoint.sh
RUN chmod +x /opt/agent-canvas/entrypoint.sh

# Install Strix security pentesting CLI (from baobabstack-code/strix) so
# OpenHands can run exploit-verified security scans via the unified LiteLLM proxy.
RUN uv pip install --system --no-deps "git+https://github.com/baobabstack-code/strix.git" 2>/dev/null \
    || pip install --no-cache-dir --no-deps "git+https://github.com/baobabstack-code/strix.git" \
    || true

# Install FFmpeg + HyperFrames + ffmpeg-skill + Hypit + Remotion + edge-tts (pinned >=7-day-old releases) so
# OpenHands can generate voiceovers, fetch keyless stock B-roll, render React/HTML/SVML videos, and edit/verify MP4s.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/* && \
    npm install -g hyperframes@0.10.57 ffmpeg-skill@4.40.43 @hypit/hypit@0.3.8 remotion@4.0.550 @remotion/cli@4.0.550 && \
    (uv pip install --system edge-tts==7.4.2 2>/dev/null || pip install --no-cache-dir edge-tts==7.4.2)

# Optional virtual desktop (TigerVNC + Xfce + noVNC + Chromium).
# Nothing starts at boot unless OPENHANDS_DESKTOP=true is set at runtime.
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    tigervnc-standalone-server xfce4-panel xfwm4 xfdesktop4 xfce4-settings xfce4-terminal \
    dbus-x11 x11-xserver-utils x11-utils xauth fonts-dejavu-core novnc websockify chromium && \
    mkdir -p /tmp/.X11-unix && chmod 1777 /tmp/.X11-unix && \
    rm -rf /var/lib/apt/lists/*

# Install Playwright core + MCP server (pinned >=7-day-old releases from 2026-12-17),
# reusing system /usr/bin/chromium so no duplicate browser binaries are downloaded.
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium
RUN npm install -g playwright-core@1.66.1 @playwright/mcp@0.0.88 && \
    playwright-mcp --help >/dev/null

COPY --chmod=0755 scripts/generate-media.mjs /usr/local/bin/generate-media
COPY --chmod=0755 scripts/fetch-broll.mjs /usr/local/bin/fetch-broll

# Pre-create persistence directories with correct ownership so the
# openhands user can write to them even when Docker creates anonymous
# volumes (which default to root).
RUN mkdir -p /home/openhands/.openhands/agent-canvas/conversations \
             /home/openhands/.openhands/agent-canvas/bash_events \
             /home/openhands/.openhands/agent-canvas/workspaces \
             /home/openhands/.openhands/automation \
             /home/openhands/.openhands/skills/autonomous-factory \
             /home/openhands/.openhands/skills/video-studio \
             /projects/.playwright-artifacts && \
    chmod 755 /home/openhands && \
    chown -R openhands:openhands /home/openhands/.openhands /projects

COPY --chown=openhands:openhands tools/autonomous-factory/SKILL.md /home/openhands/.openhands/skills/autonomous-factory/SKILL.md
COPY --chown=openhands:openhands tools/video-studio/SKILL.md /home/openhands/.openhands/skills/video-studio/SKILL.md
COPY --chown=openhands:openhands tools/aas-skills/ /home/openhands/.openhands/skills/

# Also stage every factory skill outside the /home/openhands/.openhands volume
# so entrypoint.sh syncs them on boot even when a persistent volume is mounted.
COPY --chown=openhands:openhands tools/autonomous-factory/SKILL.md /opt/agent-canvas/bundled-skills/autonomous-factory/SKILL.md
COPY --chown=openhands:openhands tools/video-studio/SKILL.md /opt/agent-canvas/bundled-skills/video-studio/SKILL.md
COPY --chown=openhands:openhands tools/video-studio/archify/ /opt/agent-canvas/bundled-skills/archify-pr/
COPY --chown=openhands:openhands tools/video-studio/ghost-editor/ /opt/agent-canvas/bundled-skills/ghost-editor/
COPY --chown=openhands:openhands tools/video-studio/openmontage/ /opt/agent-canvas/bundled-skills/openmontage/
COPY --chown=openhands:openhands tools/video-studio/viral-drama-studio/ /opt/agent-canvas/bundled-skills/viral-drama-studio/
COPY --chown=openhands:openhands tools/playwright-browser-qa/ /opt/agent-canvas/bundled-skills/playwright-browser-qa/
COPY --chown=openhands:openhands tools/mobile-factory/expo-mobile-factory/ /opt/agent-canvas/bundled-skills/expo-mobile-factory/
COPY --chown=openhands:openhands tools/mobile-factory/expo-official/ /opt/agent-canvas/bundled-skills/
COPY --chown=openhands:openhands tools/aas-skills/ /opt/agent-canvas/bundled-skills/

# Fetch full directing-stickman-videos Autopilot engine via shallow sparse checkout
# (keeps OpenHands git lightweight while bundling scripts, references, fonts, core B1/B2/B3/B7/B9 assets, and canvas/sharp runtime).
RUN git clone --depth=1 --filter=blob:none --sparse https://github.com/baobabstack-code/stickman-video-director.git /tmp/stickman-repo && \
    cd /tmp/stickman-repo && \
    git sparse-checkout set --no-cone \
      /skills/directing-stickman-videos/SKILL.md \
      /skills/directing-stickman-videos/package.json \
      /skills/directing-stickman-videos/package-lock.json \
      /skills/directing-stickman-videos/scripts/ \
      /skills/directing-stickman-videos/references/ \
      /skills/directing-stickman-videos/assets/fonts/ \
      /skills/directing-stickman-videos/assets/style-previews/ \
      /skills/directing-stickman-videos/assets/thumbnail-templates/ \
      /skills/directing-stickman-videos/assets/b1/ \
      /skills/directing-stickman-videos/assets/b2/ \
      /skills/directing-stickman-videos/assets/b3/ \
      /skills/directing-stickman-videos/assets/b7/ \
      /skills/directing-stickman-videos/assets/b9/ && \
    mkdir -p /opt/agent-canvas/bundled-skills/directing-stickman-videos && \
    cp -a /tmp/stickman-repo/skills/directing-stickman-videos/. /opt/agent-canvas/bundled-skills/directing-stickman-videos/ && \
    rm -rf /tmp/stickman-repo && \
    cd /opt/agent-canvas/bundled-skills/directing-stickman-videos && \
    npm ci --omit=dev --no-audit --no-fund && \
    node scripts/autopilot.mjs doctor && \
    chown -R openhands:openhands /opt/agent-canvas/bundled-skills/directing-stickman-videos

# Fetch explainer-video (133 Three.js & Canvas explainer styles + MCP server), reusing system /usr/bin/chromium.
RUN git clone --depth=1 https://github.com/baobabstack-code/explainer-video.git /opt/agent-canvas/explainer-video && \
    cd /opt/agent-canvas/explainer-video && \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci --omit=dev --no-audit --no-fund && \
    node core/cli.mjs --help >/dev/null && \
    mkdir -p /opt/agent-canvas/bundled-skills/explainer-video /home/openhands/.cache/doorlessai && \
    cp -a /opt/agent-canvas/explainer-video/skills/explainer-video/. /opt/agent-canvas/bundled-skills/explainer-video/ && \
    ln -s /opt/agent-canvas/explainer-video /home/openhands/.cache/doorlessai/explainer-video && \
    chown -R openhands:openhands /opt/agent-canvas/explainer-video /opt/agent-canvas/bundled-skills/explainer-video /home/openhands/.cache/doorlessai

# Fetch 12 LinkedIn marketing skills (pure markdown, zero runtime deps).
RUN git clone --depth=1 https://github.com/baobabstack-code/linkedin-skills.git /tmp/linkedin-skills && \
    cp -a /tmp/linkedin-skills/skills/. /opt/agent-canvas/bundled-skills/ && \
    rm -rf /tmp/linkedin-skills && \
    chown -R openhands:openhands /opt/agent-canvas/bundled-skills/linkedin-*

USER openhands

# Persistence volumes:
#   /home/openhands/.openhands — settings, secrets, conversations, automation DB
#   /projects                  — user code the agent can read/edit
# Bind-mount these for data to survive container restarts:
#   docker run -v ~/.openhands:/home/openhands/.openhands -v ~/projects:/projects ...
VOLUME ["/home/openhands/.openhands", "/projects"]

# The entrypoint starts all services and the ingress proxy.
# Port 8000 is the unified entry point.
EXPOSE 8000

ENTRYPOINT ["tini", "--", "/opt/agent-canvas/entrypoint.sh"]
