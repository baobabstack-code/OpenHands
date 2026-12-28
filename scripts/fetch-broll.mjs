#!/usr/bin/env node
/**
 * fetch-broll — zero-dependency stock video, photo & music fetcher for OpenHands.
 * Supports free Pexels ($PEXELS_API_KEY) and Pixabay ($PIXABAY_API_KEY) APIs.
 *
 * Usage:
 *   fetch-broll --query "coding laptop night" --type video --orientation portrait --out /projects/broll.mp4
 *   fetch-broll --query "upbeat synth" --type photo --out /projects/bg.jpg
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import process from "node:process";

function parseArgs(argv) {
  const args = {
    query: "",
    type: "video",
    orientation: "portrait",
    out: "broll.mp4",
    provider: "auto",
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--query" || flag === "-q") args.query = argv[++i] || "";
    else if (flag === "--type" || flag === "-t") args.type = (argv[++i] || "video").toLowerCase();
    else if (flag === "--orientation") args.orientation = (argv[++i] || "portrait").toLowerCase();
    else if (flag === "--out" || flag === "-o") args.out = argv[++i] || args.out;
    else if (flag === "--provider") args.provider = (argv[++i] || "auto").toLowerCase();
    else if (flag === "--help") {
      console.log(
        "Usage: fetch-broll --query <text> --out <file> [--type video|photo] [--orientation portrait|landscape] [--provider auto|pexels|pixabay]",
      );
      process.exit(0);
    }
  }
  if (!args.query.trim()) {
    console.error("Error: --query is required");
    process.exit(1);
  }
  return args;
}

async function downloadFile(url, outPath) {
  const resp = await fetch(url, { redirect: "follow" });
  if (!resp.ok) throw new Error(`Download HTTP ${resp.status}`);
  const buf = Buffer.from(await resp.arrayBuffer());
  const abs = resolve(outPath);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, buf);
  return { out: abs, bytes: buf.length };
}

async function fetchPexels(args) {
  const key = process.env.PEXELS_API_KEY?.trim();
  if (!key) throw new Error("PEXELS_API_KEY not set");
  const q = encodeURIComponent(args.query);
  if (args.type === "video") {
    const resp = await fetch(
      `https://api.pexels.com/videos/search?query=${q}&orientation=${args.orientation}&per_page=5`,
      { headers: { Authorization: key } },
    );
    if (!resp.ok) throw new Error(`Pexels HTTP ${resp.status}`);
    const data = await resp.json();
    const video = data.videos?.[0];
    const file =
      video?.video_files?.find((f) => f.quality === "hd") || video?.video_files?.[0];
    if (!file?.link) throw new Error("No Pexels video results");
    const saved = await downloadFile(file.link, args.out);
    return { ...saved, provider: "pexels", source_url: video.url };
  }
  const resp = await fetch(
    `https://api.pexels.com/v1/search?query=${q}&orientation=${args.orientation}&per_page=5`,
    { headers: { Authorization: key } },
  );
  if (!resp.ok) throw new Error(`Pexels HTTP ${resp.status}`);
  const data = await resp.json();
  const photo = data.photos?.[0];
  const link = photo?.src?.large2x || photo?.src?.original;
  if (!link) throw new Error("No Pexels photo results");
  const saved = await downloadFile(link, args.out);
  return { ...saved, provider: "pexels", source_url: photo.url };
}

async function fetchPixabay(args) {
  const key = process.env.PIXABAY_API_KEY?.trim();
  if (!key) throw new Error("PIXABAY_API_KEY not set");
  const q = encodeURIComponent(args.query);
  if (args.type === "video") {
    const resp = await fetch(
      `https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${q}&per_page=5`,
    );
    if (!resp.ok) throw new Error(`Pixabay HTTP ${resp.status}`);
    const data = await resp.json();
    const hit = data.hits?.[0];
    const link = hit?.videos?.medium?.url || hit?.videos?.small?.url;
    if (!link) throw new Error("No Pixabay video results");
    const saved = await downloadFile(link, args.out);
    return { ...saved, provider: "pixabay", source_url: hit.pageURL };
  }
  const resp = await fetch(
    `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${q}&orientation=${args.orientation === "portrait" ? "vertical" : "horizontal"}&per_page=5`,
  );
  if (!resp.ok) throw new Error(`Pixabay HTTP ${resp.status}`);
  const data = await resp.json();
  const hit = data.hits?.[0];
  const link = hit?.largeImageURL || hit?.webformatURL;
  if (!link) throw new Error("No Pixabay photo results");
  const saved = await downloadFile(link, args.out);
  return { ...saved, provider: "pixabay", source_url: hit.pageURL };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let res;
  if (args.provider === "pexels") res = await fetchPexels(args);
  else if (args.provider === "pixabay") res = await fetchPixabay(args);
  else {
    try {
      res = await fetchPexels(args);
    } catch (e1) {
      try {
        res = await fetchPixabay(args);
      } catch (e2) {
        throw new Error(`No stock API configured (${e1.message}; ${e2.message})`);
      }
    }
  }
  console.log(JSON.stringify({ ok: true, ...res }));
}

main().catch((err) => {
  console.error(`[fetch-broll] FAILED: ${err.message}`);
  process.exit(1);
});
