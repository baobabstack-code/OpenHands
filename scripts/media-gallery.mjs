#!/usr/bin/env node
/**
 * Session-key-authenticated Video & Media Gallery for OpenHands.
 *
 * Zero external dependencies (Node.js built-ins only) so it stays tiny and
 * safe inside the Docker image.
 *
 * Mounts behind static-server.mjs at MEDIA_BASE_PATH (default: /media):
 *   GET  /media/health     → 200 {"ok":true}
 *   POST /media/unlock     → verifies SESSION_API_KEY, sets signed cookie
 *   GET  /media/logout     → clears cookie and redirects to /media/
 *   GET  /media/?token=    → verifies SESSION_API_KEY, sets signed cookie
 *   GET  /media/api/files  → lists media files newest-first (auth required)
 *   GET  /media/file       → streams file with HTTP 206 Range support (auth required)
 */

import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_PORT = Number.parseInt(process.env.MEDIA_GALLERY_PORT || "6082", 10);
const DEFAULT_BASE_PATH = (process.env.MEDIA_BASE_PATH || "/media").replace(/\/+$/, "");
const DEFAULT_SESSION_KEY = process.env.SESSION_API_KEY || "";
const DEFAULT_ROOTS = (
  process.env.MEDIA_ROOTS ||
  "/projects,/home/openhands/.openhands/agent-canvas/workspaces"
)
  .split(",")
  .map((p) => p.trim())
  .filter(Boolean);

const COOKIE_NAME = "oh_media_session";
const DESKTOP_COOKIE_NAME = "oh_desktop_session";
const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 7;
const MAX_DEPTH = 6;
const MAX_FILES = 200;
const SKIP_DIRS = new Set(["node_modules", ".git", ".venv", "__pycache__", ".next", "dist"]);

const MIME_BY_EXT = {
  ".mp4": { mime: "video/mp4", kind: "video" },
  ".webm": { mime: "video/webm", kind: "video" },
  ".mov": { mime: "video/quicktime", kind: "video" },
  ".m4v": { mime: "video/mp4", kind: "video" },
  ".mp3": { mime: "audio/mpeg", kind: "audio" },
  ".wav": { mime: "audio/wav", kind: "audio" },
  ".png": { mime: "image/png", kind: "image" },
  ".jpg": { mime: "image/jpeg", kind: "image" },
  ".jpeg": { mime: "image/jpeg", kind: "image" },
  ".webp": { mime: "image/webp", kind: "image" },
};

function constantTimeEquals(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function signSession(sessionKey) {
  const exp = Math.floor(Date.now() / 1000) + COOKIE_MAX_AGE_S;
  const payload = Buffer.from(JSON.stringify({ exp }), "utf8").toString("base64url");
  const sig = createHmac("sha256", sessionKey).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

function verifySession(cookieVal, sessionKey) {
  if (!sessionKey || !cookieVal || !cookieVal.includes(".")) return false;
  const dot = cookieVal.lastIndexOf(".");
  const payload = cookieVal.slice(0, dot);
  const sig = cookieVal.slice(dot + 1);
  const expected = createHmac("sha256", sessionKey).update(payload).digest("hex");
  if (!constantTimeEquals(sig, expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return Number(data.exp) > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function parseCookies(headerValue) {
  const out = {};
  if (!headerValue) return out;
  for (const part of headerValue.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) {
      out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
    }
  }
  return out;
}

function isAuthenticated(req, sessionKey) {
  if (!sessionKey) return false;
  const cookies = parseCookies(req.headers.cookie);
  if (verifySession(cookies[COOKIE_NAME], sessionKey)) return true;
  if (verifySession(cookies[DESKTOP_COOKIE_NAME], sessionKey)) return true;
  const headerKey = req.headers["x-session-api-key"];
  if (typeof headerKey === "string" && constantTimeEquals(headerKey, sessionKey)) {
    return true;
  }
  const auth = req.headers.authorization;
  if (
    typeof auth === "string" &&
    auth.startsWith("Bearer ") &&
    constantTimeEquals(auth.slice(7).trim(), sessionKey)
  ) {
    return true;
  }
  return false;
}

function buildCookieHeader(req, basePath, value, maxAge) {
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  const secure = proto === "https" ? "; Secure" : "";
  return `${COOKIE_NAME}=${value}; Path=${basePath || "/"}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function sendJson(res, status, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function sendHtml(res, status, html, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": Buffer.byteLength(html),
    ...extraHeaders,
  });
  res.end(html);
}

function readFormBody(req, maxBytes = 8192) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function scanMediaFiles(roots) {
  const found = [];

  async function walk(rootIdx, rootDir, curDir, depth) {
    if (depth > MAX_DEPTH || found.length >= MAX_FILES * 2) return;
    let entries;
    try {
      entries = await readdir(curDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (found.length >= MAX_FILES * 2) break;
      const name = entry.name;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(name) && !name.startsWith(".")) {
          await walk(rootIdx, rootDir, path.join(curDir, name), depth + 1);
        }
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(name).toLowerCase();
      const meta = MIME_BY_EXT[ext];
      if (!meta) continue;
      const fullPath = path.join(curDir, name);
      try {
        const st = await stat(fullPath);
        if (!st.isFile() || st.size === 0) continue;
        const relPath = path.relative(rootDir, fullPath).split(path.sep).join("/");
        found.push({
          root: rootIdx,
          rootName: path.basename(rootDir) || rootDir,
          path: relPath,
          name,
          kind: meta.kind,
          mime: meta.mime,
          size: st.size,
          mtimeMs: st.mtimeMs,
          mtime: new Date(st.mtimeMs).toISOString(),
        });
      } catch {
        // Ignore transient or unreadable files.
      }
    }
  }

  for (let i = 0; i < roots.length; i++) {
    const resolvedRoot = path.resolve(roots[i]);
    await walk(i, resolvedRoot, resolvedRoot, 0);
  }

  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.slice(0, MAX_FILES);
}

function resolveSafeFile(roots, rootParam, relParam) {
  const rootIdx = Number.parseInt(String(rootParam ?? ""), 10);
  if (!Number.isInteger(rootIdx) || rootIdx < 0 || rootIdx >= roots.length) {
    return null;
  }
  if (typeof relParam !== "string" || !relParam || relParam.includes("\0")) {
    return null;
  }
  const rootDir = path.resolve(roots[rootIdx]);
  const target = path.resolve(rootDir, relParam);
  const rootPrefix = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;
  if (!target.startsWith(rootPrefix)) {
    return null;
  }
  return target;
}

function unlockPageHtml(basePath, errorMessage = "") {
  const errHtml = errorMessage
    ? `<p class="err">${errorMessage.replace(/[<>&"]/g, "")}</p>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>OpenHands Video Gallery</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0b0d14;
      color: #f3f5fa;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: #141826;
      border: 1px solid #232a3d;
      border-radius: 14px;
      padding: 28px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }
    h1 { margin: 0 0 8px; font-size: 22px; }
    p { margin: 0 0 18px; color: #a6b0c3; font-size: 14px; line-height: 1.5; }
    .err { color: #fca5a5; margin-bottom: 12px; }
    label { display: block; font-size: 13px; color: #cbd5e1; margin-bottom: 6px; }
    input {
      width: 100%;
      padding: 11px 12px;
      border-radius: 8px;
      border: 1px solid #2e3750;
      background: #0f1320;
      color: #f3f5fa;
      font-size: 14px;
      margin-bottom: 16px;
    }
    button {
      width: 100%;
      padding: 11px 16px;
      border: 0;
      border-radius: 8px;
      background: #6366f1;
      color: #fff;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
    }
    button:hover { background: #5558e6; }
  </style>
</head>
<body>
  <form class="card" method="POST" action="${basePath}/unlock">
    <h1>OpenHands Video &amp; Media Gallery</h1>
    <p>Enter your OpenHands session key to browse, play, and download rendered videos, voiceovers, and images.</p>
    ${errHtml}
    <label for="token">Session API Key</label>
    <input id="token" name="token" type="password" autocomplete="current-password" required autofocus />
    <button type="submit">Unlock Gallery</button>
  </form>
</body>
</html>`;
}

function galleryPageHtml(basePath) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>OpenHands Video &amp; Media Gallery</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #0b0d14;
      color: #f3f5fa;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      justify-content: space-between;
      padding: 16px 24px;
      background: rgba(11, 13, 20, 0.92);
      border-bottom: 1px solid #232a3d;
      backdrop-filter: blur(8px);
    }
    h1 { margin: 0; font-size: 18px; }
    .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    button, a.btn {
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid #2e3750;
      background: #141826;
      color: #e2e8f0;
      font-size: 13px;
      text-decoration: none;
      cursor: pointer;
    }
    button.active { background: #6366f1; border-color: #6366f1; color: #fff; }
    button:hover, a.btn:hover { background: #1e2438; }
    main { padding: 24px; max-width: 1400px; margin: 0 auto; }
    .meta-bar { color: #94a3b8; font-size: 13px; margin-bottom: 16px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
      gap: 18px;
    }
    .card {
      background: #141826;
      border: 1px solid #232a3d;
      border-radius: 12px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .preview {
      background: #090b10;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 200px;
    }
    .preview video, .preview img { width: 100%; max-height: 360px; object-fit: contain; display: block; }
    .preview audio { width: 92%; }
    .info { padding: 14px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
    .title { font-weight: 600; font-size: 14px; word-break: break-word; }
    .sub { font-size: 12px; color: #94a3b8; word-break: break-all; }
    .actions { display: flex; gap: 8px; margin-top: auto; padding-top: 6px; }
    .empty {
      padding: 60px 24px;
      text-align: center;
      color: #94a3b8;
      border: 1px dashed #2e3750;
      border-radius: 12px;
    }
  </style>
</head>
<body>
  <header>
    <h1>OpenHands Video &amp; Media Gallery</h1>
    <div class="controls">
      <button data-filter="all" class="active">All</button>
      <button data-filter="video">Videos</button>
      <button data-filter="audio">Audio</button>
      <button data-filter="image">Images</button>
      <button id="refreshBtn">Refresh</button>
      <a class="btn" href="/canvas/">Canvas</a>
      <a class="btn" href="${basePath}/logout">Log out</a>
    </div>
  </header>
  <main>
    <div id="status" class="meta-bar">Loading media files…</div>
    <div id="grid" class="grid"></div>
  </main>
  <script>
    const BASE = ${JSON.stringify(basePath)};
    let allFiles = [];
    let filter = "all";

    function fmtSize(bytes) {
      if (bytes < 1024) return bytes + " B";
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
      return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    }

    function fileUrl(item) {
      return BASE + "/file?root=" + encodeURIComponent(item.root) + "&path=" + encodeURIComponent(item.path);
    }

    function render() {
      const grid = document.getElementById("grid");
      const status = document.getElementById("status");
      const shown = filter === "all" ? allFiles : allFiles.filter((f) => f.kind === filter);
      status.textContent = shown.length + " item(s) shown (" + allFiles.length + " total)";
      grid.innerHTML = "";
      if (!shown.length) {
        const empty = document.createElement("div");
        empty.className = "empty";
        empty.textContent = "No matching media files found yet. Rendered MP4s, audio, and images in /projects will appear here automatically.";
        grid.appendChild(empty);
        return;
      }
      for (const item of shown) {
        const url = fileUrl(item);
        const card = document.createElement("div");
        card.className = "card";

        const preview = document.createElement("div");
        preview.className = "preview";
        if (item.kind === "video") {
          const v = document.createElement("video");
          v.controls = true;
          v.preload = "metadata";
          v.playsInline = true;
          v.src = url;
          preview.appendChild(v);
        } else if (item.kind === "audio") {
          const a = document.createElement("audio");
          a.controls = true;
          a.preload = "metadata";
          a.src = url;
          preview.appendChild(a);
        } else {
          const img = document.createElement("img");
          img.loading = "lazy";
          img.src = url;
          img.alt = item.name;
          preview.appendChild(img);
        }

        const info = document.createElement("div");
        info.className = "info";
        const title = document.createElement("div");
        title.className = "title";
        title.textContent = item.name;
        const sub = document.createElement("div");
        sub.className = "sub";
        sub.textContent = item.rootName + "/" + item.path + " · " + fmtSize(item.size) + " · " + item.mtime.slice(0, 19).replace("T", " ") + " UTC";

        const actions = document.createElement("div");
        actions.className = "actions";
        const dl = document.createElement("a");
        dl.className = "btn";
        dl.href = url;
        dl.download = item.name;
        dl.textContent = "Download";
        const copyBtn = document.createElement("button");
        copyBtn.textContent = "Copy Link";
        copyBtn.onclick = async () => {
          const full = new URL(url, window.location.origin).toString();
          await navigator.clipboard.writeText(full).catch(() => {});
          copyBtn.textContent = "Copied!";
          setTimeout(() => { copyBtn.textContent = "Copy Link"; }, 1200);
        };
        actions.append(dl, copyBtn);

        info.append(title, sub, actions);
        card.append(preview, info);
        grid.appendChild(card);
      }
    }

    async function loadFiles() {
      const status = document.getElementById("status");
      status.textContent = "Loading media files…";
      try {
        const res = await fetch(BASE + "/api/files");
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        allFiles = data.files || [];
        render();
      } catch (err) {
        status.textContent = "Failed to load media files: " + err.message;
      }
    }

    for (const btn of document.querySelectorAll("button[data-filter]")) {
      btn.onclick = () => {
        for (const b of document.querySelectorAll("button[data-filter]")) b.classList.remove("active");
        btn.classList.add("active");
        filter = btn.getAttribute("data-filter");
        render();
      };
    }
    document.getElementById("refreshBtn").onclick = loadFiles;
    loadFiles();
  </script>
</body>
</html>`;
}

function serveFileWithRange(req, res, filePath, fileStat, mime) {
  const total = fileStat.size;
  const rangeHeader = req.headers.range;
  const baseHeaders = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=60",
  };
  if (rangeHeader && typeof rangeHeader === "string" && rangeHeader.startsWith("bytes=")) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      res.writeHead(416, { "Content-Range": `bytes */${total}` });
      res.end();
      return;
    }
    const start = match[1] === "" ? 0 : Number.parseInt(match[1], 10);
    const end = match[2] === "" ? total - 1 : Math.min(Number.parseInt(match[2], 10), total - 1);
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
      res.writeHead(416, { "Content-Range": `bytes */${total}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      ...baseHeaders,
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Content-Length": end - start + 1,
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    ...baseHeaders,
    "Content-Length": total,
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(filePath).pipe(res);
}

export function createMediaGalleryServer({
  sessionKey = DEFAULT_SESSION_KEY,
  basePath = DEFAULT_BASE_PATH,
  roots = DEFAULT_ROOTS,
} = {}) {
  const normalizedBase = basePath.replace(/\/+$/, "");

  return createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
      const rawPath = reqUrl.pathname;
      const subPath =
        normalizedBase && rawPath.startsWith(normalizedBase)
          ? rawPath.slice(normalizedBase.length) || "/"
          : rawPath;

      if (subPath === "/health") {
        return sendJson(res, 200, { ok: true });
      }

      if (subPath === "/logout") {
        return res.writeHead(302, {
          Location: `${normalizedBase}/`,
          "Set-Cookie": buildCookieHeader(req, normalizedBase, "", 0),
        }).end();
      }

      if (subPath === "/unlock" && req.method === "POST") {
        const body = await readFormBody(req);
        const params = new URLSearchParams(body);
        const token = (params.get("token") || "").trim();
        if (!sessionKey || !constantTimeEquals(token, sessionKey)) {
          return sendHtml(
            res,
            401,
            unlockPageHtml(normalizedBase, "Invalid session key. Please try again."),
          );
        }
        return res.writeHead(302, {
          Location: `${normalizedBase}/`,
          "Set-Cookie": buildCookieHeader(
            req,
            normalizedBase,
            signSession(sessionKey),
            COOKIE_MAX_AGE_S,
          ),
        }).end();
      }

      if (subPath === "/" && reqUrl.searchParams.has("token")) {
        const token = (reqUrl.searchParams.get("token") || "").trim();
        if (sessionKey && constantTimeEquals(token, sessionKey)) {
          return res.writeHead(302, {
            Location: `${normalizedBase}/`,
            "Set-Cookie": buildCookieHeader(
              req,
              normalizedBase,
              signSession(sessionKey),
              COOKIE_MAX_AGE_S,
            ),
          }).end();
        }
        return sendHtml(
          res,
          401,
          unlockPageHtml(normalizedBase, "Invalid session key."),
        );
      }

      const authed = isAuthenticated(req, sessionKey);

      if (subPath === "/api/files") {
        if (!authed) {
          return sendJson(res, 401, { error: "unauthorized" });
        }
        const files = await scanMediaFiles(roots);
        return sendJson(res, 200, { files });
      }

      if (subPath === "/file") {
        if (!authed) {
          return sendJson(res, 401, { error: "unauthorized" });
        }
        const target = resolveSafeFile(
          roots,
          reqUrl.searchParams.get("root"),
          reqUrl.searchParams.get("path"),
        );
        if (!target) {
          return sendJson(res, 403, { error: "forbidden" });
        }
        const ext = path.extname(target).toLowerCase();
        const meta = MIME_BY_EXT[ext];
        if (!meta) {
          return sendJson(res, 403, { error: "unsupported_media_type" });
        }
        let fileStat;
        try {
          fileStat = await stat(target);
        } catch {
          return sendJson(res, 404, { error: "not_found" });
        }
        if (!fileStat.isFile()) {
          return sendJson(res, 404, { error: "not_found" });
        }
        return serveFileWithRange(req, res, target, fileStat, meta.mime);
      }

      if (subPath === "/") {
        if (!authed) {
          return sendHtml(res, 200, unlockPageHtml(normalizedBase));
        }
        return sendHtml(res, 200, galleryPageHtml(normalizedBase));
      }

      return sendJson(res, 404, { error: "not_found" });
    } catch (err) {
      return sendJson(res, 500, { error: "internal_error", message: String(err?.message || err) });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createMediaGalleryServer();
  server.listen(DEFAULT_PORT, "127.0.0.1", () => {
    console.log(
      `[media-gallery] listening on http://127.0.0.1:${DEFAULT_PORT}${DEFAULT_BASE_PATH}`,
    );
  });
}
