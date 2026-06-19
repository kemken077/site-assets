#!/usr/bin/env node
import { writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { existsSync, statSync } from "node:fs";
import { Command } from "commander";
import { extractUrl } from "./extract/url.js";
import { extractLocal } from "./extract/local.js";
import { renderHtml } from "./report.js";
import { downloadAssets, describeDownload } from "./download.js";
import { computeAnalytics, formatBytes } from "./analytics.js";
import { CATEGORY_LABEL } from "./classify.js";
import type { ExtractionResult } from "./types.js";

const program = new Command();

program
  .name("site-assets")
  .description("Extract and analyze assets from a website URL or a local folder.")
  .argument("<target>", "a URL (https://example.com) or a local folder path")
  .option("-o, --out <file>", "HTML report output path", "site-assets-report.html")
  .option("-j, --json <file>", "also write the raw extraction result as JSON")
  .option("-d, --download <dir>", "save the actual asset bytes into <dir> (organized by category)")
  .option("--no-open-note", "do not print the 'open this file' hint")
  .option("--no-scroll", "URL mode: skip auto-scroll for lazy assets")
  .option("--settle <ms>", "URL mode: ms to wait after load", (v) => parseInt(v, 10), 2500)
  .option("--timeout <ms>", "URL mode: navigation timeout", (v) => parseInt(v, 10), 45000)
  .action(async (target: string, opts) => {
    const isLocal = isLocalPath(target);
    process.stderr.write(
      `\n  site-assets · scanning ${isLocal ? "folder" : "URL"}: ${target}\n`,
    );

    let result: ExtractionResult;
    try {
      result = isLocal
        ? await extractLocal(target)
        : await extractUrl(target, {
            settleMs: opts.settle,
            timeoutMs: opts.timeout,
            autoScroll: opts.scroll,
          });
    } catch (err) {
      process.stderr.write(`\n  ✗ Extraction failed: ${(err as Error).message}\n`);
      if (!isLocal && /Executable doesn't exist|playwright install/i.test(String(err))) {
        process.stderr.write(
          `\n  Hint: install the browser binary once with:\n    npx playwright install chromium\n`,
        );
      }
      process.exit(1);
    }

    printSummary(result);

    const outPath = resolve(opts.out);

    if (opts.download) {
      process.stderr.write(`\n  Downloading ${result.assets.length} assets…`);
      const summary = await downloadAssets(result, opts.download, {
        onProgress: (done, total) => {
          process.stderr.write(`\r  Downloading assets… ${done}/${total}   `);
        },
      });
      process.stderr.write(`\r  ✓ Assets:       ${describeDownload(summary)}            \n`);
    }

    const html = renderHtml(result, { reportPath: outPath });
    await ensureDir(outPath);
    await writeFile(outPath, html, "utf8");
    process.stderr.write(`  ✓ HTML report:  ${outPath}\n`);

    if (opts.json) {
      const jsonPath = resolve(opts.json);
      await ensureDir(jsonPath);
      await writeFile(jsonPath, JSON.stringify(result, null, 2), "utf8");
      process.stderr.write(`  ✓ JSON data:    ${jsonPath}\n`);
    }

    if (opts.openNote !== false) {
      process.stderr.write(`\n  Open the report:  open "${outPath}"\n\n`);
    }
  });

program.parseAsync().catch((err) => {
  process.stderr.write(`\n  ✗ ${(err as Error).message}\n`);
  process.exit(1);
});

function isLocalPath(target: string): boolean {
  if (/^https?:\/\//i.test(target)) return false;
  // Treat as local if it exists on disk, or looks like a path rather than a domain.
  if (existsSync(target)) {
    try {
      return statSync(target).isDirectory() || statSync(target).isFile();
    } catch {
      return true;
    }
  }
  // Looks like a bare domain (example.com) -> treat as URL.
  if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(target) && !target.includes("/")) return false;
  return target.startsWith(".") || target.startsWith("/") || target.startsWith("~");
}

function printSummary(result: ExtractionResult): void {
  const a = computeAnalytics(result);
  const out = process.stderr;
  out.write(`\n  ── Summary ──────────────────────────────\n`);
  out.write(`  Title:   ${result.title || "(none)"}\n`);
  out.write(`  Assets:  ${a.totalAssets}   Size: ${formatBytes(a.totalBytes)}`);
  out.write(a.knownSizeCount < a.totalAssets ? `  (partial)\n` : `\n`);
  for (const c of a.byCategory) {
    out.write(
      `    ${CATEGORY_LABEL[c.category].padEnd(20)} ${String(c.count).padStart(4)}   ${formatBytes(c.bytes)}\n`,
    );
  }
  if (result.libraries.length) {
    out.write(`  Libraries: ${result.libraries.map((l) => l.name + (l.version ? `@${l.version}` : "")).join(", ")}\n`);
  }
  out.write(`  ─────────────────────────────────────────\n`);
}

async function ensureDir(filePath: string): Promise<void> {
  const dir = dirname(filePath);
  if (!existsSync(dir)) await mkdir(dir, { recursive: true });
}
