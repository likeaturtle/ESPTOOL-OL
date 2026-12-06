# 新增固件项目操作指南

本文说明如何把一个新的 ESP 固件项目加入 WebUI 的「项目」下拉菜单，并让它支持
「latest/自定义版本 + 更新固件/全新烧录 + 确认下载」的完整流程。

相关文档：[在线固件选择说明](./ONLINE-FIRMWARE.md) · [示例工程 README](./README.md)

> 只有 **ESP 镜像**（`merged.bin` / `update.bin`）能通过 esptool-js 烧录。
> `.uf2`（RP2040）、Rockchip `update.img` 等其它格式不能加入该下拉菜单。

---

## 先看结论：本仓库内只需两处改动

新增一个项目时，**本仓库（前端代码）只需要改两个地方**，其余都是固件发布侧的工作：

| # | 改哪里 | 是否必做 | 说明 |
| --- | --- | --- | --- |
| 1 | [`src/firmware.ts`](./src/firmware.ts) 的 `FIRMWARE_PROJECTS` | **必做** | 追加项目配置，下拉菜单会自动出现 |
| 2 | [`.proxyrc.json`](./.proxyrc.json) | 仅本地开发需要 | 新项目的路径前缀与 `/metamate` 不同时补一条代理；生产同源部署不需要 |

改完后重新构建并部署前端即可生效：

```bash
cd examples/typescript
npm run build      # 产物在 dist/，上传到与固件同源的位置
```

> 下面第 1–3 节是**固件发布侧**（Firmware 仓库/对象存储）的准备，不需要修改本仓库的代码；
> 第 4–5 节才是**本仓库内**需要补全的改动。

---

## 1. 固件发布侧：文件目录规范

每个项目在固件域名（`https://dl.acenova.tech`）下有自己的目录，前端通过项目的
`basePath` 拼接出下载地址：

```
https://dl.acenova.tech/<basePath>/<版本>/merged.bin   # 全新烧录，写入 0x0
https://dl.acenova.tech/<basePath>/<版本>/update.bin   # 更新固件，写入应用分区
https://dl.acenova.tech/<basePath>/latest/...          # 最新版本（供 latest 使用）
```

以 MetaMate 为例（`basePath = metamate/firmware`）：

```
metamate/firmware/0.1.8/merged.bin
metamate/firmware/0.1.8/update.bin
metamate/firmware/0.1.8/version.json   # 可选（推荐）
metamate/firmware/latest/merged.bin
metamate/firmware/latest/update.bin
metamate/firmware/version.json         # latest 清单（推荐）
```

注意事项：

- 文件名固定为 `merged.bin` 和 `update.bin`（代码里由 `FIRMWARE_FILE_NAMES` 定义）。如果项目产物文件名不同，
  请在上传前重命名，或扩展 `FirmwareProject` 配置。
- `latest` 目录中的文件是当前最新版本的副本；每次发版都要更新它。
- `basePath` **不包含版本号**。MetaMate 是 `metamate/firmware`，Hevis 是 `hevis`（其目录为 `/hevis/<版本>/`）。

---

## 2. 固件发布侧：确认芯片型号与写入地址

### 2.1 芯片型号

`merged.bin` 开头的 ESP 镜像头里带有芯片 ID（第 12–13 字节，小端），对应关系：

| ID | 芯片 | ID | 芯片 |
| --- | --- | --- | --- |
| 0 | ESP32 | 13 | ESP32-C6 |
| 2 | ESP32-S2 | 16 | ESP32-H2 |
| 5 | ESP32-C3 | 18 | ESP32-P4 |
| 9 | ESP32-S3 | 20 | ESP32-C61 |
| 12 | ESP32-C2 | 23 | ESP32-C5 |

> 上表为常见型号；完整映射（含 H21/H4/E22/S31 等）见 `firmware.ts` 中的 `CHIP_ID_NAMES`。

项目配置里的 `chip` 要填**芯片家族名**（如 `ESP32-S3`）。代码会忽略
`(QFN56)`、`(revision v0.2)` 等封装/版本后缀。

### 2.2 应用分区地址（更新固件写入位置）

- `merged.bin` 是完整镜像，从 **`0x0`** 开始写（对应 `fullOffset: 0x0`）；
- `update.bin` 是应用分区镜像，需要写入 app 分区地址（对应 `updateOffset`），常见为 `0x10000`，
  但应以分区表为准。

用下面的脚本读取镜像头、解析 `0x8000` 处的分区表，并确认 `update.bin` 对应的分区地址：

```python
# python3 check_firmware.py
import struct

merged = open("merged.bin", "rb").read()
update = open("update.bin", "rb").read()

# ESP 镜像头：0xE9 魔数 + 芯片 ID（offset 12）
assert merged[0] == 0xE9, "merged.bin 不是 ESP 镜像"
chip_id = merged[12] | (merged[13] << 8)
print("image chip id:", chip_id)  # 9 = ESP32-S3, 5 = ESP32-C3, ...

# 分区表通常在 0x8000，每个条目 32 字节，magic = 0xAA50
partition_table = merged[0x8000 : 0x8000 + 0xC00]
for i in range(0, 0xC00, 32):
    entry = partition_table[i : i + 32]
    if entry[:2] != b"\xAA\x50":
        continue
    part_type = entry[2]
    offset, size = struct.unpack_from("<II", entry, 4)
    label = entry[12:28].split(b"\x00")[0].decode(errors="replace")
    kind = "app" if part_type == 0x00 else ("data" if part_type == 0x01 else "other")
    print(f"{kind:5s} {label:10s} offset={offset:#x} size={size:#x}")
    # 验证 update.bin 就是这个分区的镜像
    if part_type == 0x00 and merged[offset : offset + len(update)] == update:
        print(f"  -> update.bin 匹配该应用分区，updateOffset 应为 {offset:#x}")
```

> 分区表位置在个别自定义分区表布局中可能不同，请以实际构建产物为准。
> 只要 `merged.bin[updateOffset:]` 与 `update.bin` 完全一致，说明地址配置正确。

---

## 3. 固件发布侧：生成 version.json（推荐）

`version.json` 用于：

1. `latest` 解析：知道 latest 实际对应哪个版本号；
2. 下载校验：提供期望文件大小与 SHA-256，前端下载后会逐项校验。

`latest` 清单放在 `basePath/version.json`；每个版本也可以放一份 `basePath/<版本>/version.json`
（自定义版本时自动尝试读取，缺失则跳过校验）。

最小可用格式（`url`/`versioned_url` 等字段前端不使用，可省略）：

```json
{
  "version": "0.1.9",
  "update": {
    "size": 1329000,
    "sha256": "76dd7855fd63d89a855725f3e9ca96f664782ccb4cf760e742a4985394b788ee"
  },
  "merged": {
    "size": 1395000,
    "sha256": "bfe443ba1173a8a06ba869d05ab80fbd1d890ada6432036b604b70a18165ad77"
  }
}
```

生成脚本示例：

```python
# python3 make_version_json.py 0.1.9
import hashlib, json, sys
version = sys.argv[1]

def digest(path):
    data = open(path, "rb").read()
    return {"size": len(data), "sha256": hashlib.sha256(data).hexdigest()}

manifest = {
    "version": version,
    "update": digest("update.bin"),
    "merged": digest("merged.bin"),
}
open("version.json", "w", encoding="utf-8").write(json.dumps(manifest, indent=2))
print(json.dumps(manifest, indent=2))
```

发布顺序建议：先上传 `merged.bin` / `update.bin` / `version.json` 到版本目录，最后再覆盖
`latest/*` 与 `basePath/version.json`，避免用户拿到新旧混合的文件（SHA-256 校验也会拦下不一致的组合）。

---

## 4. 本仓库改动（必做）：修改前端项目配置

编辑 [`examples/typescript/src/firmware.ts`](./src/firmware.ts) 中的 `FIRMWARE_PROJECTS`，追加一项：

```ts
{
  id: "hevis",                     // 下拉 value，必须唯一
  name: "Hevis",                   // 下拉显示名
  chip: "ESP32-C3",                // 芯片家族名，见第 2 节
  basePath: "hevis",               // 版本目录的父路径，不含版本号
  manifestPath: "hevis/version.json", // 可选：latest 清单路径
  versions: ["0.1.0"],             // 已知版本（仅作下拉建议，仍可手输任意版本）
  fullOffset: 0x0,                 // merged.bin 的写入地址
  updateOffset: 0x10000,           // update.bin 的写入地址（以分区表为准）
},
```

字段说明：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 唯一标识，作为 `<option>` 的 value |
| `name` | 是 | 界面显示的项目名 |
| `chip` | 是 | 芯片家族名（`ESP32-S3`、`ESP32-C3`…），用于下载后与连接芯片的兼容性校验 |
| `basePath` | 是 | 版本目录的父路径，相对固件域名根目录 |
| `manifestPath` | 否 | `latest` 清单地址；不配置时 `latest` 直接下载 `/latest/xxx.bin`，但没有版本号解析和 SHA-256 校验 |
| `versions` | 是 | 版本下拉的候选列表；可留空数组，用户仍可手输版本 |
| `fullOffset` | 是 | 全新烧录写入地址，merged 镜像固定为 `0x0` |
| `updateOffset` | 是 | 更新固件写入的应用分区地址（通常 `0x10000`） |

保存后前端下拉会自动出现该项目（无需改 `index.html`/`i18n.ts`）。

---

## 5. 本仓库改动（仅本地开发）：补充开发代理

### 5.1 为什么本地开发需要代理

本地 `npm run dev` 时页面运行在 `http://localhost:1234`，而固件在 `https://dl.acenova.tech`，
两者不同源。前端在 localhost 下会把固件请求发到同源的 `/metamate/...`，由 Parcel 开发服务器按
[`.proxyrc.json`](./.proxyrc.json) 转发到 `dl.acenova.tech`，从而避免本地调试时的跨域问题。

`.proxyrc.json` **只被 Parcel 开发服务器读取**，不会打进 `dist/`；上传到云服务器后它不起任何作用。
生产环境是否还需要代理，取决于前端部署在哪里（见 5.2）。

### 5.2 生产（云服务器）需不需要代理？

| 前端部署位置 | 固件请求是否同源 | 是否需要代理 / CORS |
| --- | --- | --- |
| `https://dl.acenova.tech/<任意路径>/`（推荐） | 是 | **不需要** |
| `https://esptool.acenova.tech/`（已内置长期跨域） | 否（前端已固定请求 `https://dl.acenova.tech`） | **需要**：给 COS 配置 CORS 即可，无需再带 `?fwOrigin=` |
| 其它 `*.acenova.tech` 子域 | 不同 host，但页面会被当作“固件域”向自身 origin 请求 `/metamate/...` | 该子域能提供固件路径（同桶/CDN 回源或反代）即可，**无需 CORS**；否则需回源/反代，或加入 `CROSS_ORIGIN_FIRMWARE_HOSTS` 并配 CORS |
| 其它域名（GitHub Pages、独立云服务器等） | 否 | **需要**：给 COS 配 CORS，或服务器反代 + `?fwOrigin=` |

- 部署在 `dl.acenova.tech` 同源路径下时，前端检测到 acenova 域名会直接用当前 origin 请求
  `/metamate/...`，静态页面与固件同源，**云服务器上也不需要任何代理或 CORS 配置**。
- 只有在“前端换到另一个域名”时才有跨域问题，处理方式与本地开发不同（不是改 `.proxyrc.json`）：

  **方案 A（最简）**：在 COS 控制台给存储桶配置 CORS，允许前端域名跨域 GET 固件（配置示例见
  [ONLINE-FIRMWARE.md](./ONLINE-FIRMWARE.md)）。

  **方案 B（同源反代）**：在服务器（nginx/Cloudflare）把 `/metamate`、`/hevis` 等路径反代到
  `https://dl.acenova.tech`，并以 `?fwOrigin=https://<你的域名>` 打开页面，让前端把固件源切换为同源。
  如果不加 `?fwOrigin=`，前端在非 acenova 域名下默认仍会请求 `https://dl.acenova.tech` 绝对地址，
  服务器上的路径反代不会生效。示例：

  ```nginx
  location /metamate/ {
      proxy_pass https://dl.acenova.tech/metamate/;
      proxy_set_header Host dl.acenova.tech;
  }
  location /hevis/ {
      proxy_pass https://dl.acenova.tech/hevis/;
      proxy_set_header Host dl.acenova.tech;
  }
  ```

  若不想每次手动带参数，也可以把该域名加入 `firmware.ts` 的 `firmwareOrigin()` 判定逻辑。

### 5.3 本地新增项目时的代理配置

`.proxyrc.json` 目前只为 `/metamate` 配置了代理，**新项目路径前缀不同时**（例如 `/hevis`）需要补一条，
否则本地开发会 404（生产同源部署不受影响）：

```json
{
  "/metamate": {
    "target": "https://dl.acenova.tech",
    "changeOrigin": true,
    "secure": true
  },
  "/hevis": {
    "target": "https://dl.acenova.tech",
    "changeOrigin": true,
    "secure": true
  }
}
```

---

## 6. 验证与部署

1. 构建并启动本地开发：

   ```bash
   cd examples/typescript
   npm run dev   # 打开 http://localhost:1234
   ```

2. 连接设备后，「项目」下拉应出现新项目；选择 `latest` 与自定义版本都能正常显示。
3. 点击「确认」，状态栏应依次显示下载进度、`SHA-256 校验通过`，并在文件表格中填入：
   - 全新烧录：`merged.bin` @ `0x0`；
   - 更新固件：`update.bin` @ 配置的 `updateOffset`。
4. 连接芯片与项目 `chip` 不一致时应提示并阻止烧录；一致时可以正常烧录。
5. 实际烧录一台设备验证启动正常。
6. 发版后检查 `latest`：选择 `latest` 时状态栏显示的版本号应等于新版本。
7. 生产构建与部署：

   ```bash
   cd examples/typescript
   npm run build
   # 将 dist/ 上传到 COS（与固件同源）
   ```

---

## 7. 常见问题

| 现象 | 可能原因 / 处理 |
| --- | --- |
| 提示 `HTTP 404` | 版本目录、文件名或 `basePath` 配置错误；该版本未上传；`latest` 未更新 |
| `SHA-256 校验失败` | `version.json` 里的 `sha256` 与实际文件不一致（重新生成）；CDN 缓存了旧文件（刷新/重新上传） |
| `无法下载固件` | 未同源部署且 COS 未配置 CORS；或路径拼错 |
| `该固件适用于 ESP32-XXX` | 项目 `chip` 配错，或版本目录里放错了固件 |
| `已阻止烧录` | 当前连接芯片家族与项目 `chip` 不一致 |
| 本地 dev 404 | `.proxyrc.json` 未为新项目的路径前缀配置代理 |
| 下拉没有新项目 | `FIRMWARE_PROJECTS` 未保存/未重新构建，或 `id` 重复 |

---

## 8. 现成示例：Hevis（ESP32-C3）

Hevis 的固件目录是 `/hevis/<版本>/`（没有 `firmware` 子目录），当前提供 `0.1.0`：

```
https://dl.acenova.tech/hevis/0.1.0/merged.bin
https://dl.acenova.tech/hevis/0.1.0/update.bin
https://dl.acenova.tech/hevis/latest/merged.bin
```

对应配置（按需添加，默认未加入下拉）：

```ts
{
  id: "hevis",
  name: "Hevis",
  chip: "ESP32-C3",
  basePath: "hevis",
  versions: ["0.1.0"],
  fullOffset: 0x0,
  updateOffset: 0x10000,
},
```

并在 `.proxyrc.json` 增加 `/hevis` 代理。该类目录没有 `version.json`，`latest` 会直接下载
`/hevis/latest/*.bin`，前端仍会校验镜像头芯片 ID，但没有 SHA-256 校验；建议后续补充
`hevis/version.json` 与版本目录清单。

---

## 9. 限制与后续扩展

- 当前只支持固定的 `merged.bin` / `update.bin` 文件名与「一个应用分区」的更新方式；
  若项目有 bootloader/分区表分文件烧录、UF2、OTA tar 等其它形态，需要扩展 `FirmwareProject`
  配置与 `firmware.ts` 的下载逻辑。
- 每次新增项目只需：上传固件 → 配置 `FIRMWARE_PROJECTS` →（本地开发时）补 `.proxyrc.json` → 验证，
  不需要修改界面代码。
