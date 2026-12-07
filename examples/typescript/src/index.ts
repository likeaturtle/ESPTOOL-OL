const baudrates = document.getElementById("baudrates") as HTMLSelectElement;
const consoleBaudrates = document.getElementById("consoleBaudrates") as HTMLSelectElement;
const reconnectDelay = document.getElementById("reconnectDelay") as HTMLInputElement;
const maxRetriesInput = document.getElementById("maxRetries") as HTMLInputElement;
const connectButton = document.getElementById("connectButton") as HTMLButtonElement;
const traceButton = document.getElementById("copyTraceButton") as HTMLButtonElement;
const disconnectButton = document.getElementById("disconnectButton") as HTMLButtonElement;
const resetButton = document.getElementById("resetButton") as HTMLButtonElement;
const consoleStartButton = document.getElementById("consoleStartButton") as HTMLButtonElement;
const consoleStopButton = document.getElementById("consoleStopButton") as HTMLButtonElement;
const eraseButton = document.getElementById("eraseButton") as HTMLButtonElement;
const disconnectGroup = document.getElementById("disconnectGroup");
const addFileButton = document.getElementById("addFile") as HTMLButtonElement;
const addHexFileButton = document.getElementById("addHexFile") as HTMLButtonElement;
const hexFileInput = document.getElementById("hexFileInput") as HTMLInputElement;
const eraseAllCheckbox = document.getElementById("eraseAll") as HTMLInputElement;
const programButton = document.getElementById("programButton");
const filesDiv = document.getElementById("files");
const flashSettingsDiv = document.getElementById("flashSettings");
const programBtnWrap = document.getElementById("programBtnWrap");
const terminal = document.getElementById("terminal");
const programDiv = document.getElementById("program");
const consoleDiv = document.getElementById("console");
const lblBaudrate = document.getElementById("lblBaudrate");
const baudrateGroup = document.getElementById("baudrateGroup");
const consoleBaudGroup = document.getElementById("consoleBaudGroup");
const lblConsoleFor = document.getElementById("lblConsoleFor");
const lblConnTo = document.getElementById("lblConnTo");
const tableBody = document.getElementById("tableBody") as HTMLTableSectionElement;
const alertDiv = document.getElementById("alertDiv");
const flashMode = document.getElementById("flashMode") as HTMLSelectElement;
const flashFreq = document.getElementById("flashFreq") as HTMLSelectElement;
const flashSize = document.getElementById("flashSize") as HTMLSelectElement;

const debugLogging = document.getElementById("debugLogging") as HTMLInputElement;

// Online firmware picker
const projectSelect = document.getElementById("projectSelect") as HTMLSelectElement;
const versionModeSelect = document.getElementById("versionMode") as HTMLSelectElement;
const customVersionGroup = document.getElementById("customVersionGroup");
const customVersionInput = document.getElementById("customVersion") as HTMLInputElement;
const versionOptions = document.getElementById("versionOptions") as HTMLDataListElement;
const fwModeSelect = document.getElementById("fwMode") as HTMLSelectElement;
const fwStatus = document.getElementById("fwStatus");
const fwConfirmButton = document.getElementById("fwConfirm") as HTMLButtonElement;
const firmwarePicker = document.getElementById("firmwarePicker");

// This is a frontend example of Esptool-JS using local bundle file
// To optimize use a CDN hosted version like
// https://unpkg.com/esptool-js@0.5.0/bundle.js
import {
  ESPLoader,
  FlashOptions,
  FlashModeValues,
  FlashFreqValues,
  FlashSizeValues,
  LoaderOptions,
  Transport,
  WebUSBSerialPort,
  parseIntelHex,
} from "../../../lib";
import { serial } from "web-serial-polyfill";
import { t, initI18n, onLanguageChange } from "./i18n";
import {
  FIRMWARE_FILE_NAMES,
  FIRMWARE_PROJECTS,
  FirmwareError,
  FirmwareMode,
  FirmwareProject,
  LATEST_VERSION,
  ResolvedFirmware,
  chipFamily,
  downloadFirmware,
  firmwareHostSupported,
  formatBytes,
  normalizeVersion,
  resolveFirmware,
} from "./firmware";

const serialLib = !navigator.serial && navigator.usb ? serial : navigator.serial;
const useWebUsb = document.getElementById("useWebUsb") as HTMLInputElement;

declare let Terminal; // Terminal is imported in HTML script

const term = new Terminal({ cols: 120, rows: 40 });
term.open(terminal);

let terminalResizeTimer: number | undefined;

/**
 * Fit the terminal to its container. The console column is narrower now, so a
 * fixed 120 columns would clip the right side of long output lines.
 * @returns {void}
 */
function fitTerminal() {
  const xtermEl = terminal.querySelector(".xterm") as HTMLElement | null;
  const screen = terminal.querySelector(".xterm-screen") as HTMLElement | null;
  if (!xtermEl || !screen) return;

  const style = getComputedStyle(xtermEl);
  const width = xtermEl.clientWidth - parseFloat(style.paddingLeft || "0") - parseFloat(style.paddingRight || "0");
  const height = xtermEl.clientHeight - parseFloat(style.paddingTop || "0") - parseFloat(style.paddingBottom || "0");
  const screenRect = screen.getBoundingClientRect();
  if (width <= 0 || height <= 0 || !screenRect.width || !screenRect.height || !term.cols || !term.rows) return;

  const cols = Math.max(40, Math.floor(width / (screenRect.width / term.cols)));
  const rows = Math.max(10, Math.floor(height / (screenRect.height / term.rows)));
  if (cols !== term.cols || rows !== term.rows) {
    term.resize(cols, rows);
  }
}

fitTerminal();
window.addEventListener("resize", () => {
  window.clearTimeout(terminalResizeTimer);
  terminalResizeTimer = window.setTimeout(fitTerminal, 100);
});

let device = null;
let deviceInfo = null;
let usingWebUsb = false;
let transport: Transport;
let chip: string = null;
let esploader: ESPLoader;

/** One selection of the online firmware picker. */
interface FirmwareSelection {
  project: FirmwareProject;
  version: string;
  mode: FirmwareMode;
}

/** A downloaded firmware image together with its resolved metadata. */
interface LoadedFirmware {
  resolved: ResolvedFirmware;
  data: Uint8Array;
}

let firmwareSelection: FirmwareSelection | null = null;
let loadedFirmware: LoadedFirmware | null = null;
let firmwareState: "idle" | "loading" | "ready" | "error" = "idle";
let firmwareError: FirmwareError | null = null;
let firmwareResolving: ResolvedFirmware | null = null;
let firmwareProgress: { loaded: number; total: number } | null = null;
let firmwareRequestId = 0;
let firmwareAbort: AbortController | null = null;
/** Downloaded firmwares for this session, keyed by URL + manifest hash. */
const firmwareCache = new Map<string, Uint8Array>();

traceButton.classList.add("hidden");
consoleStopButton.classList.add("hidden");
resetButton.classList.add("hidden");
filesDiv.classList.add("hidden");
flashSettingsDiv.classList.add("hidden");
programBtnWrap.classList.add("hidden");

// Initialize i18n — must run after DOM elements are available
initI18n();
onLanguageChange(() => {
  updateConnLabel();
  renderVersionOptions(selectedProject());
  renderFirmwareStatus();
});

// Update "Connected to device: <chip>" label with current language + chip name
function updateConnLabel() {
  if (chip) {
    lblConnTo.textContent = t("program.connected") + chip;
  }
}

/**
 * The built in Event object.
 * @external Event
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/API/Event}
 */

/** File input that stores the selected binary image and its name. */
type SelectedFileInput = HTMLInputElement & { data?: Uint8Array; fileName?: string };

/** Table row that may hold a parsed HEX region or a downloaded firmware image. */
type ImageRow = HTMLTableRowElement & { imageData?: Uint8Array; fwData?: Uint8Array };

/**
 * Show the program alert.
 * @param {string} message Alert text.
 * @returns {void}
 */
function showAlert(message: string) {
  const alertMsg = document.getElementById("alertmsg");
  if (alertMsg) alertMsg.innerHTML = "<strong>" + message + "</strong>";
  alertDiv.classList.remove("hidden");
}

/**
 * Hide the program alert.
 * @returns {void}
 */
function hideAlert() {
  alertDiv.classList.add("hidden");
}

/**
 * The project entry currently selected in the dropdown.
 * @returns {FirmwareProject | null} Selected project, or null in manual mode.
 */
function selectedProject(): FirmwareProject | null {
  return FIRMWARE_PROJECTS.find((project) => project.id === projectSelect.value) ?? null;
}

/**
 * Fill the version suggestion list with the known versions of a project.
 * @param {FirmwareProject | null} project Selected project.
 * @returns {void}
 */
function renderVersionSuggestions(project: FirmwareProject | null) {
  versionOptions.innerHTML = "";
  if (!project) return;
  for (const version of project.versions) {
    const option = document.createElement("option");
    option.value = version;
    versionOptions.appendChild(option);
  }
}

/**
 * Rebuild the version dropdown: latest, the project's known versions, then the
 * custom-version entry. The current selection is kept when it still exists.
 * @param {FirmwareProject | null} project Selected project.
 * @returns {void}
 */
function renderVersionOptions(project: FirmwareProject | null) {
  const previous = versionModeSelect.value;
  versionModeSelect.innerHTML = "";

  const latestOption = document.createElement("option");
  latestOption.value = LATEST_VERSION;
  latestOption.textContent = t("fw.versionLatest");
  versionModeSelect.appendChild(latestOption);

  if (project) {
    for (const version of project.versions) {
      const option = document.createElement("option");
      option.value = version;
      option.textContent = version;
      versionModeSelect.appendChild(option);
    }
  }

  const customOption = document.createElement("option");
  customOption.value = "custom";
  customOption.textContent = t("fw.versionCustom");
  versionModeSelect.appendChild(customOption);

  const values = Array.from(versionModeSelect.options).map((option) => option.value);
  versionModeSelect.value = values.includes(previous) ? previous : LATEST_VERSION;
}

/**
 * Toggle the custom version input; it is only shown when "custom" is selected.
 * @returns {void}
 */
function toggleCustomVersion() {
  const custom = versionModeSelect.value === "custom";
  customVersionGroup.classList.toggle("hidden", !custom);
  if (custom) customVersionInput.focus();
}

/**
 * Read the current picker state and validate the version input.
 * @returns {{ selection: FirmwareSelection } | { message: string } | null} Selection, validation error, or null in manual mode.
 */
function currentFirmwareSelection(): { selection: FirmwareSelection } | { message: string } | null {
  const project = selectedProject();
  if (!project) return null;
  const mode = fwModeSelect.value as FirmwareMode;
  if (versionModeSelect.value !== "custom") {
    // "latest" or one of the known versions listed in the dropdown.
    const selected = versionModeSelect.value;
    const version = selected === LATEST_VERSION ? LATEST_VERSION : normalizeVersion(selected);
    if (!version) return { message: t("fw.error.version") };
    return { selection: { project, version, mode } };
  }
  const version = normalizeVersion(customVersionInput.value);
  if (!version) return { message: t("fw.error.version") };
  return { selection: { project, version, mode } };
}

/**
 * Download progress text for the status line.
 * @returns {string} Localized progress text.
 */
function firmwareProgressText(): string {
  if (!firmwareProgress) return "";
  const { loaded, total } = firmwareProgress;
  if (total > 0) {
    return t("fw.status.progress", {
      percent: Math.min(100, Math.round((loaded / total) * 100)),
      loaded: formatBytes(loaded),
      total: formatBytes(total),
    });
  }
  return t("fw.status.progressUnknown", { loaded: formatBytes(loaded) });
}

/**
 * Localized message for a firmware failure.
 * @param {FirmwareError} error Failure.
 * @returns {string} Localized message.
 */
function firmwareErrorMessage(error: FirmwareError): string {
  const details = error.details;
  switch (error.kind) {
    case "version":
      // Re-resolve through t() so the message follows language changes.
      return t("fw.error.version");
    case "http":
      return t("fw.error.http", { status: details.status ?? error.status ?? "" });
    case "size":
      return t("fw.error.size", { expected: details.expected ?? "", actual: details.actual ?? "" });
    case "checksum":
      return t("fw.error.checksum");
    case "image":
      return t("fw.error.image");
    case "chip":
      return t("fw.error.imageChip", {
        project: details.project ?? "",
        expected: details.expected ?? "",
        actual: details.actual ?? "",
      });
    default:
      return t("fw.error.network", { error: error.message });
  }
}

/**
 * Canonical chip family of the connected device. `chip` holds the descriptive
 * string from `ESPLoader.main()` (for example `ESP32-S3 (QFN56) (revision v0.2)`),
 * so prefer `esploader.chip.CHIP_NAME` and otherwise normalize the description.
 * @returns {string | null} Chip family such as `ESP32-S3`, or null when not connected.
 */
function connectedChipFamily(): string | null {
  const canonical = esploader?.chip?.CHIP_NAME;
  if (canonical) return chipFamily(canonical);
  if (chip) return chipFamily(chip);
  return null;
}

/**
 * True when a downloaded firmware does not match the connected chip. Only the
 * chip family is compared, so package/revision suffixes such as
 * `(QFN56) (revision v0.2)` do not block a valid ESP32-S3.
 * @returns {{ expected: string; actual: string } | null} Mismatch details, or null.
 */
function chipMismatch(): { expected: string; actual: string } | null {
  if (!loadedFirmware || !transport) return null;
  const actual = connectedChipFamily();
  if (!actual) return null;
  const expected = chipFamily(loadedFirmware.resolved.project.chip);
  if (!expected || actual === expected) return null;
  return { expected, actual };
}

/**
 * Update the firmware status box and the confirm button state.
 * @param {"info" | "ok" | "warn" | "error"} kind Visual style.
 * @param {string} message Status text.
 * @returns {void}
 */
function setFirmwareStatus(kind: "info" | "ok" | "warn" | "error", message: string) {
  fwStatus.className = `fw-status ${kind}`;
  fwStatus.textContent = message;
  updateFirmwareControls();
}

/**
 * Update the firmware form state: manual file selection disables the flash
 * method/version controls and the confirm button, and the confirm button is
 * also disabled while a download is running.
 * @returns {void}
 */
function updateFirmwareControls() {
  const manual = !selectedProject();
  fwModeSelect.disabled = manual;
  versionModeSelect.disabled = manual;
  customVersionInput.disabled = manual;
  fwConfirmButton.disabled = manual || firmwareState === "loading";
}

/**
 * Render the firmware status box from the current state.
 * @returns {void}
 */
function renderFirmwareStatus() {
  if (firmwareState === "loading") {
    const resolved = firmwareResolving;
    if (!resolved) {
      setFirmwareStatus(
        "info",
        t("fw.status.resolving", {
          project: firmwareSelection?.project.name ?? "",
          version: firmwareSelection?.version ?? "",
        }),
      );
      return;
    }
    setFirmwareStatus(
      "info",
      t("fw.status.loading", {
        project: resolved.project.name,
        version: resolved.version,
        file: FIRMWARE_FILE_NAMES[resolved.mode],
        progress: firmwareProgressText(),
      }),
    );
    return;
  }

  if (firmwareState === "error" && firmwareError) {
    setFirmwareStatus("error", firmwareErrorMessage(firmwareError));
    return;
  }

  if (firmwareState === "ready" && loadedFirmware) {
    const { resolved, data } = loadedFirmware;
    const offset = resolved.mode === "full" ? resolved.project.fullOffset : resolved.project.updateOffset;
    const base =
      t("fw.status.ready", {
        project: resolved.project.name,
        version: resolved.version,
        file: FIRMWARE_FILE_NAMES[resolved.mode],
        size: formatBytes(data.length),
        address: formatAddress(offset),
      }) + (resolved.expectedSha256 ? t("fw.status.verified") : "");
    const mismatch = chipMismatch();
    if (mismatch) {
      setFirmwareStatus("warn", base + t("fw.status.chipMismatch", { ...mismatch, project: resolved.project.name }));
    } else {
      setFirmwareStatus("ok", base);
    }
    return;
  }

  if (selectedProject()) {
    setFirmwareStatus("info", t("fw.status.idle"));
  } else {
    setFirmwareStatus("info", t(firmwareHostSupported() ? "fw.status.manual" : "fw.status.offOrigin"));
  }
}

/**
 * Remove the online firmware row from the flash table.
 * @returns {void}
 */
function removeFirmwareRows() {
  for (let index = tableBody.rows.length - 1; index >= 0; index--) {
    if (tableBody.rows[index].dataset.kind === "firmware") {
      tableBody.deleteRow(index);
    }
  }
}

/**
 * Remove the empty placeholder BIN row created at startup. It is only needed
 * when no online firmware row is shown; once a firmware is applied the extra
 * "select a file" row below it is redundant. Rows added by the user (which
 * have a remove button) and rows with a selected file are kept.
 * @returns {void}
 */
function removeBlankPlaceholderRows() {
  for (let index = tableBody.rows.length - 1; index >= 0; index--) {
    const row = tableBody.rows[index] as ImageRow;
    // Online firmware and HEX rows carry their own kind.
    if (row.dataset.kind) continue;
    // A row added through "Add File" has a remove button, so it is not the placeholder.
    if (row.cells[2]?.querySelector("input")) continue;
    if (imageFromRow(row).data != null) continue;
    tableBody.deleteRow(index);
  }
}

/**
 * Add (or clear) the read-only row that holds a downloaded firmware image.
 * The address is fixed by the flash method so a full image can never be
 * written to the application partition and vice versa.
 * @param {Uint8Array | null} data Firmware bytes, or null to remove the row.
 * @param {ResolvedFirmware | null} resolved Resolved metadata for the row label.
 * @returns {void}
 */
function setFirmwareRow(data: Uint8Array | null, resolved: ResolvedFirmware | null) {
  removeFirmwareRows();
  if (!data || !resolved) {
    if (tableBody.rows.length === 0) addBlankFileRow();
    return;
  }

  // Drop the startup placeholder so only the firmware row shows by default.
  removeBlankPlaceholderRows();

  const row = tableBody.insertRow(0) as ImageRow;
  row.dataset.kind = "firmware";
  row.fwData = data;

  // Column 1 - Address, forced by the flash method
  const addressCell = row.insertCell(0);
  const addressInput = document.createElement("input");
  addressInput.type = "text";
  addressInput.readOnly = true;
  addressInput.title = t("fw.addressAuto");
  addressInput.value = formatAddress(
    resolved.mode === "full" ? resolved.project.fullOffset : resolved.project.updateOffset,
  );
  addressCell.appendChild(addressInput);

  // Column 2 - Firmware label
  const fileCell = row.insertCell(1);
  fileCell.classList.add("fw-file-cell");
  const name = document.createElement("div");
  name.className = "fw-name";
  name.textContent = `${resolved.project.name} ${resolved.version} · ${FIRMWARE_FILE_NAMES[resolved.mode]}`;
  const meta = document.createElement("div");
  meta.className = "fw-meta";
  meta.textContent =
    formatBytes(data.length) + (resolved.expectedSha256 ? ` · SHA-256 ${resolved.expectedSha256.slice(0, 12)}…` : "");
  fileCell.appendChild(name);
  fileCell.appendChild(meta);
  fileCell.title = `${name.textContent}\n${meta.textContent}`;

  // Column 3 - No remove button: switch the project dropdown to "manual" instead
  const actionCell = row.insertCell(2);
  actionCell.classList.add("action-cell");

  addProgressCell(row);
}

/**
 * Cancel the running download and reset the picker to an idle state.
 * @returns {void}
 */
function resetFirmwareState() {
  firmwareAbort?.abort();
  firmwareAbort = null;
  firmwareRequestId++;
  firmwareSelection = null;
  loadedFirmware = null;
  firmwareResolving = null;
  firmwareProgress = null;
  firmwareError = null;
  firmwareState = "idle";
  setFirmwareRow(null, null);
  renderFirmwareStatus();
}

/**
 * Cache key that also changes when the manifest digest changes, so a new
 * `latest` release is never served from memory.
 * @param {ResolvedFirmware} resolved Resolved firmware metadata.
 * @returns {string} Cache key.
 */
function firmwareCacheKey(resolved: ResolvedFirmware): string {
  return `${resolved.url}#${resolved.expectedSha256 ?? ""}`;
}

/**
 * Store a verified firmware, render the table row and update the status.
 * @param {ResolvedFirmware} resolved Resolved firmware metadata.
 * @param {Uint8Array} data Verified firmware bytes.
 * @returns {void}
 */
function finishFirmwareLoad(resolved: ResolvedFirmware, data: Uint8Array) {
  loadedFirmware = { resolved, data };
  firmwareResolving = null;
  firmwareProgress = null;
  firmwareState = "ready";
  setFirmwareRow(data, resolved);
  renderFirmwareStatus();
}

/**
 * Download the firmware matching the current picker selection.
 * @returns {Promise<void>} Resolves when the download finishes or fails.
 */
async function loadSelectedFirmware() {
  const current = currentFirmwareSelection();
  if (current === null) {
    firmwareSelection = null;
    resetFirmwareState();
    return;
  }
  if ("message" in current) {
    firmwareAbort?.abort();
    firmwareRequestId++;
    firmwareSelection = null;
    loadedFirmware = null;
    firmwareResolving = null;
    firmwareProgress = null;
    firmwareError = new FirmwareError("version", current.message);
    firmwareState = "error";
    setFirmwareRow(null, null);
    renderFirmwareStatus();
    return;
  }

  const { project, version, mode } = current.selection;
  const requestId = ++firmwareRequestId;
  firmwareAbort?.abort();
  const controller = new AbortController();
  firmwareAbort = controller;

  firmwareSelection = { project, version, mode };
  loadedFirmware = null;
  firmwareResolving = null;
  firmwareProgress = null;
  firmwareError = null;
  firmwareState = "loading";
  setFirmwareRow(null, null);
  renderFirmwareStatus();

  try {
    const resolved = await resolveFirmware(project, version, mode, { signal: controller.signal });
    if (requestId !== firmwareRequestId) return;
    firmwareResolving = resolved;
    renderFirmwareStatus();

    const cached = firmwareCache.get(firmwareCacheKey(resolved));
    if (cached) {
      finishFirmwareLoad(resolved, cached);
      return;
    }

    const data = await downloadFirmware(resolved, {
      signal: controller.signal,
      onProgress: (loaded, total) => {
        if (requestId !== firmwareRequestId) return;
        firmwareProgress = { loaded, total };
        renderFirmwareStatus();
      },
    });
    if (requestId !== firmwareRequestId) return;

    firmwareCache.set(firmwareCacheKey(resolved), data);
    finishFirmwareLoad(resolved, data);
  } catch (error) {
    if (controller.signal.aborted || requestId !== firmwareRequestId) return;
    firmwareResolving = null;
    firmwareProgress = null;
    firmwareState = "error";
    firmwareError =
      error instanceof FirmwareError
        ? error
        : new FirmwareError("network", error instanceof Error ? error.message : String(error), {
            error: error instanceof Error ? error.message : String(error),
          });
    setFirmwareRow(null, null);
    renderFirmwareStatus();
  }
}

/**
 * Populate the project dropdown and wire up the picker events.
 * @returns {void}
 */
function initFirmwarePicker() {
  const firstProject = FIRMWARE_PROJECTS[0];
  for (const project of FIRMWARE_PROJECTS) {
    const option = document.createElement("option");
    option.value = project.id;
    option.textContent = project.name;
    projectSelect.appendChild(option);
  }
  // Only offer the picker on an origin that can reach the firmware host without
  // CORS; elsewhere fall back to manual file selection. Nothing is downloaded
  // until the user confirms a selection after connecting.
  const supportedHost = firmwareHostSupported();
  if (firstProject && supportedHost) {
    projectSelect.value = firstProject.id;
  }
  renderVersionOptions(selectedProject());
  renderVersionSuggestions(selectedProject());
  toggleCustomVersion();
  renderFirmwareStatus();

  projectSelect.addEventListener("change", () => {
    renderVersionOptions(selectedProject());
    renderVersionSuggestions(selectedProject());
    resetFirmwareState();
  });
  fwModeSelect.addEventListener("change", () => resetFirmwareState());
  versionModeSelect.addEventListener("change", () => {
    toggleCustomVersion();
    resetFirmwareState();
  });
  customVersionInput.addEventListener("input", () => resetFirmwareState());
  fwConfirmButton.onclick = () => void loadSelectedFirmware();
}

/**
 * Format a flash offset for the address field.
 * @param {number} address Flash offset.
 * @returns {string} Hex address text.
 */
function formatAddress(address: number): string {
  return "0x" + address.toString(16);
}

/**
 * True when the row was created from an Intel HEX region.
 * @param {HTMLTableRowElement} row Flash table row.
 * @returns {boolean} Whether the row is a read-only HEX region.
 */
function isHexRow(row: HTMLTableRowElement): boolean {
  return row.dataset.kind === "hex";
}

/**
 * Read the address and image stored on a flash table row.
 * An empty BIN row has no image data.
 * @param {ImageRow} row Flash table row.
 * @returns {{ address: number, data: Uint8Array | undefined }} Address and image bytes.
 */
function imageFromRow(row: ImageRow): { address: number; data: Uint8Array | undefined } {
  const offsetInput = row.cells[0].querySelector("input");
  const address = offsetInput instanceof HTMLInputElement ? parseInt(offsetInput.value) : NaN;
  if (row.dataset.kind === "firmware") return { address, data: row.fwData };
  if (isHexRow(row)) return { address, data: row.imageData };
  const fileInput = row.cells[1].querySelector('input[type="file"]') as SelectedFileInput | null;
  return { address, data: fileInput?.data };
}

/**
 * File reader handler for a .bin row.
 * @param {Event} evt File select event.
 * @returns {void}
 */
function handleFileSelect(evt: Event) {
  const input = evt.target as SelectedFileInput;
  const file = input.files?.[0];

  if (!file) {
    input.data = undefined;
    input.fileName = undefined;
    return;
  }

  if (!file.name.toLowerCase().endsWith(".bin")) {
    input.value = "";
    input.data = undefined;
    input.fileName = undefined;
    showAlert(t("validate.binOnly"));
    return;
  }

  input.fileName = file.name;
  const reader = new FileReader();

  reader.onload = (ev: ProgressEvent<FileReader>) => {
    if (ev.target?.result instanceof ArrayBuffer) {
      input.data = new Uint8Array(ev.target.result);
      hideAlert();
    } else {
      input.data = undefined;
    }
  };

  reader.readAsArrayBuffer(file);
}

const espLoaderTerminal = {
  clean() {
    term.clear();
  },
  writeLine(data) {
    term.writeln(data);
  },
  write(data) {
    term.write(data);
  },
};

/**
 * Populate flash size and frequency dropdowns based on chip's supported values
 */
function populateFlashDropdowns() {
  if (!esploader || !esploader.chip) {
    return;
  }

  // Populate Flash Frequency dropdown
  flashFreq.innerHTML = `<option value="keep" data-i18n="flash.keep">${t("flash.keep")}</option>`;
  const flashFreqKeys = Object.keys(esploader.chip.FLASH_FREQUENCY).sort((a, b) => {
    const freqOrder = ["80m", "60m", "48m", "40m", "30m", "26m", "24m", "20m", "16m", "15m", "12m"];
    const indexA = freqOrder.indexOf(a);
    const indexB = freqOrder.indexOf(b);
    if (indexA !== -1 && indexB !== -1) return indexA - indexB;
    if (indexA !== -1) return -1;
    if (indexB !== -1) return 1;
    return a.localeCompare(b);
  });
  flashFreqKeys.forEach((freq) => {
    const option = document.createElement("option");
    option.value = freq;
    option.textContent = freq;
    flashFreq.appendChild(option);
  });
  flashFreq.options[0].selected = true;

  // Populate Flash Size dropdown
  flashSize.innerHTML = `<option value="detect" data-i18n="flash.detect">${t(
    "flash.detect",
  )}</option><option value="keep" data-i18n="flash.keep">${t("flash.keep")}</option>`;
  const flashSizeKeys = Object.keys(esploader.chip.FLASH_SIZES).sort((a, b) => {
    const sizeOrder = [
      "256KB",
      "512KB",
      "1MB",
      "2MB",
      "2MB-c1",
      "4MB",
      "4MB-c1",
      "8MB",
      "16MB",
      "32MB",
      "64MB",
      "128MB",
    ];
    const indexA = sizeOrder.indexOf(a);
    const indexB = sizeOrder.indexOf(b);
    if (indexA !== -1 && indexB !== -1) return indexA - indexB;
    if (indexA !== -1) return -1;
    if (indexB !== -1) return 1;
    return a.localeCompare(b);
  });
  flashSizeKeys.forEach((size) => {
    const option = document.createElement("option");
    option.value = size;
    option.textContent = size;
    flashSize.appendChild(option);
  });
  flashSize.options[1].selected = true;
}

/**
 * Request a serial device via Web Serial or opt-in CH340 WebUSB.
 * @returns {Promise<object>} Selected port.
 */
async function requestDevice() {
  if (useWebUsb.checked) {
    usingWebUsb = true;
    const port = await WebUSBSerialPort.requestPort();
    return port.asSerialPort();
  }
  usingWebUsb = false;
  return serialLib.requestPort({});
}

connectButton.onclick = async () => {
  try {
    if (device === null) {
      device = await requestDevice();
      deviceInfo = device.getInfo();
      transport = new Transport(device, true);
    }
    const flashOptions = {
      transport,
      baudrate: parseInt(baudrates.value),
      terminal: espLoaderTerminal,
      debugLogging: debugLogging.checked,
    } as LoaderOptions;
    esploader = new ESPLoader(flashOptions);

    chip = await esploader.main();

    // Populate flash dropdowns based on chip's supported values
    populateFlashDropdowns();

    // Temporarily broken
    // await esploader.flashId();
    // eslint-disable-next-line no-console
    console.log("Settings done for :" + chip);
    lblBaudrate.classList.add("hidden");
    baudrateGroup.classList.add("hidden");
    updateConnLabel();
    firmwarePicker.classList.remove("hidden");
    renderFirmwareStatus();
    lblConnTo.classList.remove("hidden");
    connectButton.classList.add("hidden");
    traceButton.classList.remove("hidden");
    disconnectGroup.classList.remove("hidden");
    filesDiv.classList.remove("hidden");
    flashSettingsDiv.classList.remove("hidden");
    programBtnWrap.classList.remove("hidden");
    consoleDiv.classList.add("hidden");
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error(e);
    term.writeln(`Error: ${e.message}`);
  }
};

traceButton.onclick = async () => {
  if (transport) {
    transport.returnTrace();
  }
};

resetButton.onclick = async () => {
  if (transport) {
    await transport.setDTR(false);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await transport.setDTR(true);
  }
};

eraseButton.onclick = async () => {
  eraseButton.disabled = true;
  try {
    await esploader.eraseFlash();
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error(e);
    term.writeln(`Error: ${e.message}`);
  } finally {
    eraseButton.disabled = false;
  }
};

/**
 * Add the progress cell used while programming a row.
 * Column order matches the table header: Address | File | Action | Progress.
 * @param {HTMLTableRowElement} row Flash table row.
 * @returns {void}
 */
function addProgressCell(row: HTMLTableRowElement) {
  const cell = row.insertCell(3);
  cell.classList.add("progress-cell");
  cell.style.visibility = "collapse";
  cell.innerHTML = `<progress value="0" max="100"></progress>`;
}

/**
 * Add the remove-button cell. The first BIN row has no button.
 * @param {HTMLTableRowElement} row Flash table row.
 * @param {boolean} includeButton Whether to show Remove.
 * @returns {void}
 */
function addRemoveCell(row: HTMLTableRowElement, includeButton: boolean) {
  const cell = row.insertCell(2);
  cell.classList.add("action-cell");
  if (!includeButton) return;
  const button = document.createElement("input");
  button.type = "button";
  button.setAttribute("class", "btn");
  button.setAttribute("value", t("table.remove"));
  button.onclick = function () {
    removeRow(row);
  };
  cell.appendChild(button);
}

/**
 * Add an empty BIN row to the flash table.
 * @returns {void}
 */
function addBlankFileRow() {
  const rowCount = tableBody.rows.length;
  const row = tableBody.insertRow(rowCount);

  //Column 1 - Offset
  const cell1 = row.insertCell(0);
  const element1 = document.createElement("input");
  element1.type = "text";
  element1.id = "offset" + rowCount;
  element1.value = "0x1000";
  cell1.appendChild(element1);

  // Column 2 - File selector
  const cell2 = row.insertCell(1);
  const fileCell = document.createElement("div");
  fileCell.classList.add("file-cell");
  const element2 = document.createElement("input");
  element2.type = "file";
  element2.accept = ".bin";
  element2.id = "selectFile" + rowCount;
  element2.name = "selected_File" + rowCount;
  element2.addEventListener("change", handleFileSelect, false);
  fileCell.appendChild(element2);
  cell2.appendChild(fileCell);

  addRemoveCell(row, rowCount > 0);
  addProgressCell(row);
}

addFileButton.onclick = () => addBlankFileRow();

/**
 * Append one read-only row for a contiguous HEX region.
 * @param {string} fileName Source HEX file name.
 * @param {number} address Flash offset from the HEX file.
 * @param {Uint8Array} data Region bytes.
 * @returns {void}
 */
function appendHexRow(fileName: string, address: number, data: Uint8Array) {
  const row = tableBody.insertRow(tableBody.rows.length) as ImageRow;
  row.dataset.kind = "hex";
  row.imageData = data;

  const addressCell = row.insertCell(0);
  const addressInput = document.createElement("input");
  addressInput.type = "text";
  addressInput.readOnly = true;
  addressInput.value = formatAddress(address);
  addressCell.appendChild(addressInput);

  const fileCell = row.insertCell(1);
  fileCell.classList.add("hex-file-cell");
  fileCell.textContent = t("table.hexInfo", { name: fileName, bytes: data.length });

  addRemoveCell(row, true);
  addProgressCell(row);
}

addHexFileButton.onclick = () => {
  hexFileInput.click();
};

hexFileInput.addEventListener("change", (evt: Event) => {
  const input = evt.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;

  if (!file.name.toLowerCase().endsWith(".hex")) {
    showAlert(t("validate.hexOnly"));
    return;
  }

  const reader = new FileReader();
  reader.onload = (ev: ProgressEvent<FileReader>) => {
    if (!(ev.target?.result instanceof ArrayBuffer)) {
      showAlert(t("validate.hexReadFailed"));
      return;
    }
    try {
      const segments = parseIntelHex(new Uint8Array(ev.target.result));
      if (segments.length === 0) {
        showAlert(t("validate.hexNoData"));
        return;
      }
      for (const segment of segments) {
        appendHexRow(file.name, segment.address, segment.data);
      }
      eraseAllCheckbox.checked = false;
      hideAlert();
    } catch (e) {
      showAlert(e instanceof Error ? e.message : String(e));
    }
  };
  reader.readAsArrayBuffer(file);
});

/**
 * The built in HTMLTableRowElement object.
 * @external HTMLTableRowElement
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/API/HTMLTableRowElement}
 */

/**
 * Remove file row from HTML Table
 * @param {HTMLTableRowElement} row Table row element to remove
 */
function removeRow(row: HTMLTableRowElement) {
  const rowIndex = Array.from(tableBody.rows).indexOf(row);
  if (rowIndex >= 0) tableBody.deleteRow(rowIndex);
}

/**
 * Clean devices variables on chip disconnect. Remove stale references if any.
 */
function cleanUp() {
  device = null;
  deviceInfo = null;
  usingWebUsb = false;
  transport = null;
  // Preserve chip name so console mode can display it if already detected
}

disconnectButton.onclick = async () => {
  if (transport) await transport.disconnect();

  term.reset();
  lblBaudrate.classList.remove("hidden");
  baudrateGroup.classList.remove("hidden");
  consoleBaudGroup.classList.remove("hidden");
  connectButton.classList.remove("hidden");
  disconnectGroup.classList.add("hidden");
  traceButton.classList.add("hidden");
  lblConnTo.classList.add("hidden");
  filesDiv.classList.add("hidden");
  flashSettingsDiv.classList.add("hidden");
  programBtnWrap.classList.add("hidden");
  alertDiv.classList.add("hidden");
  consoleDiv.classList.remove("hidden");
  cleanUp();
  firmwarePicker.classList.add("hidden");
  resetFirmwareState();
};

let isConsoleClosed = false;
let isReconnecting = false;

const sleep = async (ms: number) => {
  return new Promise((resolve) => setTimeout(resolve, ms));
};

consoleStartButton.onclick = async () => {
  if (device === null) {
    device = await requestDevice();
    transport = new Transport(device, true);
    deviceInfo = device.getInfo();

    // Set up device lost callback
    transport.setDeviceLostCallback(async () => {
      if (!isConsoleClosed && !isReconnecting) {
        term.writeln(t("msg.deviceLost"));
        await sleep(parseInt(reconnectDelay.value));
        isReconnecting = true;

        const maxRetries = parseInt(maxRetriesInput.value);
        let retryCount = 0;

        while (retryCount < maxRetries && !isConsoleClosed) {
          retryCount++;
          term.writeln(t("msg.reconnectAttempt", { count: retryCount, max: maxRetries }));

          let newDevice = null;
          if (usingWebUsb && navigator.usb) {
            const usbDevices = await navigator.usb.getDevices();
            const match = usbDevices.find(
              (usbDevice) =>
                usbDevice.vendorId === deviceInfo.usbVendorId && usbDevice.productId === deviceInfo.usbProductId,
            );
            if (match) {
              newDevice = new WebUSBSerialPort(match).asSerialPort();
            }
          } else if (serialLib && serialLib.getPorts) {
            const ports = await serialLib.getPorts();
            newDevice = (ports as SerialPort[]).find(
              (port) =>
                port.getInfo().usbVendorId === deviceInfo.usbVendorId &&
                port.getInfo().usbProductId === deviceInfo.usbProductId,
            );
          }

          if (newDevice) {
            device = newDevice;
            transport.updateDevice(device);
            term.writeln(t("msg.reconnectFound"));
            await transport.connect(parseInt(consoleBaudrates.value));
            term.writeln(t("msg.reconnectSuccess"));
            consoleStopButton.classList.remove("hidden");
            resetButton.classList.remove("hidden");
            isReconnecting = false;

            startConsoleReading();
            return;
          }

          if (retryCount < maxRetries) {
            term.writeln(t("msg.reconnectNotFound", { ms: parseInt(reconnectDelay.value) }));
            await sleep(parseInt(reconnectDelay.value));
          }
        }

        if (retryCount >= maxRetries) {
          term.writeln(t("msg.reconnectFailed", { max: maxRetries }));
          isReconnecting = false;
        }
      }
    });
  }

  // Detect chip name before starting console (briefly resets device)
  if (!chip) {
    try {
      const detectTransport = new Transport(device, true);
      const detectLoader = new ESPLoader({
        transport: detectTransport,
        baudrate: 115200,
        terminal: { clean() {}, writeLine() {}, write() {} },
      });
      chip = await detectLoader.main();
      await detectLoader.after("hard_reset");
      await detectTransport.disconnect();
    } catch (e) {
      // Detection failed (timeout, device not responding) — fall back to VID/PID
      console.log("Chip detection skipped:", e instanceof Error ? e.message : e);
    }
  }

  const deviceId = chip
    ? chip
    : `VID:0x${deviceInfo.usbVendorId.toString(16).toUpperCase()} PID:0x${deviceInfo.usbProductId
        .toString(16)
        .toUpperCase()}`;
  lblConsoleFor.textContent = t("console.connected") + deviceId;
  lblConsoleFor.classList.remove("hidden");
  consoleBaudGroup.classList.add("hidden");
  consoleStartButton.classList.add("hidden");
  consoleStopButton.classList.remove("hidden");
  resetButton.classList.remove("hidden");
  programDiv.classList.add("hidden");

  await transport.connect(parseInt(consoleBaudrates.value));
  isConsoleClosed = false;
  isReconnecting = false;

  startConsoleReading();
};

/**
 * IDF Monitor–style auto-coloring: inject ANSI codes by log level (E/W/I) so colors
 * work without CONFIG_LOG_COLORS on the device. Same regex as esp-idf-monitor.
 */
const IDF_LOG_LEVEL_REGEX = /^(I|W|E) \([\d.: -]+\)/;
const ANSI = {
  RED: "\x1b[1;31m",
  GREEN: "\x1b[0;32m",
  YELLOW: "\x1b[0;33m",
  NORMAL: "\x1b[0m",
};

/**
 * Use IDF Monitor style log level prefixes to inject ANSI color codes for better readability. Lines that don't match the pattern are returned unmodified.
 * @param {string} line Console line to colorize
 * @returns {string} Colorized console line
 */
function colorizeIdfLine(line: string): string {
  const match = IDF_LOG_LEVEL_REGEX.exec(line);
  if (!match) return line;
  const color = match[1] === "E" ? ANSI.RED : match[1] === "W" ? ANSI.YELLOW : ANSI.GREEN;
  return color + line + ANSI.NORMAL;
}

/**
 * Continuously read from the console until it's closed, applying colorization to IDF log lines. If the connection is lost, it will wait for reconnection and resume reading. Errors are caught and displayed in the terminal without breaking the reading loop.
 */
async function startConsoleReading() {
  if (isConsoleClosed || !transport) return;

  const decoder = new TextDecoder("utf-8");
  let lineBuffer = "";
  try {
    await transport.rawRead(
      (value) => {
        lineBuffer += decoder.decode(value);
        let idx: number;
        while ((idx = lineBuffer.indexOf("\n")) !== -1) {
          const lineWithEol = lineBuffer.slice(0, idx + 1);
          lineBuffer = lineBuffer.slice(idx + 1);
          const lineStripped = lineWithEol.replace(/\r?\n$/, "");
          const eol = lineWithEol.slice(lineStripped.length);
          term.write(colorizeIdfLine(lineStripped) + eol);
        }
      },
      () => isConsoleClosed,
    );
    if (lineBuffer.length > 0) {
      term.write(colorizeIdfLine(lineBuffer));
    }
  } catch (error) {
    if (!isConsoleClosed) {
      term.writeln(t("msg.consoleError", { error: error instanceof Error ? error.message : String(error) }));
    }
  }

  if (!isConsoleClosed) {
    term.writeln(t("msg.consoleLost"));
  }
}

consoleStopButton.onclick = async () => {
  isConsoleClosed = true;
  isReconnecting = false;
  if (transport) {
    await transport.disconnect();
    await transport.waitForUnlock(1500);
  }
  term.reset();
  consoleBaudGroup.classList.remove("hidden");
  consoleStartButton.classList.remove("hidden");
  consoleStopButton.classList.add("hidden");
  resetButton.classList.add("hidden");
  lblConsoleFor.classList.add("hidden");
  programDiv.classList.remove("hidden");
  cleanUp();
  firmwarePicker.classList.add("hidden");
  resetFirmwareState();
};

/**
 * Rows that will be flashed. An empty BIN row is the placeholder added at startup
 * and is skipped so a HEX-only program can run.
 * @returns {{ row: ImageRow, address: number, data: Uint8Array }[] | string} Images, or an error message.
 */
function imagesToFlash(): { row: ImageRow; address: number; data: Uint8Array }[] | string {
  const images: { row: ImageRow; address: number; data: Uint8Array }[] = [];
  const offsetArr: number[] = [];

  for (let index = 0; index < tableBody.rows.length; index++) {
    const row = tableBody.rows[index] as ImageRow;
    const image = imageFromRow(row);
    if (!isHexRow(row) && image.data == null) {
      // The empty placeholder BIN row added at startup is skipped so a HEX-only program can run.
      const addedByUser = row.cells[2].querySelector("input") != null;
      if (addedByUser) return t("validate.noFile", { row: index + 1 });
      continue;
    }
    if (image.data == null) return t("validate.noFile", { row: index + 1 });
    if (Number.isNaN(image.address)) return t("validate.offsetInvalid", { row: index + 1 });
    if (offsetArr.includes(image.address)) return t("validate.offsetDuplicate", { row: index + 1 });
    offsetArr.push(image.address);
    images.push({ row, address: image.address, data: image.data });
  }

  if (images.length === 0) return t("validate.noFileSelected");
  return images;
}

programButton.onclick = async () => {
  if (firmwareState === "loading") {
    showAlert(t("fw.error.waitDownload"));
    return;
  }

  const mismatch = chipMismatch();
  if (mismatch) {
    showAlert(
      t("fw.error.chipBlocked", {
        project: loadedFirmware?.resolved.project.name ?? "",
        expected: mismatch.expected,
        actual: mismatch.actual,
      }),
    );
    return;
  }

  const images = imagesToFlash();

  if (typeof images === "string") {
    showAlert(images);
    return;
  }

  hideAlert();

  const fileArray = [];
  const progressBars = [];

  for (const image of images) {
    const progressBar = image.row.cells[3].childNodes[0] as HTMLProgressElement;
    progressBar.textContent = "0";
    progressBar.value = 0;

    // Keep the column layout intact while flashing: hiding the whole action
    // cell with display:none collapses the table by one column and the progress
    // bar visually shifts into the "操作" column. Hide only the remove button.
    const actionButton = image.row.cells[2].querySelector("input");
    if (actionButton) actionButton.style.visibility = "hidden";
    image.row.cells[3].style.visibility = "visible";

    fileArray.push({ data: image.data, address: image.address });
    progressBars.push(progressBar);
  }

  try {
    const flashOptions: FlashOptions = {
      fileArray: fileArray,
      eraseAll: eraseAllCheckbox.checked,
      compress: true,
      flashMode: flashMode.value as FlashModeValues,
      flashFreq: flashFreq.value as FlashFreqValues,
      flashSize: flashSize.value as FlashSizeValues,
      reportProgress: (fileIndex, written, total) => {
        progressBars[fileIndex].value = (written / total) * 100;
      },
    };
    await esploader.writeFlash(flashOptions);
    await esploader.after();
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error(e);
    term.writeln(`Error: ${e.message}`);
  } finally {
    // Hide progress bars and show remove buttons again
    for (const image of images) {
      image.row.cells[3].style.visibility = "collapse";
      const actionButton = image.row.cells[2].querySelector("input");
      if (actionButton) actionButton.style.visibility = "";
    }
  }
};

// Create the initial empty BIN row and load the default firmware selection.
addBlankFileRow();
initFirmwarePicker();
