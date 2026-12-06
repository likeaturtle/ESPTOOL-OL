export type Lang = "en" | "zh";

const STORAGE_KEY = "esptool-lang";

const translations: Record<Lang, Record<string, string>> = {
  en: {
    // Page
    "page.title": "Firmware Serial Flasher",
    "page.safariErr": "This tool is not supported on Safari browser!",
    "page.debugLog": "Show Debug Log",

    // Terminal
    "terminal.title": "Device Output Console",

    // Badge
    "badge.html": `Supported by <a href="https://github.com/espressif/esptool-js" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">esptool-js</a>`,

    // Footer
    "footer.copyright": "\u00A9 2026 ACENOVA TECH Copyright",

    // Program section
    "program.title": "Program",
    "program.baudrate": "Baudrate:",
    "program.connected": "Connected to device: ",
    "program.connect": "Connect",
    "program.copyTrace": "Copy Trace",
    "program.disconnect": "Disconnect",
    "program.eraseFlash": "Erase Flash",
    "program.useWebUsb": "WebUSB (CH340)",

    // Online firmware picker
    "fw.project": "Project",
    "fw.manual": "Manual file selection",
    "fw.flashMethod": "Flash method",
    "fw.modeUpdate": "Update firmware (update.bin)",
    "fw.modeFull": "Full flash (merged.bin)",
    "fw.version": "Version",
    "fw.versionLatest": "latest (newest)",
    "fw.versionCustom": "Custom version…",
    "fw.customVersion": "Version number",
    "fw.customVersionPlaceholder": "e.g. 0.1.8",
    "fw.confirm": "Confirm",
    "fw.addressAuto": "The flash address is set automatically by the selected flash method.",
    "fw.status.idle":
      "Click Connect or change a selection to download the firmware and set the flash address automatically.",
    "fw.status.manual": "Manual mode: choose files and addresses in the table below.",
    "fw.status.offOrigin":
      "Online firmware needs this tool to run on the same origin as dl.acenova.tech. Manual mode is active; choose a project to try loading firmware anyway.",
    "fw.status.resolving": "Resolving {project} {version}…",
    "fw.status.loading": "Downloading {project} {version} / {file}… {progress}",
    "fw.status.progress": "{percent}% ({loaded} / {total})",
    "fw.status.progressUnknown": "{loaded} downloaded",
    "fw.status.ready": "Fetched {project} {version} / {file} ({size}), flash address {address}.",
    "fw.status.verified": " SHA-256 verified.",
    "fw.status.chipMismatch": " Connected chip is {actual}, but {project} requires {expected}; flashing is blocked.",
    "fw.error.version": "Invalid version. Use letters, digits, dots, underscores or dashes (for example 0.1.8).",
    "fw.error.network":
      "Could not download the firmware: {error}. Make sure this tool is served from dl.acenova.tech (same origin), or configure CORS on the storage bucket.",
    "fw.error.http": "Firmware download failed: HTTP {status}. The version may not exist.",
    "fw.error.size": "Firmware size check failed: expected {expected} bytes, got {actual} bytes.",
    "fw.error.checksum": "Firmware SHA-256 check failed. The file may be corrupted, please retry.",
    "fw.error.image": "The downloaded file is not a valid ESP firmware image.",
    "fw.error.imageChip": "This image is built for {actual}, but project {project} requires {expected}.",
    "fw.error.chipBlocked":
      "Connected chip is {actual}, but project {project} requires {expected}. Flashing has been blocked.",
    "fw.error.waitDownload": "The firmware is still downloading, please wait.",

    // File table
    "table.flashAddr": "Address",
    "table.file": "File",
    "table.action": "Action",
    "table.progress": "Progress",
    "table.addFile": "Add File",
    "table.addHexFile": "Add HEX File",
    "table.remove": "Remove",
    "table.hexInfo": "{name} ({bytes} bytes)",

    // Flash options
    "flash.mode": "Flash Mode:",
    "flash.freq": "Flash Frequency:",
    "flash.size": "Flash Size:",
    "flash.program": "Program",
    "flash.keep": "keep",
    "flash.detect": "detect",
    "flash.eraseAll": "Erase all",

    // Console section
    "console.title": "Console",
    "console.connected": "Connected to device: ",
    "console.baudrate": "Baudrate:",
    "console.reconnectDelay": "Reconnect Delay (ms):",
    "console.maxRetries": "Max Retries:",
    "console.start": "Start",
    "console.stop": "Stop",
    "console.reset": "Reset",

    // Dynamic messages
    "msg.deviceLost": "\n[DEVICE LOST] Device disconnected. Trying to reconnect...",
    "msg.reconnectAttempt": "\n[RECONNECT] Attempt {count}/{max}...",
    "msg.reconnectFound": "[RECONNECT] Found previously authorized device, connecting...",
    "msg.reconnectSuccess": "[RECONNECT] Successfully reconnected!",
    "msg.reconnectNotFound": "[RECONNECT] Device not found, retrying in {ms}ms...",
    "msg.reconnectFailed": "\n[RECONNECT] Failed to reconnect after {max} attempts. Please manually reconnect.",
    "msg.consoleError": "\n[CONSOLE ERROR] {error}",
    "msg.consoleLost": "\n[CONSOLE] Connection lost, waiting for reconnection...",

    // Validation
    "validate.offsetInvalid": "Offset field in row {row} is not a valid address!",
    "validate.offsetDuplicate": "Offset field in row {row} is already in use!",
    "validate.noFile": "No file selected for row {row}!",
    "validate.noFileSelected": "No file selected!",
    "validate.binOnly": "Add File only accepts .bin files. Use Add HEX File for a .hex file.",
    "validate.hexOnly": "Add HEX File only accepts .hex files.",
    "validate.hexReadFailed": "Could not read HEX file.",
    "validate.hexNoData": "Intel HEX file contains no data.",

    // Language switcher
    "lang.switch": "中文",
  },
  zh: {
    // Page
    "page.title": "固件串口烧录工具",
    "page.safariErr": "此工具不支持 Safari 浏览器！",
    "page.debugLog": "显示调试日志",

    // Terminal
    "terminal.title": "设备输出控制台",

    // Badge
    "badge.html": `源自 <a href="https://github.com/espressif/esptool-js" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">esptool-js</a>`,

    // Footer
    "footer.copyright": "\u00A9 2026 诚诺通科技 版权所有",

    // Program section
    "program.title": "烧录",
    "program.baudrate": "波特率：",
    "program.connected": "已连接设备：",
    "program.connect": "连接",
    "program.copyTrace": "复制日志",
    "program.disconnect": "断开连接",
    "program.eraseFlash": "擦除 Flash",
    "program.useWebUsb": "WebUSB (CH340)",

    // 在线固件选择
    "fw.project": "项目",
    "fw.manual": "手动选择文件",
    "fw.flashMethod": "烧录方式",
    "fw.modeUpdate": "更新固件（update.bin）",
    "fw.modeFull": "全新烧录（merged.bin）",
    "fw.version": "版本",
    "fw.versionLatest": "latest（最新）",
    "fw.versionCustom": "自定义版本…",
    "fw.customVersion": "版本号",
    "fw.customVersionPlaceholder": "例如 0.1.8",
    "fw.confirm": "确认",
    "fw.addressAuto": "写入地址由所选的烧录方式自动设置。",
    "fw.status.idle": "选择项目、版本和烧录方式后，点击「确认」下载并应用固件。",
    "fw.status.manual": "手动模式：请在下方表格中选择文件并填写地址。",
    "fw.status.offOrigin": "在线固件需要本工具与 dl.acenova.tech 同源部署。当前为手动模式；仍可选择项目尝试加载固件。",
    "fw.status.resolving": "正在解析 {project} {version}…",
    "fw.status.loading": "正在下载 {project} {version} / {file}… {progress}",
    "fw.status.progress": "{percent}%（{loaded} / {total}）",
    "fw.status.progressUnknown": "已下载 {loaded}",
    "fw.status.ready": "已获取 {project} {version} / {file}（{size}），写入地址 {address}。",
    "fw.status.verified": " SHA-256 校验通过。",
    "fw.status.chipMismatch": " 当前连接芯片为 {actual}，项目 {project} 需要 {expected}，已禁止烧录。",
    "fw.error.version": "版本号无效。请使用字母、数字、点、下划线或短横线（例如 0.1.8）。",
    "fw.error.network": "无法下载固件：{error}。请确认本工具部署在 dl.acenova.tech 同源路径下，或在存储桶配置 CORS。",
    "fw.error.http": "固件下载失败：HTTP {status}，该版本可能不存在。",
    "fw.error.size": "固件大小校验失败：期望 {expected} 字节，实际 {actual} 字节。",
    "fw.error.checksum": "固件 SHA-256 校验失败，文件可能已损坏，请重试。",
    "fw.error.image": "下载的文件不是有效的 ESP 固件镜像。",
    "fw.error.imageChip": "该固件适用于 {actual}，与项目 {project} 需要的 {expected} 不匹配。",
    "fw.error.chipBlocked": "当前连接芯片为 {actual}，项目 {project} 需要 {expected}，已阻止烧录。",
    "fw.error.waitDownload": "固件正在下载中，请稍候再烧录。",

    // File table
    "table.flashAddr": "地址",
    "table.file": "文件",
    "table.action": "操作",
    "table.progress": "进度",
    "table.addFile": "添加文件",
    "table.addHexFile": "添加 HEX 文件",
    "table.remove": "移除",
    "table.hexInfo": "{name}（{bytes} 字节）",

    // Flash options
    "flash.mode": "Flash 模式：",
    "flash.freq": "Flash 频率：",
    "flash.size": "Flash 大小：",
    "flash.program": "烧录",
    "flash.keep": "保持不变",
    "flash.detect": "自动检测",
    "flash.eraseAll": "擦除全部",

    // Console section
    "console.title": "控制台",
    "console.connected": "已连接设备：",
    "console.baudrate": "波特率：",
    "console.reconnectDelay": "重连延迟（毫秒）：",
    "console.maxRetries": "最大重试次数：",
    "console.start": "开始",
    "console.stop": "停止",
    "console.reset": "重置",

    // Dynamic messages
    "msg.deviceLost": "\n[设备断开] 设备已断开连接，正在尝试重连...",
    "msg.reconnectAttempt": "\n[重连] 第 {count}/{max} 次尝试...",
    "msg.reconnectFound": "[重连] 找到已授权设备，正在连接...",
    "msg.reconnectSuccess": "[重连] 重连成功！",
    "msg.reconnectNotFound": "[重连] 未找到设备，{ms} 毫秒后重试...",
    "msg.reconnectFailed": "\n[重连] 重试 {max} 次后仍无法连接，请手动重新连接。",
    "msg.consoleError": "\n[控制台错误] {error}",
    "msg.consoleLost": "\n[控制台] 连接断开，等待重连...",

    // Validation
    "validate.offsetInvalid": "第 {row} 行的地址字段不是有效地址！",
    "validate.offsetDuplicate": "第 {row} 行的地址已被使用！",
    "validate.noFile": "第 {row} 行未选择文件！",
    "validate.noFileSelected": "请先选择文件！",
    "validate.binOnly": "添加文件只支持 .bin 文件，.hex 文件请使用“添加 HEX 文件”。",
    "validate.hexOnly": "添加 HEX 文件只支持 .hex 文件。",
    "validate.hexReadFailed": "无法读取 HEX 文件。",
    "validate.hexNoData": "Intel HEX 文件中没有数据。",

    // Language switcher
    "lang.switch": "EN",
  },
};

let currentLang: Lang = (localStorage.getItem(STORAGE_KEY) as Lang) || "zh";
const langChangeCallbacks: (() => void)[] = [];

/**
 * Get current language.
 */
export function getLang(): Lang {
  return currentLang;
}

/**
 * Translate a key with optional interpolation.
 * Placeholders use {name} syntax, replaced by `params[name]`.
 */
export function t(key: string, params?: Record<string, string | number>): string {
  let text = translations[currentLang][key] ?? translations["en"][key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(`{${k}}`, String(v));
    }
  }
  return text;
}

/**
 * Register a callback to run after language changes. Callbacks are additive.
 */
export function onLanguageChange(cb: () => void): void {
  langChangeCallbacks.push(cb);
}

/**
 * Apply translations to all DOM elements with `data-i18n` attribute.
 * Also updates `data-i18n-placeholder` and `data-i18n-value` if present.
 */
export function applyI18n(): void {
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) {
      el.textContent = t(key);
    }
  });
  document.querySelectorAll<HTMLInputElement>("[data-i18n-value]").forEach((el) => {
    const key = el.getAttribute("data-i18n-value");
    if (key) {
      if (el instanceof HTMLButtonElement) {
        if (el.querySelector("svg")) {
          el.childNodes.forEach((node) => {
            if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
              node.textContent = t(key);
            }
          });
        } else {
          el.textContent = t(key);
        }
      } else {
        el.value = t(key);
      }
    }
  });
  document.querySelectorAll<HTMLInputElement>("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) {
      el.placeholder = t(key);
    }
  });
  // Update <option> elements that use data-i18n
  document.querySelectorAll<HTMLOptionElement>("option[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) {
      el.textContent = t(key);
    }
  });
  // Update the lang switch button text
  const btn = document.getElementById("langSwitch");
  if (btn) {
    btn.title = t("lang.switch");
  }
  // Update page title
  document.title = t("page.title");
  // Update badge (contains HTML link)
  const badge = document.getElementById("badge");
  if (badge) {
    badge.innerHTML = t("badge.html");
  }
  // Fire language change callbacks
  for (const cb of langChangeCallbacks) cb();
}

/**
 * Toggle between zh and en, persist, and re-apply.
 */
export function toggleLang(): void {
  currentLang = currentLang === "en" ? "zh" : "en";
  localStorage.setItem(STORAGE_KEY, currentLang);
  applyI18n();
}

/**
 * Highlight the active language option in the dropdown.
 */
function updateActiveOption(): void {
  const menu = document.getElementById("langMenu");
  if (!menu) return;
  menu.querySelectorAll<HTMLElement>(".lang-option").forEach((opt) => {
    opt.classList.toggle("active", opt.getAttribute("data-lang") === currentLang);
  });
}

/**
 * Initialize i18n: apply current language and wire up the dropdown.
 */
export function initI18n(): void {
  applyI18n();

  const btn = document.getElementById("langSwitch");
  const menu = document.getElementById("langMenu");
  const dropdown = document.getElementById("langDropdown");

  if (btn && menu && dropdown) {
    // Toggle dropdown on button click
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.classList.toggle("open");
      updateActiveOption();
    });

    // Switch language on option click
    menu.querySelectorAll<HTMLElement>(".lang-option").forEach((opt) => {
      opt.addEventListener("click", () => {
        const lang = opt.getAttribute("data-lang") as Lang;
        if (lang && lang !== currentLang) {
          currentLang = lang;
          localStorage.setItem(STORAGE_KEY, currentLang);
          applyI18n();
        }
        menu.classList.remove("open");
      });
    });

    // Close dropdown on outside click
    document.addEventListener("click", () => {
      menu.classList.remove("open");
    });
  }
}
