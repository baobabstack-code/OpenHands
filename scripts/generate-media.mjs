#!/usr/bin/env node
/**
 * generate-media — lightweight AI image generator for OpenHands.
 * Tries Hugging Face Inference ($HF_TOKEN) when credits are available, and
 * automatically falls back to free Pollinations.ai so image generation works
 * immediately with zero GPU or billing required.
 *
 * Usage:
 *   generate-media --prompt "minimalist tech hero" --out /projects/hero.jpg
 *   generate-media --prompt "..." --out out.jpg --width 1280 --height 720 --provider auto|hf|pollinations
 */
import { writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import process from "node:process";

function parseArgs(argv) {
  const args = {
    prompt: "",
    out: "output.jpg",
    width: 1024,
    height: 1024,
    provider: "auto",
    model: "black-forest-labs/FLUX.1-schnell",
    timeout: 25000,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--prompt" || flag === "-p") args.prompt = argv[++i] || "";
    else if (flag === "--out" || flag === "-o") args.out = argv[++i] || args.out;
    else if (flag === "--width" || flag === "-w") args.width = Number(argv[++i]) || 1024;
    else if (flag === "--height" || flag === "-h") args.height = Number(argv[++i]) || 1024;
    else if (flag === "--provider") args.provider = (argv[++i] || "auto").toLowerCase();
    else if (flag === "--model" || flag === "-m") args.model = argv[++i] || args.model;
    else if (flag === "--timeout") args.timeout = Math.max(1000, Number(argv[++i]) || 25000);
    else if (flag === "--help") {
      console.log(
        "Usage: generate-media --prompt <text> --out <file.jpg> [--width 1024] [--height 1024] [--provider auto|hf|pollinations] [--model <hf-model>] [--timeout <ms>]",
      );
      process.exit(0);
    }
  }
  if (!args.prompt.trim()) {
    console.error("Error: --prompt is required");
    process.exit(1);
  }
  return args;
}

async function generateViaHuggingFace(args) {
  const token = process.env.HF_TOKEN?.trim();
  if (!token) throw new Error("HF_TOKEN not set");
  const url = `https://router.huggingface.co/hf-inference/models/${args.model}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      inputs: args.prompt,
      parameters: { width: args.width, height: args.height },
    }),
    signal: AbortSignal.timeout(args.timeout),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`HF HTTP ${resp.status}: ${errText.slice(0, 200)}`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length < 1000) throw new Error("HF returned empty image");
  return { buf, provider: `huggingface (${args.model})` };
}

async function generateViaPollinations(args) {
  const encoded = encodeURIComponent(args.prompt);
  const url = `https://image.pollinations.ai/prompt/${encoded}?width=${args.width}&height=${args.height}&nologo=true`;
  const resp = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(args.timeout),
  });
  if (!resp.ok) {
    throw new Error(`Pollinations HTTP ${resp.status}`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length < 1000) throw new Error("Pollinations returned empty image");
  return { buf, provider: "pollinations.ai (free)" };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let result = null;
  if (args.provider === "hf") {
    result = await generateViaHuggingFace(args);
  } else if (args.provider === "pollinations") {
    result = await generateViaPollinations(args);
  } else {
    try {
      result = await generateViaHuggingFace(args);
    } catch (hfErr) {
      console.error(`[generate-media] HF skipped (${hfErr.message}); falling back to Pollinations.ai`);
      result = await generateViaPollinations(args);
    }
  }
  const outPath = resolve(args.out);
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, result.buf);
  console.log(JSON.stringify({ ok: true, out: outPath, bytes: result.buf.length, provider: result.provider }));
}

main().catch((err) => {
  console.error(`[generate-media] FAILED: ${err.message}`);
  process.exit(1);
});
