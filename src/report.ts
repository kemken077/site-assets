import { relative, dirname } from "node:path";
import type { Asset, ExtractionResult } from "./types.js";
import { CATEGORY_LABEL } from "./classify.js";
import { computeAnalytics, formatBytes } from "./analytics.js";

export interface RenderOptions {
  /** Absolute path the report will be written to; used to make local asset links relative. */
  reportPath?: string;
}

const CAT_COLOR: Record<string, string> = {
  image: "#3b82f6",
  icon: "#8b5cf6",
  font: "#ec4899",
  script: "#f59e0b",
  stylesheet: "#10b981",
  animation: "#ef4444",
  media: "#06b6d4",
  document: "#64748b",
  other: "#94a3b8",
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!),
  );
}

function bar(value: number, max: number, color: string): string {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return `<div class="track"><div class="fill" style="width:${pct}%;background:${color}"></div></div>`;
}

export function renderHtml(result: ExtractionResult, renderOpts: RenderOptions = {}): string {
  const a = computeAnalytics(result);
  const isUrl = result.mode === "url";
  const reportDir = renderOpts.reportPath ? dirname(renderOpts.reportPath) : undefined;

  const maxCatBytes = Math.max(1, ...a.byCategory.map((c) => c.bytes));
  const maxCatCount = Math.max(1, ...a.byCategory.map((c) => c.count));

  const categoryRows = a.byCategory
    .map((c) => {
      const color = CAT_COLOR[c.category] ?? "#94a3b8";
      return `<tr>
        <td><span class="dot" style="background:${color}"></span>${esc(CATEGORY_LABEL[c.category])}</td>
        <td class="num">${c.count}</td>
        <td class="barcell">${bar(c.count, maxCatCount, color)}</td>
        <td class="num">${formatBytes(c.bytes)}</td>
        <td class="barcell">${bar(c.bytes, maxCatBytes, color)}</td>
      </tr>`;
    })
    .join("");

  const maxFmtCount = Math.max(1, ...a.byFormat.map((f) => f.count));
  const formatRows = a.byFormat
    .slice(0, 18)
    .map(
      (f) => `<tr>
        <td><code>${esc(f.ext)}</code></td>
        <td class="num">${f.count}</td>
        <td class="barcell">${bar(f.count, maxFmtCount, "#3b82f6")}</td>
        <td class="num">${formatBytes(f.bytes)}</td>
      </tr>`,
    )
    .join("");

  const hostRows = a.byHost
    .slice(0, 15)
    .map(
      (h) => `<tr>
        <td>${esc(h.host)}${h.external ? ' <span class="tag ext">external</span>' : ' <span class="tag same">same-origin</span>'}</td>
        <td class="num">${h.count}</td>
        <td class="num">${formatBytes(h.bytes)}</td>
      </tr>`,
    )
    .join("");

  const libRows =
    result.libraries.length > 0
      ? result.libraries
          .map(
            (l) => `<tr>
        <td>${esc(l.name)}</td>
        <td>${l.version ? `<code>${esc(l.version)}</code>` : "—"}</td>
        <td><span class="tag">${esc(l.via)}</span></td>
        <td class="evidence">${l.evidence ? esc(l.evidence) : ""}</td>
      </tr>`,
          )
          .join("")
      : `<tr><td colspan="4" class="muted">No known libraries detected.</td></tr>`;

  const largestRows = a.largest
    .map(
      (asset) => `<tr>
        <td>${esc(CATEGORY_LABEL[asset.category])}</td>
        <td class="truncate" title="${esc(asset.source)}">${esc(asset.name)}</td>
        <td class="num">${formatBytes(asset.bytes)}</td>
      </tr>`,
    )
    .join("");

  const downloadedCount = result.assets.filter((x) => x.localPath).length;
  const gallery = renderGallery(result.assets, isUrl, reportDir);

  const subtitle = isUrl
    ? `${esc(result.target)}`
    : `Local folder · ${esc(result.target)}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Asset report — ${esc(result.title || result.target)}</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; background: #f8fafc; }
  @media (prefers-color-scheme: dark) { body { color: #e2e8f0; background: #0b1120; } .card, header { background: #111a2e !important; border-color: #1e293b !important; } th { background: #0f1729 !important; } code { background: #1e293b !important; } }
  header { padding: 28px 32px; border-bottom: 1px solid #e2e8f0; background: #fff; }
  h1 { margin: 0 0 4px; font-size: 22px; }
  .sub { color: #64748b; font-size: 13px; word-break: break-all; }
  main { max-width: 1100px; margin: 0 auto; padding: 24px 32px 64px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 14px; margin: 8px 0 28px; }
  .kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px 18px; }
  .kpi .v { font-size: 26px; font-weight: 700; }
  .kpi .l { font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: .04em; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin-bottom: 22px; }
  .card h2 { font-size: 15px; margin: 0 0 14px; text-transform: uppercase; letter-spacing: .04em; color: #475569; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid #eef2f7; vertical-align: middle; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #94a3b8; background: #fafbfc; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .barcell { width: 30%; }
  .track { background: #eef2f7; border-radius: 4px; height: 9px; width: 100%; overflow: hidden; }
  .fill { height: 100%; border-radius: 4px; }
  .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 8px; vertical-align: middle; }
  code { background: #f1f5f9; padding: 1px 6px; border-radius: 5px; font-size: 12px; }
  .tag { font-size: 11px; background: #e2e8f0; color: #475569; padding: 1px 7px; border-radius: 99px; }
  .tag.ext { background: #fee2e2; color: #b91c1c; } .tag.same { background: #dcfce7; color: #166534; }
  .truncate { max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .evidence { color: #94a3b8; font-size: 12px; max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .muted { color: #94a3b8; }
  .scroll { overflow-x: auto; }
  .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 10px; }
  .thumb { border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px; text-align: center; background: #fff; overflow: hidden; }
  .thumb img { max-width: 100%; height: 64px; object-fit: contain; display: block; margin: 0 auto 4px; }
  .thumb .cap { font-size: 10px; color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  footer { color: #94a3b8; font-size: 12px; text-align: center; padding: 20px; }
</style>
</head>
<body>
<header>
  <h1>${esc(result.title || "Asset report")}</h1>
  <div class="sub">${subtitle}</div>
  <div class="sub">Scanned ${esc(result.scannedAt)}</div>
</header>
<main>
  <div class="kpis">
    <div class="kpi"><div class="v">${a.totalAssets}</div><div class="l">Total assets</div></div>
    <div class="kpi"><div class="v">${formatBytes(a.totalBytes)}</div><div class="l">Total size${a.knownSizeCount < a.totalAssets ? "*" : ""}</div></div>
    <div class="kpi"><div class="v">${a.byCategory.length}</div><div class="l">Categories</div></div>
    <div class="kpi"><div class="v">${a.libraryCount}</div><div class="l">Libraries</div></div>
    ${isUrl ? `<div class="kpi"><div class="v">${a.externalCount}</div><div class="l">External assets</div></div>` : ""}
    ${typeof result.cssAnimations === "number" ? `<div class="kpi"><div class="v">${result.cssAnimations}</div><div class="l">CSS animations</div></div>` : ""}
  </div>

  <div class="card">
    <h2>By category</h2>
    <div class="scroll"><table>
      <thead><tr><th>Category</th><th class="num">Count</th><th></th><th class="num">Size</th><th></th></tr></thead>
      <tbody>${categoryRows}</tbody>
    </table></div>
  </div>

  <div class="card">
    <h2>Detected libraries &amp; frameworks</h2>
    <div class="scroll"><table>
      <thead><tr><th>Library</th><th>Version</th><th>Detected via</th><th>Evidence</th></tr></thead>
      <tbody>${libRows}</tbody>
    </table></div>
  </div>

  <div class="card">
    <h2>Format breakdown</h2>
    <div class="scroll"><table>
      <thead><tr><th>Format</th><th class="num">Count</th><th></th><th class="num">Size</th></tr></thead>
      <tbody>${formatRows}</tbody>
    </table></div>
  </div>

  ${
    isUrl
      ? `<div class="card">
    <h2>Hosts</h2>
    <div class="scroll"><table>
      <thead><tr><th>Host</th><th class="num">Assets</th><th class="num">Size</th></tr></thead>
      <tbody>${hostRows}</tbody>
    </table></div>
  </div>`
      : ""
  }

  <div class="card">
    <h2>Largest assets</h2>
    <div class="scroll"><table>
      <thead><tr><th>Category</th><th>Name</th><th class="num">Size</th></tr></thead>
      <tbody>${largestRows}</tbody>
    </table></div>
  </div>

  ${gallery}

</main>
<footer>Generated by site-assets${downloadedCount ? ` · ${downloadedCount} assets saved locally` : ""} · ${a.knownSizeCount < a.totalAssets ? "*size unknown for some assets (no content-length header)" : ""}</footer>
</body>
</html>`;
}

function renderGallery(assets: Asset[], isUrl: boolean, reportDir?: string): string {
  // A visual asset is renderable if it was downloaded locally, or (URL mode) is
  // reachable over http(s) so the browser can hotlink it.
  const visual = assets.filter((x) => {
    if (x.category !== "image" && x.category !== "icon") return false;
    return !!x.localPath || (isUrl && /^https?:/.test(x.source));
  });
  if (visual.length === 0) return "";

  const items = visual
    .slice(0, 60)
    .map((x) => {
      const src = x.localPath
        ? toRelative(x.localPath, reportDir)
        : x.source;
      return `<div class="thumb">
        <img loading="lazy" src="${esc(src)}" alt="${esc(x.name)}" onerror="this.style.display='none'">
        <div class="cap" title="${esc(x.name)}">${esc(x.name)}</div>
      </div>`;
    })
    .join("");
  return `<div class="card">
    <h2>Image &amp; icon gallery <span class="muted">(${visual.length}; showing up to 60)</span></h2>
    <div class="gallery">${items}</div>
  </div>`;
}

function toRelative(abs: string, reportDir?: string): string {
  if (!reportDir) return abs;
  const rel = relative(reportDir, abs);
  // Use POSIX-style separators for the href.
  return rel.split(/[\\/]/).join("/");
}
