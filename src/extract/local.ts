import { readdir, stat, readFile } from "node:fs/promises";
import { join, resolve, basename } from "node:path";
import type { Asset, DetectedLibrary, ExtractionResult } from "../types.js";
import { classify, extOf } from "../classify.js";
import { detectFromUrls } from "../detectLibs.js";

const IGNORE_DIRS = new Set([
  ".git", "node_modules", ".next", ".nuxt", "dist", "build", ".cache",
  ".turbo", "coverage", ".svelte-kit", "vendor",
]);

const RELEVANT_EXT = new Set([
  // images
  "jpg", "jpeg", "png", "webp", "avif", "bmp", "tiff", "tif", "heic", "ico", "icns", "svg",
  // fonts
  "woff", "woff2", "ttf", "otf", "eot",
  // scripts & styles
  "js", "mjs", "cjs", "jsx", "ts", "tsx", "css", "scss", "sass", "less",
  // animations & media
  "gif", "lottie", "riv", "mp4", "webm", "mov", "avi", "mkv", "mp3", "wav", "ogg", "flac", "m4a",
  // docs/data
  "pdf", "json", "xml",
]);

interface LocalOptions {
  /** Skip files larger than this many bytes for content inspection (lib detection). */
  maxInspectBytes?: number;
  ignoreDefaults?: boolean;
}

export async function extractLocal(
  dir: string,
  opts: LocalOptions = {},
): Promise<ExtractionResult> {
  const root = resolve(dir);
  const assets: Asset[] = [];
  const scriptPaths: string[] = [];

  await walk(root);

  async function walk(current: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        if (opts.ignoreDefaults !== false && IGNORE_DIRS.has(entry.name)) continue;
        if (entry.name.startsWith(".") && entry.name !== ".") continue;
        await walk(full);
        continue;
      }
      if (!entry.isFile()) continue;

      const ext = extOf(entry.name);
      if (!RELEVANT_EXT.has(ext)) continue;

      let bytes: number | undefined;
      try {
        bytes = (await stat(full)).size;
      } catch {
        /* ignore */
      }

      const category = classify({ ref: full, ext });
      const notes = await deriveNotes(full, ext, bytes, opts.maxInspectBytes);

      assets.push({
        source: full,
        name: basename(entry.name),
        category,
        ext,
        bytes,
        notes: notes.length ? notes : undefined,
      });

      if (category === "script" || category === "stylesheet") scriptPaths.push(full);
    }
  }

  // Library detection: by filename patterns + light content sniffing.
  const libraries = detectLocalLibraries(scriptPaths);

  return {
    target: root,
    mode: "local",
    title: basename(root),
    scannedAt: new Date().toISOString(),
    assets,
    libraries,
  };
}

async function deriveNotes(
  path: string,
  ext: string,
  bytes: number | undefined,
  maxInspect = 512 * 1024,
): Promise<string[]> {
  const notes: string[] = [];
  // Detect Lottie JSON files.
  if (ext === "json" && bytes !== undefined && bytes < maxInspect) {
    try {
      const txt = await readFile(path, "utf8");
      if (/"ip"\s*:/.test(txt) && /"op"\s*:/.test(txt) && /"layers"\s*:/.test(txt)) {
        notes.push("lottie");
      }
    } catch {
      /* ignore */
    }
  }
  return notes;
}

function detectLocalLibraries(paths: string[]): DetectedLibrary[] {
  // Reuse URL-pattern detection against filenames/paths.
  const libs = detectFromUrls(paths);
  return libs.map((l) => ({ ...l, via: l.via === "script-url" ? "filename" : l.via }));
}
