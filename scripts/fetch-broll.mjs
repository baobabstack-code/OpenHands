#!/usr/bin/env node
/**
 * fetch-broll — zero-dependency stock video, audio/music & photo fetcher.
 * Works 100% KEYLESS via Internet Archive (archive.org), Wikimedia Commons,
 * and Pollinations.ai — and also supports Pexels/Pixabay if keys are set.
 *
 * Usage:
 *   fetch-broll --query "city night" --type video --out /projects/broll.mp4
 *   fetch-broll --query "upbeat electronic" --type audio --out /projects/music.mp3
 *   fetch-broll --query "modern workspace" --type photo --out /projects/bg.jpg
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import process from "node:process";

const UA = "OpenHands-MediaStudio/1.0 (https://baobabstack.duckdns.org)";

function parseArgs(argv) {
  const args = {
    query: "",
    type: "video",
    orientation: "portrait",
    out: "",
    provider: "auto",
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--query" || flag === "-q") args.query = argv[++i] || "";
    else if (flag === "--type" || flag === "-t") args.type = (argv[++i] || "video").toLowerCase();
    else if (flag === "--orientation") args.orientation = (argv[++i] || "portrait").toLowerCase();
    else if (flag === "--out" || flag === "-o") args.out = argv[++i] || "";
    else if (flag === "--provider") args.provider = (argv[++i] || "auto").toLowerCase();
    else if (flag === "--help") {
      console.log(
        "Usage: fetch-broll --query <text> --out <file> [--type video|audio|photo] [--orientation portrait|landscape] [--provider auto|archive|wikimedia|pollinations|pexels|pixabay]",
      );
      process.exit(0);
    }
  }
  if (!args.query.trim()) {
    console.error("Error: --query is required");
    process.exit(1);
  }
  if (!args.out) {
    args.out = args.type === "audio" ? "music.mp3" : args.type === "photo" ? "bg.jpg" : "broll.mp4";
  }
  return args;
}

async function downloadFile(url, outPath, maxBytes = 80 * 1024 * 1024) {
  const resp = await fetch(url, { redirect: "follow", headers: { "User-Agent": UA } });
  if (!resp.ok) throw new Error(`Download HTTP ${resp.status}`);
  const len = Number(resp.headers.get("content-length") || 0);
  if (len > maxBytes) throw new Error(`File too large (${len} bytes)`);
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length < 1000) throw new Error("Downloaded file too small");
  const abs = resolve(outPath);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, buf);
  return { out: abs, bytes: buf.length };
}

async function fetchArchive(args) {
  const mediaType =
    args.type === "audio" ? "audio" : args.type === "photo" ? "image" : "movies";
  const q = encodeURIComponent(`mediatype:${mediaType} AND (${args.query})`);
  const searchUrl = `https://archive.org/advancedsearch.php?q=${q}&fl[]=identifier,title&sort[]=downloads+desc&rows=8&output=json`;
  const resp = await fetch(searchUrl, { headers: { "User-Agent": UA } });
  if (!resp.ok) throw new Error(`Archive.org search HTTP ${resp.status}`);
  const data = await resp.json();
  const docs = data?.response?.docs || [];
  const extPattern =
    args.type === "audio"
      ? /\.(mp3|ogg|wav)$/i
      : args.type === "photo"
        ? /\.(jpg|jpeg|png|webp)$/i
        : /\.(mp4|webm|ogv)$/i;

  for (const doc of docs) {
    const metaResp = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}/files`, {
      headers: { "User-Agent": UA },
    });
    if (!metaResp.ok) continue;
    const meta = await metaResp.json();
    const files = (meta?.result || [])
      .filter((f) => f?.name && extPattern.test(f.name) && Number(f.size || 0) > 5000 && Number(f.size || 0) < 40 * 1024 * 1024)
      .sort((a, b) => Number(a.size || 0) - Number(b.size || 0));
    if (files.length === 0) continue;
    const picked = files[0];
    const dlUrl = `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(picked.name)}`;
    const saved = await downloadFile(dlUrl, args.out);
    return {
      ...saved,
      provider: "archive.org (keyless)",
      title: doc.title || doc.identifier,
      source_url: `https://archive.org/details/${doc.identifier}`,
    };
  }
  throw new Error(`No suitable ${args.type} file found on archive.org`);
}

async function fetchWikimedia(args) {
  const ft = args.type === "audio" ? "audio" : args.type === "photo" ? "bitmap" : "video";
  const q = encodeURIComponent(`filetype:${ft} ${args.query}`);
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${q}&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url|size|mime&format=json`;
  const resp = await fetch(url, { headers: { "User-Agent": UA } });
  if (!resp.ok) throw new Error(`Wikimedia HTTP ${resp.status}`);
  const data = await resp.json();
  if (data.error) throw new Error(`Wikimedia: ${data.error.code}`);
  const pages = Object.values(data?.query?.pages || {});
  for (const page of pages) {
    const info = page?.imageinfo?.[0];
    if (info?.url && Number(info.size || 0) < 40 * 1024 * 1024) {
      const saved = await downloadFile(info.url, args.out);
      return { ...saved, provider: "wikimedia (keyless)", title: page.title, source_url: info.url };
    }
  }
  throw new Error("No suitable Wikimedia result");
}

async function fetchPollinationsPhoto(args) {
  if (args.type !== "photo") throw new Error("Pollinations only supports photo");
  const w = args.orientation === "portrait" ? 720 : 1280;
  const h = args.orientation === "portrait" ? 1280 : 720;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(args.query)}?width=${w}&height=${h}&nologo=true`;
  const saved = await downloadFile(url, args.out);
  return { ...saved, provider: "pollinations.ai (keyless)", source_url: url };
}

async function fetchPexels(args) {
  const key = process.env.PEXELS_API_KEY?.trim();
  if (!key) throw new Error("PEXELS_API_KEY not set");
  if (args.type === "audio") throw new Error("Pexels does not support audio");
  const q = encodeURIComponent(args.query);
  if (args.type === "video") {
    const resp = await fetch(
      `https://api.pexels.com/videos/search?query=${q}&orientation=${args.orientation}&per_page=5`,
      { headers: { Authorization: key } },
    );
    if (!resp.ok) throw new Error(`Pexels HTTP ${resp.status}`);
    const data = await resp.json();
    const video = data.videos?.[0];
    const file = video?.video_files?.find((f) => f.quality === "hd") || video?.video_files?.[0];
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
  if (args.type === "audio") throw new Error("Pixabay audio endpoint requires web");
  const q = encodeURIComponent(args.query);
  const endpoint =
    args.type === "video"
      ? `https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${q}&per_page=5`
      : `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${q}&per_page=5`;
  const resp = await fetch(endpoint);
  if (!resp.ok) throw new Error(`Pixabay HTTP ${resp.status}`);
  const data = await resp.json();
  const hit = data.hits?.[0];
  const link =
    args.type === "video"
      ? hit?.videos?.medium?.url || hit?.videos?.small?.url
      : hit?.largeImageURL || hit?.webformatURL;
  if (!link) throw new Error("No Pixabay results");
  const saved = await downloadFile(link, args.out);
  return { ...saved, provider: "pixabay", source_url: hit.pageURL };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const map = {
    pexels: fetchPexels,
    pixabay: fetchPixabay,
    archive: fetchArchive,
    wikimedia: fetchWikimedia,
    pollinations: fetchPollinationsPhoto,
  };
  const chain =
    args.provider !== "auto"
      ? [map[args.provider]].filter(Boolean)
      : [fetchPexels, fetchPixabay, fetchArchive, fetchWikimedia, fetchPollinationsPhoto];

  const errors = [];
  for (const fn of chain) {
    try {
      const res = await fn(args);
      console.log(JSON.stringify({ ok: true, ...res }));
      return;
    } catch (err) {
      errors.push(err.message);
    }
  }
  throw new Error(errors.join(" | "));
}

main().catch((err) => {
  console.error(`[fetch-broll] FAILED: ${err.message}`);
  process.exit(1);
});
