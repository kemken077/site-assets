import type { DetectedLibrary } from "./types.js";

/**
 * Patterns that identify a library from a script/style URL or filename.
 * `version` captures an optional version substring when present in the URL.
 */
interface UrlPattern {
  name: string;
  re: RegExp;
  versionRe?: RegExp;
}

const URL_PATTERNS: UrlPattern[] = [
  { name: "jQuery", re: /jquery(?![a-z])/i, versionRe: /jquery[-./](\d+\.\d+(?:\.\d+)?)/i },
  { name: "React", re: /react(?:\.|-dom|@|\/)/i, versionRe: /react(?:-dom)?@(\d+\.\d+\.\d+)/i },
  { name: "Vue.js", re: /\bvue(?:\.|@|\/|\.global)/i, versionRe: /vue@(\d+\.\d+\.\d+)/i },
  { name: "Angular", re: /@angular|angular\.js|angular\.min/i },
  { name: "Svelte", re: /svelte/i },
  { name: "Next.js", re: /\/_next\//i },
  { name: "Nuxt", re: /\/_nuxt\//i },
  { name: "Bootstrap", re: /bootstrap(?:\.bundle)?(?:\.min)?\.(?:js|css)/i, versionRe: /bootstrap@(\d+\.\d+\.\d+)/i },
  { name: "Tailwind CSS", re: /tailwind/i },
  { name: "GSAP", re: /gsap|TweenMax|TweenLite/i },
  { name: "Lottie", re: /lottie/i },
  { name: "Three.js", re: /three(?:\.min)?\.js|three@|\/three\//i },
  { name: "D3.js", re: /\bd3(?:\.min)?\.js|d3@/i },
  { name: "Chart.js", re: /chart(?:\.min)?\.js|chart\.js@/i },
  { name: "Swiper", re: /swiper/i },
  { name: "Alpine.js", re: /alpinejs|alpine\.min/i },
  { name: "Lodash", re: /lodash/i },
  { name: "Moment.js", re: /moment(?:\.min)?\.js/i },
  { name: "Font Awesome", re: /font-?awesome|fontawesome/i, versionRe: /fontawesome@(\d+\.\d+\.\d+)/i },
  { name: "Google Analytics / GTM", re: /googletagmanager|google-analytics|gtag\/js/i },
  { name: "jQuery UI", re: /jquery-ui/i },
  { name: "AOS (Animate On Scroll)", re: /aos(?:\.min)?\.(?:js|css)/i },
  { name: "Modernizr", re: /modernizr/i },
  { name: "Popper.js", re: /popper(?:\.min)?\.js/i },
  { name: "Stripe", re: /js\.stripe\.com/i },
  { name: "HTMX", re: /htmx(?:\.min)?\.js/i },
];

/** Detect libraries from a set of URLs (script/style hrefs). */
export function detectFromUrls(urls: string[]): DetectedLibrary[] {
  const found = new Map<string, DetectedLibrary>();
  for (const url of urls) {
    for (const p of URL_PATTERNS) {
      if (!p.re.test(url)) continue;
      const version = p.versionRe ? url.match(p.versionRe)?.[1] : undefined;
      const existing = found.get(p.name);
      if (!existing || (version && !existing.version)) {
        found.set(p.name, {
          name: p.name,
          version,
          via: existing?.via ?? "script-url",
          evidence: shorten(url),
        });
      }
    }
  }
  return [...found.values()];
}

/** Merge browser-detected globals into the library list (URL mode). */
export function mergeGlobals(
  libs: DetectedLibrary[],
  globals: { name: string; version?: string }[],
): DetectedLibrary[] {
  const byName = new Map(libs.map((l) => [l.name, l]));
  for (const g of globals) {
    const existing = byName.get(g.name);
    if (existing) {
      existing.via = existing.via.includes("global") ? existing.via : `${existing.via}+global`;
      if (g.version && !existing.version) existing.version = g.version;
    } else {
      byName.set(g.name, { name: g.name, version: g.version, via: "global" });
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function shorten(url: string): string {
  return url.length > 90 ? url.slice(0, 87) + "…" : url;
}

/**
 * Script evaluated in the page to detect libraries via window globals.
 * Returned as a string so it can be passed to page.evaluate without bundling.
 */
export const GLOBALS_PROBE = `() => {
  const out = [];
  const w = window;
  const push = (name, version) => out.push({ name, version: version ? String(version) : undefined });
  try { if (w.jQuery && w.jQuery.fn) push("jQuery", w.jQuery.fn.jquery); } catch {}
  try { if (w.React) push("React", w.React.version); } catch {}
  try { if (w.ReactDOM) push("React", w.ReactDOM.version); } catch {}
  try { if (w.Vue) push("Vue.js", w.Vue.version); } catch {}
  try { if (w.__VUE__ || document.querySelector('[data-v-app],#__nuxt')) push("Vue.js"); } catch {}
  try { if (w.angular) push("Angular", w.angular.version && w.angular.version.full); } catch {}
  try { if (w.ng || document.querySelector('[ng-version]')) push("Angular", (document.querySelector('[ng-version]')||{}).getAttribute && document.querySelector('[ng-version]').getAttribute('ng-version')); } catch {}
  try { if (w.__NEXT_DATA__) push("Next.js"); } catch {}
  try { if (w.__NUXT__) push("Nuxt"); } catch {}
  try { if (w.__svelte || document.querySelector('[class*="svelte-"]')) push("Svelte"); } catch {}
  try { if (w.gsap || w.TweenMax) push("GSAP", w.gsap && w.gsap.version); } catch {}
  try { if (w.THREE) push("Three.js", w.THREE.REVISION ? ("r" + w.THREE.REVISION) : undefined); } catch {}
  try { if (w.d3) push("D3.js", w.d3.version); } catch {}
  try { if (w.Chart) push("Chart.js", w.Chart.version); } catch {}
  try { if (w.Swiper) push("Swiper", w.Swiper.version); } catch {}
  try { if (w.Alpine) push("Alpine.js", w.Alpine.version); } catch {}
  try { if (w._ && w._.VERSION) push("Lodash", w._.VERSION); } catch {}
  try { if (w.moment) push("Moment.js", w.moment.version); } catch {}
  try { if (w.bootstrap) push("Bootstrap", w.bootstrap.Tooltip && w.bootstrap.Tooltip.VERSION); } catch {}
  try { if (w.lottie || w.bodymovin) push("Lottie"); } catch {}
  try { if (w.Stripe) push("Stripe"); } catch {}
  try { if (w.htmx) push("HTMX", w.htmx.version); } catch {}
  return out;
}`;
