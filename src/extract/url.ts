import type { Asset, DetectedLibrary, ExtractionResult } from "../types.js";
import { classify, extOf, nameOf } from "../classify.js";
import { detectFromUrls, mergeGlobals, GLOBALS_PROBE } from "../detectLibs.js";

interface UrlOptions {
  /** Milliseconds to wait after load for lazy assets. */
  settleMs?: number;
  /** Navigation timeout. */
  timeoutMs?: number;
  /** Scroll the page to trigger lazy-loaded assets. */
  autoScroll?: boolean;
}

export async function extractUrl(
  rawUrl: string,
  opts: UrlOptions = {},
): Promise<ExtractionResult> {
  const { chromium } = await import("playwright");
  const settleMs = opts.settleMs ?? 2500;
  const timeoutMs = opts.timeoutMs ?? 45000;

  const target = normalizeUrl(rawUrl);
  const origin = new URL(target).origin;

  // Map keyed by URL to dedupe; value accumulates size + mime from response headers.
  const seen = new Map<string, { mime?: string; bytes?: number; status?: number }>();

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) site-assets/0.1 Safari/537.36",
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  page.on("response", (res) => {
    try {
      const url = res.url();
      if (url.startsWith("data:")) return;
      const headers = res.headers();
      const mime = (headers["content-type"] || "").split(";")[0].trim() || undefined;
      const lenRaw = headers["content-length"];
      const bytes = lenRaw ? Number(lenRaw) : undefined;
      const prev = seen.get(url) ?? {};
      seen.set(url, {
        mime: mime ?? prev.mime,
        bytes: Number.isFinite(bytes) ? bytes : prev.bytes,
        status: res.status(),
      });
    } catch {
      /* ignore */
    }
  });

  let title = "";
  let globals: { name: string; version?: string }[] = [];
  let cssAnimations = 0;
  let domAssets: { url: string; kind: string }[] = [];

  try {
    await page.goto(target, { waitUntil: "load", timeout: timeoutMs });
    if (opts.autoScroll !== false) await autoScroll(page);
    await page.waitForTimeout(settleMs);

    title = await page.title().catch(() => "");

    // Detect library globals. (A string passed to evaluate is treated as an
    // expression, so we must wrap each probe as an invoked function call.)
    globals = (await page.evaluate(`(${GLOBALS_PROBE})()`).catch(() => [])) as typeof globals;

    // Count CSS @keyframes across all reachable stylesheets.
    cssAnimations = (await page.evaluate(`(${countKeyframes})()`).catch(() => 0)) as number;

    // Pull asset references straight from the DOM (covers things that may not
    // have produced a separate network response, e.g. preloaded fonts, posters).
    domAssets = (await page.evaluate(`(${collectDomAssets})()`).catch(() => [])) as typeof domAssets;
  } finally {
    await browser.close();
  }

  // Build the asset list from network responses.
  const assets: Asset[] = [];
  const allScriptStyleUrls: string[] = [];

  for (const [url, meta] of seen) {
    if (meta.status && meta.status >= 400) continue;
    const ext = extOf(url);
    const category = classify({ ref: url, ext, mime: meta.mime });
    // Skip the main HTML document and non-asset navigations.
    if (category === "other" && (meta.mime?.startsWith("text/html") || ext === "html" || ext === "")) {
      continue;
    }
    const host = safeHost(url);
    const a: Asset = {
      source: url,
      name: nameOf(url),
      category,
      ext,
      mime: meta.mime,
      bytes: meta.bytes,
      host,
      external: host ? host !== safeHost(origin) : undefined,
    };
    if (a.mime?.startsWith("image/gif")) a.notes = ["animated?"];
    assets.push(a);
    if (category === "script" || category === "stylesheet") allScriptStyleUrls.push(url);
  }

  // Add DOM-sourced assets that the network capture missed.
  const haveUrls = new Set(assets.map((a) => a.source));
  for (const d of domAssets ?? []) {
    const abs = absolutize(d.url, target);
    if (!abs || haveUrls.has(abs) || abs.startsWith("data:")) continue;
    const ext = extOf(abs);
    const category = classify({ ref: abs, ext });
    const host = safeHost(abs);
    assets.push({
      source: abs,
      name: nameOf(abs),
      category,
      ext,
      host,
      external: host ? host !== safeHost(origin) : undefined,
      notes: [`dom:${d.kind}`],
    });
    haveUrls.add(abs);
  }

  // Libraries: from script/style URLs + browser globals.
  let libraries: DetectedLibrary[] = detectFromUrls([
    ...allScriptStyleUrls,
    ...assets.filter((a) => a.category === "script").map((a) => a.source),
  ]);
  libraries = mergeGlobals(libraries, globals);

  return {
    target,
    mode: "url",
    origin,
    title,
    scannedAt: new Date().toISOString(),
    assets,
    libraries,
    cssAnimations,
  };
}

function normalizeUrl(u: string): string {
  if (!/^https?:\/\//i.test(u)) return "https://" + u;
  return u;
}

function safeHost(u?: string): string | undefined {
  if (!u) return undefined;
  try {
    return new URL(u).host;
  } catch {
    return undefined;
  }
}

function absolutize(u: string, base: string): string | null {
  try {
    return new URL(u, base).href;
  } catch {
    return null;
  }
}

async function autoScroll(page: import("playwright").Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise<void>((res) => {
      let total = 0;
      const step = 600;
      const timer = setInterval(() => {
        window.scrollBy(0, step);
        total += step;
        if (total >= document.body.scrollHeight - window.innerHeight || total > 30000) {
          clearInterval(timer);
          window.scrollTo(0, 0);
          res();
        }
      }, 120);
    });
  }).catch(() => {});
}

/** Runs in browser context: count @keyframes rules across same-origin stylesheets. */
const countKeyframes = `() => {
  let n = 0;
  for (const sheet of Array.from(document.styleSheets)) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    if (!rules) continue;
    for (const rule of Array.from(rules)) {
      if (rule.type === CSSRule.KEYFRAMES_RULE || (rule.constructor && rule.constructor.name === 'CSSKeyframesRule')) n++;
    }
  }
  return n;
}`;

/** Runs in browser context: collect asset URLs referenced in the DOM/CSS. */
const collectDomAssets = `() => {
  const out = [];
  const add = (url, kind) => { if (url) out.push({ url, kind }); };
  document.querySelectorAll('img[src]').forEach(el => add(el.getAttribute('src'), 'img'));
  document.querySelectorAll('img[srcset], source[srcset]').forEach(el => {
    (el.getAttribute('srcset')||'').split(',').forEach(part => add(part.trim().split(/\\s+/)[0], 'srcset'));
  });
  document.querySelectorAll('source[src]').forEach(el => add(el.getAttribute('src'), 'source'));
  document.querySelectorAll('video[poster]').forEach(el => add(el.getAttribute('poster'), 'poster'));
  document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="mask-icon"]').forEach(el => add(el.getAttribute('href'), 'icon'));
  document.querySelectorAll('link[rel="preload"][as="font"], link[rel="preload"][as="image"]').forEach(el => add(el.getAttribute('href'), 'preload'));
  document.querySelectorAll('use[href], use[*|href]').forEach(el => add(el.getAttribute('href') || el.getAttribute('xlink:href'), 'svg-use'));
  // inline style background images
  const urlRe = /url\\((['"]?)([^'")]+)\\1\\)/g;
  document.querySelectorAll('[style*="url("]').forEach(el => {
    const s = el.getAttribute('style') || '';
    let m; while ((m = urlRe.exec(s))) add(m[2], 'bg');
  });
  return out;
}`;
