#!/usr/bin/env node
/**
 * Session-key-authenticated reverse proxy for the optional OpenHands virtual
 * desktop (TigerVNC + Xfce + noVNC).
 *
 * Mounts behind static-server.mjs at DESKTOP_BASE_PATH (default: /desktop):
 *   GET  /desktop/health  → 200 {"ok":true}
 *   POST /desktop/unlock  → verifies SESSION_API_KEY, sets signed cookie
 *   GET  /desktop/logout  → clears cookie and redirects to /desktop/
 *   GET  /desktop/?token= → verifies SESSION_API_KEY, sets signed cookie
 *   *    /desktop/*       → strips /desktop prefix and proxies HTTP/WS to noVNC
 */

import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createProxyServer } from "httpxy";

const DESKTOP_PROXY_PORT = Number.parseInt(
  process.env.DESKTOP_PROXY_PORT || "6081",
  10,
);
const NOVNC_PORT = Number.parseInt(process.env.NOVNC_PORT || "6080", 10);
const BASE_PATH = (process.env.DESKTOP_BASE_PATH || "/desktop").replace(
  /\/+$/,
  "",
);
const SESSION_API_KEY = process.env.SESSION_API_KEY || "";
const COOKIE_NAME = "oh_desktop_session";
const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 7;
const NOVNC_TARGET = `http://127.0.0.1:${NOVNC_PORT}`;
const WS_PATH_PARAM = `${BASE_PATH.replace(/^\/+/, "")}/websockify`;
const VNC_REDIRECT = `${BASE_PATH}/vnc.html?path=${encodeURIComponent(WS_PATH_PARAM)}&autoconnect=true&resize=scale`;

function constantTimeEquals(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function signSession() {
  const exp = Math.floor(Date.now() / 1000) + COOKIE_MAX_AGE_S;
  const payload = Buffer.from(JSON.stringify({ exp }), "utf8").toString(
    "base64url",
  );
  const sig = createHmac("sha256", SESSION_API_KEY)
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

function verifySession(cookieVal) {
  if (!SESSION_API_KEY || !cookieVal || !cookieVal.includes(".")) return false;
  const dot = cookieVal.lastIndexOf(".");
  const payload = cookieVal.slice(0, dot);
  const sig = cookieVal.slice(dot + 1);
  const expected = createHmac("sha256", SESSION_API_KEY)
    .update(payload)
    .digest("hex");
  if (!constantTimeEquals(sig, expected)) return false;
  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );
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

function isAuthenticated(req) {
  const cookies = parseCookies(req.headers.cookie);
  if (verifySession(cookies[COOKIE_NAME])) return true;
  const headerKey = req.headers["x-session-api-key"];
  if (typeof headerKey === "string" && constantTimeEquals(headerKey, SESSION_API_KEY)) {
    return true;
  }
  const auth = req.headers.authorization;
  if (
    typeof auth === "string" &&
    auth.startsWith("Bearer ") &&
    constantTimeEquals(auth.slice(7).trim(), SESSION_API_KEY)
  ) {
    return true;
  }
  return false;
}

function buildCookieHeader(req, value, maxAge) {
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  const secure = proto === "https" ? "; Secure" : "";
  return `${COOKIE_NAME}=${value}; Path=${BASE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function unlockPageHtml(errorMessage = "") {
  const errHtml = errorMessage
    ? `<p class="err">${errorMessage.replace(/[<>&"]/g, "")}</p>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>OpenHands Desktop</title>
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
    button:hover { background: #4f46e5; }
  </style>
</head>
<body>
  <main class="card">
    <h1>OpenHands Desktop</h1>
    <p>Enter your OpenHands Session API Key (<code>LOCAL_BACKEND_API_KEY</code>) to access the virtual desktop.</p>
    ${errHtml}
    <form method="POST" action="${BASE_PATH}/unlock">
      <label for="token">Session API Key</label>
      <input id="token" name="token" type="password" autocomplete="current-password" required autofocus />
      <button type="submit">Unlock Desktop</button>
    </form>
  </main>
</body>
</html>`;
}

function readFormBody(req, maxBytes = 8192) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function stripBasePath(rawUrl) {
  const qIdx = rawUrl.indexOf("?");
  const pathname = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const search = qIdx >= 0 ? rawUrl.slice(qIdx) : "";
  const stripped = pathname.startsWith(BASE_PATH)
    ? pathname.slice(BASE_PATH.length) || "/"
    : pathname || "/";
  return `${stripped}${search}`;
}

const proxy = createProxyServer({
  ws: true,
  changeOrigin: true,
});

proxy.on("error", (err, _req, resOrSocket) => {
  if (resOrSocket && typeof resOrSocket.writeHead === "function") {
    if (!resOrSocket.headersSent) {
      resOrSocket.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
      resOrSocket.end(`Desktop proxy error: ${err.message}`);
    } else {
      resOrSocket.destroy();
    }
  } else if (resOrSocket && typeof resOrSocket.destroy === "function") {
    resOrSocket.destroy();
  }
});

const server = createServer(async (req, res) => {
  const rawUrl = req.url || "/";
  const parsed = new URL(rawUrl, "http://127.0.0.1");
  const pathname = parsed.pathname;

  if (pathname === `${BASE_PATH}/health`) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end('{"ok":true}');
    return;
  }

  if (pathname === `${BASE_PATH}/logout`) {
    res.writeHead(302, {
      "Set-Cookie": buildCookieHeader(req, "", 0),
      Location: `${BASE_PATH}/`,
    });
    res.end();
    return;
  }

  if (pathname === `${BASE_PATH}/unlock` && req.method === "POST") {
    try {
      const body = await readFormBody(req);
      const params = new URLSearchParams(body);
      const token = (params.get("token") || "").trim();
      if (SESSION_API_KEY && constantTimeEquals(token, SESSION_API_KEY)) {
        res.writeHead(302, {
          "Set-Cookie": buildCookieHeader(req, signSession(), COOKIE_MAX_AGE_S),
          Location: VNC_REDIRECT,
        });
        res.end();
        return;
      }
      res.writeHead(401, { "Content-Type": "text/html; charset=utf-8" });
      res.end(unlockPageHtml("Invalid Session API Key."));
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad Request");
    }
    return;
  }

  if (pathname === BASE_PATH || pathname === `${BASE_PATH}/`) {
    const queryToken = parsed.searchParams.get("token");
    if (queryToken && SESSION_API_KEY && constantTimeEquals(queryToken, SESSION_API_KEY)) {
      res.writeHead(302, {
        "Set-Cookie": buildCookieHeader(req, signSession(), COOKIE_MAX_AGE_S),
        Location: VNC_REDIRECT,
      });
      res.end();
      return;
    }
    if (isAuthenticated(req)) {
      res.writeHead(302, { Location: VNC_REDIRECT });
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(unlockPageHtml());
    return;
  }

  if (!isAuthenticated(req)) {
    res.writeHead(401, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Unauthorized");
    return;
  }

  req.url = stripBasePath(rawUrl);
  try {
    await proxy.web(req, res, { target: NOVNC_TARGET });
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Desktop proxy error: ${err instanceof Error ? err.message : String(err)}`);
    } else {
      res.destroy();
    }
  }
});

server.on("upgrade", (req, socket, head) => {
  if (!isAuthenticated(req)) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  req.url = stripBasePath(req.url || "/");
  proxy.ws(req, socket, { target: NOVNC_TARGET }, head).catch(() => {
    socket.destroy();
  });
});

server.listen(DESKTOP_PROXY_PORT, "127.0.0.1", () => {
  console.log(
    `[desktop-proxy] Listening on http://127.0.0.1:${DESKTOP_PROXY_PORT}${BASE_PATH} -> ${NOVNC_TARGET}`,
  );
});
