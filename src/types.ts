export type AssetCategory =
  | "image"
  | "icon"
  | "font"
  | "script"
  | "stylesheet"
  | "animation"
  | "media"
  | "document"
  | "other";

export interface Asset {
  /** Absolute URL (URL mode) or absolute file path (local mode). */
  source: string;
  /** Short display name (filename or last path segment). */
  name: string;
  category: AssetCategory;
  /** Lowercased extension without the dot, or "" if none. */
  ext: string;
  /** MIME type if known. */
  mime?: string;
  /** Size in bytes if known. */
  bytes?: number;
  /** Hostname for URL assets; undefined for local files. */
  host?: string;
  /** True when the asset is served from a different origin than the page. */
  external?: boolean;
  /** Free-form notes, e.g. "inline", "data-uri", "lottie". */
  notes?: string[];
  /** Image/video pixel dimensions when detectable. */
  width?: number;
  height?: number;
  /** Absolute path where the asset bytes were saved (only when --download is used). */
  localPath?: string;
}

export interface DetectedLibrary {
  name: string;
  version?: string;
  /** How it was detected: "global", "script-url", "filename", "content". */
  via: string;
  evidence?: string;
}

export interface ExtractionResult {
  /** The URL or folder that was analyzed. */
  target: string;
  mode: "url" | "local";
  /** Page origin (URL mode) used to compute external vs same-origin. */
  origin?: string;
  title?: string;
  scannedAt: string;
  assets: Asset[];
  libraries: DetectedLibrary[];
  /** Count of CSS @keyframes animations found. */
  cssAnimations?: number;
}
