import type { Asset, AssetCategory, ExtractionResult } from "./types.js";
import { CATEGORY_ORDER } from "./classify.js";

export interface CategoryStat {
  category: AssetCategory;
  count: number;
  bytes: number;
}

export interface HostStat {
  host: string;
  count: number;
  bytes: number;
  external: boolean;
}

export interface FormatStat {
  ext: string;
  count: number;
  bytes: number;
}

export interface Analytics {
  totalAssets: number;
  totalBytes: number;
  knownSizeCount: number;
  byCategory: CategoryStat[];
  byHost: HostStat[];
  byFormat: FormatStat[];
  largest: Asset[];
  externalCount: number;
  sameOriginCount: number;
  libraryCount: number;
}

export function computeAnalytics(result: ExtractionResult): Analytics {
  const { assets } = result;

  const catMap = new Map<AssetCategory, CategoryStat>();
  for (const c of CATEGORY_ORDER) catMap.set(c, { category: c, count: 0, bytes: 0 });

  const hostMap = new Map<string, HostStat>();
  const fmtMap = new Map<string, FormatStat>();

  let totalBytes = 0;
  let knownSizeCount = 0;
  let externalCount = 0;
  let sameOriginCount = 0;

  for (const a of assets) {
    const cs = catMap.get(a.category)!;
    cs.count++;
    if (typeof a.bytes === "number") {
      cs.bytes += a.bytes;
      totalBytes += a.bytes;
      knownSizeCount++;
    }

    if (a.host) {
      const hs = hostMap.get(a.host) ?? { host: a.host, count: 0, bytes: 0, external: !!a.external };
      hs.count++;
      hs.bytes += a.bytes ?? 0;
      hostMap.set(a.host, hs);
    }
    if (a.external) externalCount++;
    else if (a.host) sameOriginCount++;

    const ext = a.ext || "(none)";
    const fs = fmtMap.get(ext) ?? { ext, count: 0, bytes: 0 };
    fs.count++;
    fs.bytes += a.bytes ?? 0;
    fmtMap.set(ext, fs);
  }

  const largest = [...assets]
    .filter((a) => typeof a.bytes === "number")
    .sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0))
    .slice(0, 20);

  return {
    totalAssets: assets.length,
    totalBytes,
    knownSizeCount,
    byCategory: [...catMap.values()].filter((c) => c.count > 0),
    byHost: [...hostMap.values()].sort((a, b) => b.bytes - a.bytes || b.count - a.count),
    byFormat: [...fmtMap.values()].sort((a, b) => b.count - a.count),
    largest,
    externalCount,
    sameOriginCount,
    libraryCount: result.libraries.length,
  };
}

export function formatBytes(n?: number): string {
  if (n === undefined || n === null) return "—";
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}
