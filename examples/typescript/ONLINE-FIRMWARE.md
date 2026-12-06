# 在线固件选择（WebUI）

WebUI 的「烧录」面板新增了一个**在线固件选择器**。该区域**只有连接设备成功后才会显示**：选择项目、版本和
烧录方式后，点击「确认」才会从 `dl.acenova.tech` 下载固件、校验完整性，并把固件和写入地址填入下方烧录表格。

## 功能

| 控件 | 说明 |
| --- | --- |
| 项目 | 目前包含 **MetaMate**（ESP32-S3）。项目列表由 `src/firmware.ts` 的 `FIRMWARE_PROJECTS` 维护。 |
| 烧录方式 | **更新固件（update.bin）** 或 **全新烧录（merged.bin）**。 |
| 版本 | 下拉直接列出 `latest（最新）` 和项目已知版本（当前为 `0.1.8`…`0.1.0`），最后一项为 `自定义版本…`；选自定义才显示版本号输入框。 |
| 确认 | 位于版本下拉框下方。点击后才下载并校验固件、写入烧录表格；手动选择文件或下载中时按钮不可用。 |

版本列表来自项目配置中的 `versions`；如需新增版本，把它加到该数组即可，下拉和自定义输入的联想都会更新。

切换项目/版本/烧录方式**不会**下载固件，只会清空已应用的固件并等待再次确认。点击「确认」后按以下规则下载并设置写入位置：

| 烧录方式 | 文件 | 写入地址 | 说明 |
| --- | --- | --- | --- |
| 更新固件 | `update.bin` | `0x10000` | 仅写应用分区，不动 bootloader / 分区表。 |
| 全新烧录 | `merged.bin` | `0x0` | 完整镜像（bootloader + 分区表 + 应用），工厂/恢复烧录使用。 |

地址由项目的 `fullOffset` / `updateOffset` 配置，行内地址为只读，避免把完整镜像写到应用分区（或反之）。

固件 URL 规则（以 MetaMate 为例）：

```
https://dl.acenova.tech/metamate/firmware/latest/update.bin
https://dl.acenova.tech/metamate/firmware/0.1.8/merged.bin
```

## 自动校验

1. **latest 版本解析**：读取 `metamate/firmware/version.json`，得到实际版本号、文件大小和 SHA-256，
   状态栏会显示解析后的版本（例如 `MetaMate 0.1.8`）。
2. **自定义版本**：会尝试读取 `<版本>/version.json`（若存在）以获得期望大小/SHA-256；旧版本没有该文件时
   直接下载版本化 URL。
3. **下载后校验**：大小、SHA-256（`Web Crypto`）、ESP 镜像头（magic `0xE9` + 芯片 ID）逐项校验；
   镜像芯片 ID 与项目声明的 `chip` 不一致时拒绝使用。
4. **连接后芯片校验**：连接设备后按**芯片家族**比较（忽略 `(QFN56) (revision v0.2)` 等封装/版本后缀，
   例如 `ESP32-S3 (QFN56) (revision v0.2)` 视为 `ESP32-S3`）；家族不一致时状态栏显示黄色警告，
   并且「烧录」按钮会被阻止，避免烧错芯片。

下载状态会显示进度、校验结果和错误原因；失败时可以直接点「重试」。同一页面内下载过的固件会缓存，
切换选项时无需重复下载。

## 部署要求（同源）

由于固件服务 `dl.acenova.tech` 默认没有开启 CORS，**工具需要与固件部署在同一域名下**，这也是本功能的
设计前提：

1. 在仓库根目录构建：

   ```bash
   npm install
   npm run build
   cd examples/typescript
   npm install
   npm run build
   ```

2. 把 `examples/typescript/dist/` 上传到腾讯云 COS 的 `dl.acenova.tech` 存储桶，例如
   `flasher/` 目录，访问地址为 `https://dl.acenova.tech/flasher/`。

   页面里的固件地址使用**根路径**（`/metamate/...`），因此在任意子路径下部署都能正常工作。

3. 如果改到其它域名部署（例如 GitHub Pages），浏览器会因跨域拦截固件下载，状态栏会提示
   “无法下载固件…”。此时需要二选一：

   - 在 COS 控制台为存储桶添加 CORS 规则（推荐这样配置）：
     - 来源 Origin：`https://<工具域名>`
     - 操作 Methods：`GET, HEAD`
     - Allow-Headers：`*`
     - Expose-Headers：`Content-Length`
   - 或者用反向代理把 `/metamate` 转发到 `https://dl.acenova.tech/metamate`，并以
     `?fwOrigin=https://<工具域名>` 打开页面（非 acenova 域名下默认会请求 `dl.acenova.tech`
     绝对地址，不加参数时路径反代不会生效）。

   `.proxyrc.json` 仅用于本地开发（由 Parcel 开发服务器读取），不会打进 `dist/`，生产环境不需要也无法使用它。

### 同源判定与子域名部署

同源要求「协议 + 主机 + 端口」完全一致，因此 `https://esptool.acenova.tech` 与
`https://dl.acenova.tech` **不是同源**（不同子域 = 不同 host）。

当前实现会把 `*.acenova.tech` 域名视作固件域名，直接向**当前页面的 origin** 请求
`/metamate/firmware/...`。所以：

- 如果 `esptool.acenova.tech` 本身也能提供这些固件路径（例如同一个 COS 桶 / 同一 CDN 回源，
  或在 esptool 服务器上把 `/metamate`、`/hevis` 反代到 `dl.acenova.tech`），则可以正常使用，
  浏览器视角是同源请求，**不需要 CORS**；
- 如果该子域没有这些固件路径，则会 404 或下载到非固件内容（提示“不是有效的 ESP 固件镜像”）。
  此时可以选择：
  1. 把前端部署到 `https://dl.acenova.tech/<子路径>/`（推荐，天然同源）；
  2. 让 `esptool.acenova.tech` 回源/反代到同一个 COS 桶；
  3. 或者用 `?fwOrigin=https://dl.acenova.tech` 打开页面，并在 COS 配置 CORS（页面跨域直连固件域名）。

### 跨域直连（页面在 `esptool.acenova.tech`、固件在 `dl.acenova.tech`）

如果不方便把工具部署到 `dl.acenova.tech`，可以让页面跨域直连固件域名。需要**两步**：

#### 第 1 步：给 COS 存储桶配置 CORS

腾讯云 COS 控制台 → 选择 `dl.acenova.tech` 对应的存储桶 → **安全管理 → 跨域访问 CORS 设置 → 添加规则**：

| 配置项 | 值 |
| --- | --- |
| 来源 Origin | `https://esptool.acenova.tech`（测试时可先填 `*`，上线建议收敛到具体域名） |
| 操作 Methods | `GET, HEAD` |
| Allow-Headers | `*` |
| Expose-Headers | `Content-Length, ETag, Last-Modified` |
| 最大缓存时间 | `600`（按需） |

保存后如果 `dl.acenova.tech` 前面还有 CDN，确认 CDN 会透传请求的 `Origin` 头、且不会缓存掉 CORS 响应头
（必要时刷新 CDN 缓存）。

#### 第 2 步：让前端使用固件域名的绝对地址

默认情况下，`*.acenova.tech` 页面会向自己的 origin 请求固件；跨域直连时需要把固件源指到
`dl.acenova.tech`。有两种方式：

- **方式 A（不改代码）**：打开工具时带上 `fwOrigin` 参数：

  ```
  https://esptool.acenova.tech/?fwOrigin=https://dl.acenova.tech
  ```

  如果工具部署在子路径（如 `/flasher/`）：

  ```
  https://esptool.acenova.tech/flasher/?fwOrigin=https://dl.acenova.tech
  ```

  `firmwareOrigin()` 会优先读取该参数，之后所有固件请求都指向 `https://dl.acenova.tech`。
  注意：该参数需要随访问链接一起带上，刷新/收藏时请保留。

- **方式 B（改代码，长期固定）**：在 [`src/firmware.ts`](./src/firmware.ts) 的 `firmwareOrigin()` 中，
  把 `esptool.acenova.tech` 直接映射到固件域名（放在 `host.endsWith(".acenova.tech")` 分支之前）：

  ```ts
  if (host === "esptool.acenova.tech") {
    return "https://dl.acenova.tech";
  }
  ```

  这样就不用每次带参数，但页面与固件属于跨域，仍然依赖第 1 步的 CORS 配置。

#### 验证 CORS 是否生效

```bash
curl -sI -H "Origin: https://esptool.acenova.tech" \
  https://dl.acenova.tech/metamate/firmware/version.json | grep -i "access-control"
```

期望看到：

```
Access-Control-Allow-Origin: https://esptool.acenova.tech
```

然后在浏览器 DevTools → Network 中检查 `version.json`、`update.bin` 的响应头，并点击页面上的「确认」，
状态栏显示“已获取 … SHA-256 校验通过”即表示跨域直连成功。

> 未配置 CORS 时，页面会提示“无法下载固件…”。条件允许时仍推荐同源部署（`dl.acenova.tech` 子路径），
> 无需 CORS、CDN 和参数配置，维护成本最低。

## 本地开发

```bash
cd examples/typescript
npm run dev   # http://localhost:1234
```

`examples/typescript/.proxyrc.json` 会把 `/metamate` 代理到 `https://dl.acenova.tech`，所以本地开发同样是
“同源”请求，不需要 CORS。若要用别的固件源（例如测试环境）：

```
http://localhost:1234/?fwOrigin=https://staging.example.com
```

`?fwOrigin=` 会覆盖固件来源；该来源同样需要允许跨域或与页面同源。

## 新增项目

新增项目的完整步骤（固件目录规范、芯片/分区地址确认脚本、version.json 生成、前端配置、
本地代理与验证清单）见独立文档：

**➡️ [新增固件项目操作指南](./ADDING-PROJECTS.md)**

要点：本仓库内只需在 `examples/typescript/src/firmware.ts` 的 `FIRMWARE_PROJECTS` 中追加一项（本地开发时再为
新路径前缀补 `.proxyrc.json` 代理），前端下拉菜单会自动出现；`basePath` 是相对固件域名根目录的路径
（MetaMate 为 `metamate/firmware`，Hevis 为 `hevis`）。
只有 ESP 镜像才能用 esptool-js 烧录，Movio（`.uf2`）和 NOXKVM（Rockchip `update.img`）等非 ESP 固件不在该选择器中。

## 实现与测试

- `src/firmware.ts`：项目配置、URL 解析、`version.json` 解析、下载、SHA-256 / 镜像头校验。
- `src/index.ts`：选择器状态机、自动下载（含防抖与请求取消）、烧录表行生成、芯片一致性拦截。
- `src/i18n.ts`：中英文文案。
- `test/firmware-picker.test.js`：17 个用例，用本地 HTTP 服务模拟固件源，覆盖 latest 解析、自定义版本回退、
  大小/校验和/芯片/HTTP 错误、取消下载等。

```bash
# 仓库根目录
npm test
```

> 该测试文件直接导入 TypeScript 源码（利用 Node 内置类型擦除），需要 Node 22.18+；CI 使用 Node 24。


## 流量与缓存

版本列表来自前端配置（`FIRMWARE_PROJECTS[].versions`），**不会**为了"查看有哪些版本"去请求服务器；服务器请求只有以下两种：

| 场景 | 请求 | 流量（实测） |
| --- | --- | --- |
| 打开页面但未连接 | 无 | 0 |
| 连接设备（选择区出现，尚未确认） | 无 | 0 |
| 点击「确认」下载（首次该文件） | `version.json` + 对应固件 | 约 1.5 KB + 1.27–1.33 MiB |
| 刷新页面后重新连接并点击「确认」（浏览器缓存命中） | 只有 `version.json` | 约 1.5 KB |
| 同一次页面内切回已下载过的选项并确认 | 只有 `version.json`（内存缓存） | 约 1.5 KB |
| 控制台模式（只连接串口看日志） | 无 | 0 |

打开页面、连接设备、切换选项都**不会**下载固件：只有点击「确认」才开始下载，因此只浏览页面或只用控制台的访问不消耗固件流量。

`version.json` 每次下载时都会重新请求（很小），用于把 `latest` 解析成具体版本并拿到 SHA-256；固件本体使用浏览器 HTTP 缓存。
如果缓存里的 `latest` 已过期，SHA-256/大小校验会发现并自动绕过缓存重新下载一次。

为了获得稳定、长期有效的浏览器缓存，建议给 COS 上的文件设置 `Cache-Control` 元数据：

| 路径 | 建议 `Cache-Control` |
| --- | --- |
| `metamate/firmware/<版本>/*` | `public, max-age=31536000, immutable` |
| `metamate/firmware/latest/*` | `no-cache`（配合 ETag 只回 304）或 `max-age=3600` |
| `metamate/firmware/version.json` | `no-cache` |
| WebUI 自身的 `*.js` / `*.css` | 文件名带哈希，可设 `public, max-age=31536000, immutable` |

注意：如果给 `latest/*` 设置很长的 `max-age`，浏览器可能拿到旧文件；工具会因 SHA-256 不匹配自动重取一次，但会多一次下载，因此不建议。

连接后首次点击「确认」会下载默认固件（约 1.27 MiB，刷机本身必需）；之后同一浏览器再次访问时固件通常直接命中浏览器缓存。

## 注意事项

- **全新烧录**从 `0x0` 写入，会覆盖 bootloader 和分区表；请确认所选项目与设备芯片一致。
- **更新固件**只写 `0x10000` 应用分区；设备需要已有可用的 bootloader/分区表。
- 界面中的 Flash 模式/频率/大小下拉与在线固件相互独立；`merged.bin` 自带 bootloader 参数，保持默认
  「保持不变 / 自动检测」即可。
- 是否需要勾选「擦除全部」由使用者决定：全新烧录时可获得更干净的状态（也会清除 NVS 中的设置）。
