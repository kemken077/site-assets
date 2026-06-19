import { writeFile, mkdir, copyFile, stat } from "node:fs/promises";
import { join, resolve, basename, extname } from "node:path";
import type { Asset, ExtractionResult } from "./types.js";

/** Subfolder name per category (filesystem-friendly). */
const CATEGORY_DIR: Record<string, string> = {
  image: "images",
  icon: "icons",
  font: "fonts",
  script: "scripts",
  stylesheet: "styles",
  animation: "animations",
  media: "media",
  document: "documents",
  other: "other",
};

export interface DownloadSummary {
  dir: string;
  saved: number;
  failed: number;
  totalBytes: number;
}

/**
 * Save every asset's bytes into <dir>/<category>/<file>. For URL mode the bytes
 * are fetched; for local mode the existing files are copied. Mutates each asset
 * with `localPath` when successful. Runs with bounded concurrency.
 */
export async function downloadAssets(
  result: ExtractionResult,
  dir: string,
  opts: { concurrency?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<DownloadSummary> {
  const root = resolve(dir);
  const concurrency = opts.concurrency ?? 8;

  // Pre-create category subfolders that will be used.
  const usedCats = new Set(result.assets.map((a) => CATEGORY_DIR[a.category] ?? "other"));
  await mkdir(root, { recursive: true });
  for (const c of usedCats) await mkdir(join(root, c), { recursive: true });

  // Track used filenames per folder to avoid collisions.
  const usedNames = new Map<string, Set<string>>();

  const summary: DownloadSummary = { dir: root, saved: 0, failed: 0, totalBytes: 0 };
  let done = 0;
  const total = result.assets.length;

  const queue = [...result.assets];

  async function worker(): Promise<void> {
    for (;;) {
      const asset = queue.shift();
      if (!asset) return;
      try {
        const sub = CATEGORY_DIR[asset.category] ?? "other";
        const fileName = uniqueName(usedNames, sub, asset);
        const dest = join(root, sub, fileName);

        if (result.mode === "local") {
          await copyFile(asset.source, dest);
          asset.bytes = asset.bytes ?? (await safeSize(dest));
        } else {
          const bytes = await fetchBytes(asset.source);
          await writeFile(dest, bytes);
          asset.bytes = bytes.length;
        }
        asset.localPath = dest;
        summary.saved++;
        summary.totalBytes += asset.bytes ?? 0;
      } catch {
        summary.failed++;
      } finally {
        done++;
        opts.onProgress?.(done, total);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return summary;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  if (url.startsWith("data:")) {
    const comma = url.indexOf(",");
    const meta = url.slice(5, comma);
    const data = url.slice(comma + 1);
    return meta.includes("base64")
      ? new Uint8Array(Buffer.from(decodeURIComponent(data), "base64"))
      : new Uint8Array(Buffer.from(decodeURIComponent(data), "utf8"));
  }
  const res = await fetch(url, {
    headers: { "user-agent": "site-assets/0.1 (+asset downloader)" },
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

function uniqueName(
  used: Map<string, Set<string>>,
  sub: string,
  asset: Asset,
): string {
  let base = sanitize(basename(asset.name) || "asset");
  // Ensure there is an extension if we know one.
  if (asset.ext && !extname(base)) base = `${base}.${asset.ext}`;
  if (!base || base === ".") base = `asset${asset.ext ? "." + asset.ext : ""}`;

  const set = used.get(sub) ?? new Set<string>();
  used.set(sub, set);

  if (!set.has(base)) {
    set.add(base);
    return base;
  }
  const ext = extname(base);
  const stem = base.slice(0, base.length - ext.length);
  let i = 1;
  let candidate: string;
  do {
    candidate = `${stem}-${i}${ext}`;
    i++;
  } while (set.has(candidate));
  set.add(candidate);
  return candidate;
}

function sanitize(name: string): string {
  return name.replace(/[^\w.\-]+/g, "_").replace(/_{2,}/g, "_").slice(0, 120);
}

async function safeSize(p: string): Promise<number | undefined> {
  try {
    return (await stat(p)).size;
  } catch {
    return undefined;
  }
}

export function describeDownload(s: DownloadSummary): string {
  return `${s.saved} saved${s.failed ? `, ${s.failed} failed` : ""} → ${s.dir}`;
}
