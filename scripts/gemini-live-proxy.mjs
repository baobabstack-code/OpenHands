import { timingSafeEqual } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";

const GEMINI_LIVE_WS_BASE =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

const DEFAULT_GEMINI_LIVE_MODEL = "gemini-live-1";
const LIVE_VOICE_PATH = "/api/live-voice";
const LIVE_VOICE_STATUS_PATH = "/api/live-voice/status";

function keysMatch(expected, provided) {
  if (!expected) return true;
  if (!provided || typeof provided !== "string") return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function extractSessionKey(req, parsedUrl) {
  const headerKey = req.headers["x-session-api-key"];
  if (typeof headerKey === "string" && headerKey) return headerKey;
  return parsedUrl.searchParams.get("session_api_key") || "";
}

/**
 * Mounts a server-side WebSocket proxy for Google's Gemini Live API
 * (`BidiGenerateContent`) so GEMINI_API_KEY stays on the server and is never
 * exposed to the browser.
 */
export function mountGeminiLiveProxy({ sessionApiKey = null } = {}) {
  const wss = new WebSocketServer({ noServer: true });

  const getApiKey = () => (process.env.GEMINI_API_KEY || "").trim();
  const getModel = () =>
    (process.env.GEMINI_LIVE_MODEL || DEFAULT_GEMINI_LIVE_MODEL).trim();

  function handleHttp(req, res) {
    const rawUrl = req.url ?? "/";
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl, "http://localhost");
    } catch {
      return false;
    }

    if (parsedUrl.pathname !== LIVE_VOICE_STATUS_PATH) {
      return false;
    }

    if (!keysMatch(sessionApiKey, extractSessionKey(req, parsedUrl))) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return true;
    }

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        enabled: Boolean(getApiKey()),
        model: getModel(),
      }),
    );
    return true;
  }

  function handleUpgrade(req, socket, head) {
    const rawUrl = req.url ?? "/";
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl, "http://localhost");
    } catch {
      return false;
    }

    if (parsedUrl.pathname !== LIVE_VOICE_PATH) {
      return false;
    }

    if (!keysMatch(sessionApiKey, extractSessionKey(req, parsedUrl))) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return true;
    }

    const apiKey = getApiKey();
    if (!apiKey) {
      socket.write("HTTP/1.1 503 Service Unavailable\r\n\r\n");
      socket.destroy();
      return true;
    }

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      const upstreamUrl = `${GEMINI_LIVE_WS_BASE}?key=${encodeURIComponent(apiKey)}`;
      const upstreamWs = new WebSocket(upstreamUrl);
      const pendingMessages = [];

      const closeBoth = (code = 1000, reason = "") => {
        const safeCode = code >= 1000 && code <= 4999 && code !== 1005 && code !== 1006 ? code : 1000;
        if (
          clientWs.readyState === WebSocket.OPEN ||
          clientWs.readyState === WebSocket.CONNECTING
        ) {
          try {
            clientWs.close(safeCode, reason.slice(0, 120));
          } catch {
            clientWs.terminate();
          }
        }
        if (
          upstreamWs.readyState === WebSocket.OPEN ||
          upstreamWs.readyState === WebSocket.CONNECTING
        ) {
          try {
            upstreamWs.close();
          } catch {
            upstreamWs.terminate();
          }
        }
      };

      upstreamWs.on("open", () => {
        while (pendingMessages.length > 0) {
          const msg = pendingMessages.shift();
          if (upstreamWs.readyState === WebSocket.OPEN) {
            upstreamWs.send(msg);
          }
        }
      });

      upstreamWs.on("message", (data) => {
        if (clientWs.readyState === WebSocket.OPEN) {
          // Gemini Live frames are JSON; forward as UTF-8 text so browser receives string.
          const text = typeof data === "string" ? data : data.toString("utf8");
          clientWs.send(text);
        }
      });

      upstreamWs.on("close", (code, reasonBuf) => {
        const reason = reasonBuf ? reasonBuf.toString("utf8") : "";
        closeBoth(code, reason);
      });

      upstreamWs.on("error", () => {
        closeBoth(1011, "Upstream Gemini Live connection error");
      });

      clientWs.on("message", (data) => {
        const text = typeof data === "string" ? data : data.toString("utf8");
        if (upstreamWs.readyState === WebSocket.OPEN) {
          upstreamWs.send(text);
        } else if (upstreamWs.readyState === WebSocket.CONNECTING) {
          pendingMessages.push(text);
        }
      });

      clientWs.on("close", () => closeBoth(1000));
      clientWs.on("error", () => closeBoth(1011));
    });

    return true;
  }

  function dispose() {
    for (const client of wss.clients) {
      try {
        client.close();
      } catch {
        client.terminate();
      }
    }
    wss.close();
  }

  return { handleHttp, handleUpgrade, dispose };
}
