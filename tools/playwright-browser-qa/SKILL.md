---
name: playwright-browser-qa
description: "Automate headless Chromium via the connected playwright MCP server or playwright-core for live web app QA, E2E verification, console/network inspection, screenshots, PDFs, and scripted browser demo video recording. Reuses system /usr/bin/chromium (no extra browser downloads)."
---

# Playwright Browser QA & Recording

System Chromium is preinstalled at `/usr/bin/chromium` with:

- `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`

**NEVER run `npx playwright install`** — it wastes disk and downloads duplicate browsers. Always reuse the preinstalled `/usr/bin/chromium`.

## 1. Live Web App Verification (Playwright MCP)

Use the connected `playwright` MCP server for interactive QA on deployed URLs and local dev servers:

- `browser_navigate` — open a URL and wait for load.
- `browser_snapshot` — read the structured accessibility tree / DOM refs (faster and cheaper than screenshots).
- `browser_click` / `browser_type` — exercise real buttons, forms, navigation, and auth flows using snapshot refs.
- `browser_console_messages` — catch uncaught exceptions, React errors, and failed hydration before claiming a UI works.
- `browser_network_requests` — verify API calls return expected `2xx` responses (no silent `404`/`500`/CORS failures).
- `browser_take_screenshot` — capture visual proof (saved to `/projects/.playwright-artifacts` when no explicit path is given).
- `browser_pdf_save` — export clean PDF reports or proposals from rendered HTML.

The MCP server runs headless with `--isolated`, `--no-sandbox`, `1280x720` viewport, and `--idle-timeout 120000` (0 idle RAM when unused).

## 2. Automated E2E QA & Scripted Demo Recording (`playwright-core`)

For repeatable E2E checks or clean UI walkthrough videos, use the globally installed `playwright-core`:

```js
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const recordingsDir = "/projects/<project>/recordings";
mkdirSync(recordingsDir, { recursive: true });

const browser = await chromium.launch({
  executablePath:
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
});

const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: recordingsDir, size: { width: 1280, height: 720 } },
});

const page = await context.newPage();
const consoleErrors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});

await page.goto("https://your-app.example.com", { waitUntil: "networkidle" });
// Interact with the real UI (assert headings, fill forms, navigate routes)...

await context.close(); // Finalizes the .webm video file
await browser.close();

if (consoleErrors.length) {
  console.error("Console errors:", consoleErrors);
  process.exitCode = 1;
}
```

### Converting Recordings to Playable MP4 & Verifying

Convert the recorded `.webm` to a fast-start H.264 MP4, verify it with `ffprobe`, and share the gallery URL:

```bash
ffmpeg -y -i "/projects/<project>/recordings/<video>.webm" \
  -c:v libx264 -preset veryfast -threads 0 -pix_fmt yuv420p \
  -movflags +faststart \
  "/projects/<project>/recordings/demo.mp4"

ffprobe -v error -show_entries format=duration,size -show_streams "/projects/<project>/recordings/demo.mp4"
```

Always report:

1. Exact verified file path and `ffprobe` duration/resolution/size (never claim a recording succeeded without running `ffprobe`).
2. Browser preview link: `https://openhands.baobabstack.duckdns.org/media/` (which automatically indexes MP4s under `/projects/` with HTTP `206` seeking).
