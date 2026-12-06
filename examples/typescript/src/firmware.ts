/**
 * Online firmware catalog and download helpers for the Web UI.
 *
 * Firmware is hosted on dl.acenova.tech (Tencent COS) and the flasher is meant to
 * be deployed on the same origin (for example https://dl.acenova.tech/flasher/),
 * so requests are resolved against `location.origin` and need no CORS rules.
 *
 * For local development the Parcel dev server proxies `/metamate` to
 * dl.acenova.tech (see `.proxyrc.json` in this example). A staging deployment on
 * another origin can pass `?fwOrigin=https://staging.example.com` to override
 * where firmware is loaded from.
 */

/** Firmware flavour selected in the "flash method" dropdown. */
export type FirmwareMode = "update" | "full";

/** One entry of the project dropdown. */
export interface FirmwareProject {
  /** Stable id used as the <option> value. */
  id: string;
  /** Product name shown to the user. */
  name: string;
  /** Chip the firmware is built for, matching ESPLoader.chip.CHIP_NAME. */
  chip: string;
  /** Directory that contains the version folders, relative to the origin. */
  basePath: string;
  /** Optional `version.json` describing the latest release (used for latest + SHA-256). */
  manifestPath?: string;
  /** Known versions offered as suggestions; custom versions are still accepted. */
  versions: string[];
  /** Flash offset of the full merged image (`merged.bin`). */
  fullOffset: number;
  /** Flash offset of the update-only application image (`update.bin`). */
  updateOffset: number;
}

/**
 * Projects shown in the Web UI dropdown.
 *
 * Only ESP images can be flashed by esptool-js, so this catalog contains the
 * ESP-based products only. Add a new project here after uploading its
 * `<basePath>/<version>/{merged.bin,update.bin}` files.
 */
export const FIRMWARE_PROJECTS: FirmwareProject[] = [
  {
    id: "metamate",
    name: "MetaMate",
    chip: "ESP32-S3",
    basePath: "metamate/firmware",
    manifestPath: "metamate/firmware/version.json",
    versions: ["0.1.8", "0.1.7", "0.1.6", "0.1.5", "0.1.4", "0.1.3", "0.1.2", "0.1.1", "0.1.0"],
    fullOffset: 0x0,
    updateOffset: 0x10000,
  },
];

/** File name of each flash method inside a version folder. */
export const FIRMWARE_FILE_NAMES: Record<FirmwareMode, string> = {
  update: "update.bin",
  full: "merged.bin",
};

/** Version alias that always points at the newest release. */
export const LATEST_VERSION = "latest";

/** ESP image header magic. */
const IMAGE_MAGIC = 0xe9;
/** ESP image header length, including the chip id field. */
const IMAGE_HEADER_LENGTH = 24;

/** Image chip ids, matching `IMAGE_CHIP_ID` in this repository's targets. */
const CHIP_ID_NAMES: Record<number, string> = {
  0: "ESP32",
  2: "ESP32-S2",
  5: "ESP32-C3",
  9: "ESP32-S3",
  12: "ESP32-C2",
  13: "ESP32-C6",
  16: "ESP32-H2",
  18: "ESP32-P4",
  20: "ESP32-C61",
  23: "ESP32-C5",
  25: "ESP32-H21",
  28: "ESP32-H4",
  31: "ESP32-E22",
  32: "ESP32-S31",
};

/**
 * Known chip family names, longest first so `ESP32-S3` wins over `ESP32`.
 * `ESPLoader.main()` returns a description such as
 * `ESP32-S3 (QFN56) (revision v0.2)`, so compatibility checks must compare the
 * family instead of the whole string.
 */
const KNOWN_CHIP_FAMILIES = [
  "ESP32-S31",
  "ESP32-C61",
  "ESP32-H21",
  "ESP32-S3",
  "ESP32-S2",
  "ESP32-C6",
  "ESP32-C5",
  "ESP32-C3",
  "ESP32-C2",
  "ESP32-H4",
  "ESP32-H2",
  "ESP32-P4",
  "ESP32-E22",
  "ESP32",
  "ESP8266",
  "ESP8285",
].sort((a, b) => b.length - a.length);

/**
 * Extract the chip family from a chip name or a chip description.
 * @param {string | null | undefined} name Chip name/description.
 * @returns {string} Family name such as `ESP32-S3`, or an empty string.
 */
export function chipFamily(name: string | null | undefined): string {
  if (!name) return "";
  const upper = name.trim().toUpperCase();
  for (const family of KNOWN_CHIP_FAMILIES) {
    if (upper.startsWith(family)) return family;
  }
  return upper;
}

/** Machine readable reason for a failed firmware download. */
export type FirmwareErrorKind = "version" | "network" | "http" | "size" | "checksum" | "image" | "chip";

/** Error raised by the firmware picker; `kind` drives the localized message. */
export class FirmwareError extends Error {
  /** Reason category. */
  readonly kind: FirmwareErrorKind;
  /** HTTP status when `kind` is `"http"`. */
  readonly status?: number;
  /** Optional extra data (expected/actual size, chip name, ...). */
  readonly details: Record<string, string | number>;

  /**
   * @param {FirmwareErrorKind} kind Reason category.
   * @param {string} message English fallback message.
   * @param {Record<string, string | number>} [details] Values for the localized message.
   * @param {number} [status] HTTP status code.
   */
  constructor(
    kind: FirmwareErrorKind,
    message: string,
    details: Record<string, string | number> = {},
    status?: number,
  ) {
    super(message);
    this.name = "FirmwareError";
    this.kind = kind;
    this.details = details;
    this.status = status;
  }
}

/** File entry of a `version.json` manifest. */
export interface ManifestFileEntry {
  url?: string;
  versioned_url?: string;
  size?: number;
  sha256?: string;
}

/** Subset of `version.json` written by the firmware release pipeline. */
export interface VersionManifest {
  version?: string;
  update?: ManifestFileEntry;
  merged?: ManifestFileEntry;
  [key: string]: unknown;
}

/** Result of resolving a project/version/method selection to a downloadable file. */
export interface ResolvedFirmware {
  project: FirmwareProject;
  mode: FirmwareMode;
  /** Version requested by the user (`latest` or the custom value). */
  requestedVersion: string;
  /** Concrete version shown in the UI (resolved from the manifest for `latest`). */
  version: string;
  url: string;
  expectedSize?: number;
  expectedSha256?: string;
}

/** Options for {@link resolveFirmware}. */
export interface ResolveOptions {
  origin?: string;
  signal?: AbortSignal;
}

/** Options for {@link downloadFirmware}. */
export interface DownloadOptions {
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
}

/** Origin that hosts all firmware files. */
export const FIRMWARE_ORIGIN = "https://dl.acenova.tech";

/**
 * Hosts that serve the WebUI separately from the firmware origin and load the
 * firmware cross-origin from {@link FIRMWARE_ORIGIN}. The storage bucket must
 * allow these origins via CORS (see examples/typescript/ONLINE-FIRMWARE.md).
 */
const CROSS_ORIGIN_FIRMWARE_HOSTS: ReadonlySet<string> = new Set(["esptool.acenova.tech"]);

/** Minimal location information used to resolve the firmware origin. */
export interface FirmwareLocation {
  hostname: string;
  origin: string;
  search?: string;
}

/**
 * Resolve the firmware origin.
 *
 * - `?fwOrigin=` always wins (staging/other deployments).
 * - Hosts listed in {@link CROSS_ORIGIN_FIRMWARE_HOSTS} (for example
 *   `esptool.acenova.tech`) load firmware from {@link FIRMWARE_ORIGIN}; this
 *   requires the CORS rule on the bucket.
 * - `dl.acenova.tech`, other `*.acenova.tech` hosts and the Parcel dev server
 *   use their own origin (same-origin requests; local dev is proxied by
 *   `.proxyrc.json`).
 * @param {FirmwareLocation} [location] Location override, defaults to window.location.
 * @returns {string} Origin without a trailing slash.
 */
export function firmwareOrigin(location?: FirmwareLocation | null): string {
  const loc = location ?? (typeof window === "undefined" ? null : window.location);
  if (loc) {
    const override = new URLSearchParams(loc.search ?? "").get("fwOrigin");
    if (override) return override.replace(/\/+$/, "");
    const host = loc.hostname;
    if (CROSS_ORIGIN_FIRMWARE_HOSTS.has(host)) {
      return FIRMWARE_ORIGIN;
    }
    if (host === "dl.acenova.tech" || host.endsWith(".acenova.tech")) {
      return loc.origin;
    }
    // Parcel's dev server proxies the firmware paths, so localhost can also use
    // the same-origin URLs (see .proxyrc.json).
    if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
      return loc.origin;
    }
  }
  return FIRMWARE_ORIGIN;
}

/**
 * Whether the page runs on an origin that can load firmware without CORS:
 * dl.acenova.tech (or a subdomain), the Parcel dev server, or any origin when
 * `?fwOrigin=` is explicitly provided.
 * @returns {boolean} True when online firmware loading is expected to work.
 */
export function firmwareHostSupported(): boolean {
  if (typeof window === "undefined" || !window.location) return true;
  if (new URLSearchParams(window.location.search).get("fwOrigin")) return true;
  const host = window.location.hostname;
  return (
    host === "dl.acenova.tech" ||
    host.endsWith(".acenova.tech") ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]"
  );
}

/**
 * Build an absolute path on the firmware origin.
 * @param {string} path Path relative to the origin.
 * @param {string} origin Firmware origin.
 * @returns {string} Absolute URL.
 */
function originPath(path: string, origin: string): string {
  return new URL(path, origin.replace(/\/+$/, "") + "/").toString();
}

/**
 * Build the URL of one firmware file.
 * @param {FirmwareProject} project Project entry.
 * @param {string} version Version folder (`latest` or a concrete version).
 * @param {FirmwareMode} mode Flash method.
 * @param {string} [origin] Firmware origin, defaults to {@link firmwareOrigin}.
 * @returns {string} Absolute firmware URL.
 */
export function firmwareUrl(
  project: FirmwareProject,
  version: string,
  mode: FirmwareMode,
  origin: string = firmwareOrigin(),
): string {
  return originPath(`${project.basePath}/${version}/${FIRMWARE_FILE_NAMES[mode]}`, origin);
}

/**
 * Validate a version supplied by the user.
 * @param {string} value Raw input value.
 * @returns {string | null} Normalized version, or null when invalid.
 */
export function normalizeVersion(value: string): string | null {
  const version = value.trim();
  if (version === "") return null;
  if (version === LATEST_VERSION) return LATEST_VERSION;
  if (!/^[0-9A-Za-z][0-9A-Za-z._-]*$/.test(version)) return null;
  return version;
}

/**
 * Read the chip id from an ESP image header.
 * @param {Uint8Array} data Firmware image.
 * @returns {number | null} Chip id, or null when the data is not an ESP image.
 */
export function imageChipId(data: Uint8Array): number | null {
  if (data.length < IMAGE_HEADER_LENGTH || data[0] !== IMAGE_MAGIC) return null;
  return data[12] | (data[13] << 8);
}

/**
 * Map an image chip id to a chip name.
 * @param {number} chipId Image chip id.
 * @returns {string | null} Chip name such as `ESP32-S3`, or null when unknown.
 */
export function chipNameForId(chipId: number): string | null {
  return CHIP_ID_NAMES[chipId] ?? null;
}

/**
 * Format a byte count for the UI.
 * @param {number} bytes Byte count.
 * @returns {string} Human readable size.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

/**
 * Compute the SHA-256 digest of an image when Web Crypto is available.
 * @param {Uint8Array} data Image bytes.
 * @returns {Promise<string | null>} Lowercase hex digest, or null when unavailable.
 */
export async function sha256Hex(data: Uint8Array): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Fetch and parse an optional JSON manifest. Missing manifests (older versions,
 * projects without one) resolve to null; aborts are re-thrown.
 * @param {string} url Manifest URL.
 * @param {AbortSignal | undefined} signal Abort signal.
 * @returns {Promise<VersionManifest | null>} Parsed manifest or null.
 */
async function fetchManifest(url: string, signal?: AbortSignal): Promise<VersionManifest | null> {
  try {
    const response = await fetch(url, { signal, cache: "no-store" });
    if (!response.ok) return null;
    return (await response.json()) as VersionManifest;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return null;
  }
}

/**
 * Resolve a selection to a concrete firmware file and, when available, its
 * expected size/hash from `version.json`.
 * @param {FirmwareProject} project Project entry.
 * @param {string} requestedVersion `latest` or a concrete version.
 * @param {FirmwareMode} mode Flash method.
 * @param {ResolveOptions} [options] Origin override and abort signal.
 * @returns {Promise<ResolvedFirmware>} Resolved firmware metadata.
 */
export async function resolveFirmware(
  project: FirmwareProject,
  requestedVersion: string,
  mode: FirmwareMode,
  options: ResolveOptions = {},
): Promise<ResolvedFirmware> {
  const origin = (options.origin ?? firmwareOrigin()).replace(/\/+$/, "");
  let version = requestedVersion;
  let entry: ManifestFileEntry | undefined;

  if (requestedVersion === LATEST_VERSION) {
    if (project.manifestPath) {
      const manifest = await fetchManifest(originPath(project.manifestPath, origin), options.signal);
      if (manifest?.version?.trim()) version = manifest.version.trim();
      entry = mode === "full" ? manifest?.merged : manifest?.update;
    }
  } else {
    // Per-version manifests may not exist (older releases); use them when present.
    const manifest = await fetchManifest(
      originPath(`${project.basePath}/${requestedVersion}/version.json`, origin),
      options.signal,
    );
    version = manifest?.version?.trim() || requestedVersion;
    entry = mode === "full" ? manifest?.merged : manifest?.update;
  }

  return {
    project,
    mode,
    requestedVersion,
    version,
    url: firmwareUrl(project, requestedVersion === LATEST_VERSION ? LATEST_VERSION : version, mode, origin),
    expectedSize: entry?.size,
    expectedSha256: entry?.sha256?.toLowerCase(),
  };
}

/**
 * Read a fetch body with download progress.
 * @param {Response} response Fetch response.
 * @param {(loaded: number, total: number) => void} [onProgress] Progress callback.
 * @returns {Promise<Uint8Array>} Response bytes.
 */
async function readBody(response: Response, onProgress?: (loaded: number, total: number) => void): Promise<Uint8Array> {
  const total = Number(response.headers.get("content-length")) || 0;
  if (!response.body) {
    const data = new Uint8Array(await response.arrayBuffer());
    onProgress?.(data.length, data.length);
    return data;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    chunks.push(value);
    loaded += value.length;
    onProgress?.(loaded, total);
  }

  const data = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return data;
}

/**
 * Download and validate one firmware file with a given fetch cache mode.
 * @param {ResolvedFirmware} resolved Resolved firmware metadata.
 * @param {DownloadOptions} options Abort signal and progress callback.
 * @param {RequestCache} cache Fetch cache mode.
 * @returns {Promise<Uint8Array>} Validated firmware bytes.
 */
async function downloadOnce(
  resolved: ResolvedFirmware,
  options: DownloadOptions,
  cache: RequestCache,
): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(resolved.url, { signal: options.signal, cache });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new FirmwareError("network", error instanceof Error ? error.message : String(error), {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  if (!response.ok) {
    throw new FirmwareError("http", `HTTP ${response.status}`, { status: response.status }, response.status);
  }

  const data = await readBody(response, options.onProgress);

  if (resolved.expectedSize !== undefined && data.length !== resolved.expectedSize) {
    throw new FirmwareError("size", `size mismatch: expected ${resolved.expectedSize}, got ${data.length}`, {
      expected: resolved.expectedSize,
      actual: data.length,
    });
  }

  if (resolved.expectedSha256) {
    const digest = await sha256Hex(data);
    if (digest !== null && digest.toLowerCase() !== resolved.expectedSha256) {
      throw new FirmwareError("checksum", "SHA-256 mismatch", {});
    }
  }

  const chipId = imageChipId(data);
  if (chipId === null) {
    throw new FirmwareError("image", "not an ESP image", {});
  }
  const chipName = chipNameForId(chipId);
  if (chipName !== null && chipFamily(chipName) !== chipFamily(resolved.project.chip)) {
    throw new FirmwareError("chip", `image is for ${chipName}, project is ${resolved.project.chip}`, {
      actual: chipName,
      expected: resolved.project.chip,
      project: resolved.project.name,
    });
  }

  return data;
}

/**
 * Download a resolved firmware file and validate its size, SHA-256 (when the
 * manifest provides one) and ESP image header/chip id.
 *
 * The browser HTTP cache is used when possible: versioned URLs are immutable,
 * while `latest` URLs are revalidated by the checksum below. If a cached copy
 * turns out to be stale (size/SHA-256 mismatch), it is fetched once more with
 * the cache bypassed.
 * @param {ResolvedFirmware} resolved Resolved firmware metadata.
 * @param {DownloadOptions} [options] Abort signal and progress callback.
 * @returns {Promise<Uint8Array>} Validated firmware bytes.
 */
export async function downloadFirmware(resolved: ResolvedFirmware, options: DownloadOptions = {}): Promise<Uint8Array> {
  try {
    return await downloadOnce(resolved, options, "default");
  } catch (error) {
    const maybeStale = error instanceof FirmwareError && (error.kind === "checksum" || error.kind === "size");
    if (!maybeStale || !resolved.expectedSha256) throw error;
    return downloadOnce(resolved, options, "reload");
  }
}
