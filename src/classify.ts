import type { AssetCategory } from "./types.js";

/** Extension -> category. Order of categories chosen to be intuitive for reporting. */
const EXT_CATEGORY: Record<string, AssetCategory> = {
  // images
  jpg: "image", jpeg: "image", png: "image", webp: "image", avif: "image",
  bmp: "image", tiff: "image", tif: "image", heic: "image",
  // icons (also see SVG/ICO special handling below)
  ico: "icon", icns: "icon",
  // fonts
  woff: "font", woff2: "font", ttf: "font", otf: "font", eot: "font",
  // scripts
  js: "script", mjs: "script", cjs: "script", jsx: "script", ts: "script", tsx: "script",
  // stylesheets
  css: "stylesheet", scss: "stylesheet", sass: "stylesheet", less: "stylesheet",
  // animations
  gif: "animation", lottie: "animation", riv: "animation",
  // media
  mp4: "media", webm: "media", mov: "media", avi: "media", mkv: "media",
  mp3: "media", wav: "media", ogg: "media", flac: "media", m4a: "media",
  // documents
  pdf: "document", json: "document", xml: "document", txt: "document",
  woff3: "font",
};

const MIME_CATEGORY: [RegExp, AssetCategory][] = [
  [/^image\/svg/, "icon"],
  [/^image\/gif/, "animation"],
  [/^image\//, "image"],
  [/^font\//, "font"],
  [/^(application|text)\/(javascript|ecmascript)/, "script"],
  [/^text\/css/, "stylesheet"],
  [/^video\//, "media"],
  [/^audio\//, "media"],
  [/^application\/pdf/, "document"],
];

const ICON_HINTS = /favicon|apple-touch-icon|-icon|icon-|\/icons?\//i;
const SPRITE_HINTS = /sprite|symbol-defs/i;

export function extOf(pathOrUrl: string): string {
  // strip query/hash
  const clean = pathOrUrl.split(/[?#]/)[0];
  const seg = clean.split("/").pop() ?? "";
  const dot = seg.lastIndexOf(".");
  if (dot <= 0) return "";
  return seg.slice(dot + 1).toLowerCase();
}

export function nameOf(pathOrUrl: string): string {
  const clean = pathOrUrl.split(/[?#]/)[0].replace(/\/+$/, "");
  const seg = clean.split("/").pop() ?? clean;
  return decodeURIComponent(seg) || clean;
}

/**
 * Best-effort categorization using extension, MIME, and URL/name hints.
 * SVGs are treated as icons unless they look like illustrations; .ico is always icon.
 */
export function classify(opts: {
  ref: string;
  ext?: string;
  mime?: string;
}): AssetCategory {
  const ext = (opts.ext ?? extOf(opts.ref)).toLowerCase();
  const mime = opts.mime?.toLowerCase() ?? "";
  const ref = opts.ref.toLowerCase();

  // SVG: icon by default; sprite sheets and favicons clearly icons.
  if (ext === "svg" || mime.startsWith("image/svg")) {
    return "icon";
  }

  if (ICON_HINTS.test(ref) && (ext === "png" || ext === "ico" || ext === "")) {
    return "icon";
  }
  if (SPRITE_HINTS.test(ref)) return "icon";

  if (ext && EXT_CATEGORY[ext]) return EXT_CATEGORY[ext];

  for (const [re, cat] of MIME_CATEGORY) {
    if (re.test(mime)) return cat;
  }

  return "other";
}

export const CATEGORY_ORDER: AssetCategory[] = [
  "image", "icon", "font", "script", "stylesheet",
  "animation", "media", "document", "other",
];

export const CATEGORY_LABEL: Record<AssetCategory, string> = {
  image: "Images",
  icon: "Icons / SVG",
  font: "Typography / Fonts",
  script: "Scripts",
  stylesheet: "Stylesheets",
  animation: "Animations",
  media: "Media (audio/video)",
  document: "Documents / Data",
  other: "Other",
};
