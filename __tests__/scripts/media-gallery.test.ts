// @vitest-environment node
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMediaGalleryServer } from "../../scripts/media-gallery.mjs";

const SESSION_KEY = "test-session-key-12345";

describe("media-gallery server", () => {
  let rootDir = "";
  let baseUrl = "";
  let server: ReturnType<typeof createMediaGalleryServer>;

  beforeAll(async () => {
    rootDir = mkdtempSync(path.join(tmpdir(), "oh-media-test-"));
    const oldImg = path.join(rootDir, "thumb.png");
    const newVid = path.join(rootDir, "clip.mp4");
    writeFileSync(oldImg, Buffer.from("0123456789"));
    writeFileSync(newVid, Buffer.from("ABCDEFGHIJKLMNOPQRST"));
    utimesSync(oldImg, new Date("2026-01-01T00:00:00Z"), new Date("2026-01-01T00:00:00Z"));
    utimesSync(newVid, new Date("2026-01-02T00:00:00Z"), new Date("2026-01-02T00:00:00Z"));

    server = createMediaGalleryServer({
      sessionKey: SESSION_KEY,
      basePath: "/media",
      roots: [rootDir],
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(rootDir, { recursive: true, force: true });
  });

  it("serves /media/health without authentication", async () => {
    const res = await fetch(`${baseUrl}/media/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("requires authentication for /media/api/files and lists media newest-first", async () => {
    const unauth = await fetch(`${baseUrl}/media/api/files`);
    expect(unauth.status).toBe(401);

    const authed = await fetch(`${baseUrl}/media/api/files`, {
      headers: { "X-Session-API-Key": SESSION_KEY },
    });
    expect(authed.status).toBe(200);
    const data = (await authed.json()) as { files: Array<{ name: string; kind: string }> };
    expect(data.files.map((f) => f.name)).toEqual(["clip.mp4", "thumb.png"]);
    expect(data.files[0].kind).toBe("video");
    expect(data.files[1].kind).toBe("image");
  });

  it("supports HTTP 206 Range streaming and blocks path traversal", async () => {
    const rangeRes = await fetch(`${baseUrl}/media/file?root=0&path=clip.mp4`, {
      headers: {
        "X-Session-API-Key": SESSION_KEY,
        Range: "bytes=2-5",
      },
    });
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("accept-ranges")).toBe("bytes");
    expect(rangeRes.headers.get("content-range")).toBe("bytes 2-5/20");
    expect(await rangeRes.text()).toBe("CDEF");

    const traversal = await fetch(`${baseUrl}/media/file?root=0&path=../etc/passwd`, {
      headers: { "X-Session-API-Key": SESSION_KEY },
    });
    expect(traversal.status).toBe(403);
  });
});
