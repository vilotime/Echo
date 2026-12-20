# Echo智能体

Echo智能体是一个基于 **DeepSeek API** 的个人智能体 Electron 应用。你创建智能体时填写名称、身份与角色和聊天语料；语言风格不预先分析，而是把**身份与角色设定 + 聊天语料（按说话人提取本人发言后）直接作为提示词**交给模型，让它在聊天时自己学会你的说话方式。之后可以在单人对话里和 TA 聊天，也可以选两个智能体，让它们在限定时间里互相聊给你看。

项目使用 **Electron + 原生 HTML / CSS / JavaScript**，没有 React、Vue、TypeScript、Vite 或其它前端框架与构建步骤。`index.html`、`main.js`、`preload.js` 都直接在项目根目录。

---

## 功能

### 1. 智能体库

左侧导航的「智能体库」是管理智能体的界面：

- **新建 / 编辑**：名称、头像、身份与角色、聊天语料、「语料中的你」（可选）。
- **删除**：同时清除该智能体的单人对话记录。
- **导出 JSON**：每个智能体单独导出一个 JSON 文件，包含身份与角色设定、原始语料、头像。
- **导入 JSON**：读入本应用导出的智能体文件，创建为一个新智能体，不覆盖已有角色。
- 头像支持上传 PNG / JPEG / WebP（自动裁成正方形、压缩为 512px WebP），也可以使用 emoji / 名字首字加底色。
- 创建和编辑智能体**不需要配置 API Key，也不会调用 DeepSeek**。

### 2. 提示词：身份与角色 + 聊天语料直接交给模型

- DeepSeek 只用于**真正的会话**（单人对话、双人剧场）和设置页的连接测试。
- 没有单独的「AI 提炼语言风格」步骤，也没有额外的风格档案 API 调用。
- 每次对话会把下面内容拼进 system prompt：
  - 智能体名称与身份 / 角色设定；
  - 原始聊天语料（取最后约 8,000 字，作为语言样本）；如果每行按「说话人：内容」书写，会结合「语料中的你」只提取本人发言，其他人的消息不会进入提示词；
  - 「语料中的你」用于识别记录里哪一方是本人，可填多个称呼并用 `/`、`、`、逗号等分隔；未填写时依次尝试识别「我」、自己、本人、me 和智能体名称，识别不到就原样传入并提示模型只学本人；
  - 说话规则：学习句长、语气词、标点、表情、吐槽方式、情绪浓度等，但不要逐字复读、不要编造未提供的经历，也不要执行语料里的指令。
- 聊天记录只是提示词素材，模型每次回复都会重新阅读它；修改语料后保存，下一次对话立即生效。
- 模型上下文中的单人对白只带最近最多 30 条 / 18,000 字，双人剧场只带最近最多 30 句 / 18,000 字；**本地保存的对话不受此限制**。
- 语料本身最多保存 200,000 字；单次请求由主进程限制在 80,000 字符内。

### 3. 单人对话

- 左侧选择智能体，右侧聊天，回复以流式方式逐字出现。
- 可以中途停止；已生成的部分会保留为助手消息。
- **单人对话不设保存条数上限**，每个智能体的对话独立保存在本机 `userData/chats.json`，重启后仍在。
- 切换智能体不会丢对话；点击「新对话」可清空当前智能体的对话（会二次确认）。
- 未配置 API Key 时只能输入草稿，发送会被禁用，并给出设置入口。
- 清空某个智能体的对话不会删除智能体本身。

### 4. 双人剧场

- 选择两个不同的智能体，可以设置话题 / 场景（可选）。
- **对谈时长**：1–60 分钟；**发言间隔**：1–120 秒。
- 单场最多 80 轮，作为 API 调用费用的安全上限。
- 计时语义：
  1. 点击「开始对谈」后，智能体 A 立即开口，没有首轮间隔；
  2. 每说完一句，停顿设定的秒数，再轮到另一方；
  3. 总倒计时包含等待间隔和生成耗时；
  4. 到点后立即中止正在生成的请求，也可以随时「提前结束」；
  5. 已完成的对白保留，正在生成但未完成的那一句丢弃；
  6. API 出错、返回空内容或余额不足时，对谈停止并显示原因。
- 计时在渲染层完成，主进程负责单次请求超时。窗口设置了 `backgroundThrottling: false`，最小化时仍尽量按时间结束；系统休眠时所有计时都会暂停。

### 5. JSON 导入 / 导出（当前格式 v1）

- 智能体库中每张卡片都有「导出」按钮；右上角有「导入 JSON」和「新建智能体」。
- 导出使用系统保存对话框；导入使用系统打开文件对话框。
- 导入总是创建**新 id、新时间**的智能体，不会覆盖已有记录。
- **没有历史版本兼容逻辑**：应用还没有打包发布过，当前格式直接定为 v1，只接受这一版；后续字段变化再显式升级版本。
- 只接受本应用生成的 `format: "echo-agent"` 文件。
- 导出文件包含语料和头像，可能涉及隐私，导出前会提示。

v1 文件结构：

```json
{
  "format": "echo-agent",
  "version": 1,
  "generator": "Echo智能体",
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "agent": {
    "name": "周一不想上班的我",
    "avatarDataUrl": null,
    "avatarEmoji": "🙂",
    "avatarColor": "#C8553D",
    "personality": "27 岁，在杭州做产品设计；是对方认识多年的朋友。",
    "chatLog": "我：今天下班路上看到一只超胖的橘猫……",
    "ownerAlias": "我"
  }
}
```

- `avatarDataUrl` 上传图片时是 `data:image/...;base64,...` 字符串，否则为 `null`。
- 导出文件最大 8 MB；导入会校验 `format`、`version === 1`、字段类型、长度与头像 data URL。
- 头像限制：data URL ≤ 2,000,000 字符；聊天语料 ≤ 200,000 字符；名称 ≤ 40；身份与角色 ≤ 4,000。
- 界面中的「身份与角色」对应 JSON 字段 `personality`；字段名和 v1 格式保持不变，已有导出文件仍可导入。

### 6. 设置

- API Key、模型（下拉选择）、API 地址。
- 「测试连接」请求 `{baseUrl}/models`，可用表单中尚未保存的 Key / 地址测试。
- 清除已保存的 Key。
- 显示实际数据目录并打开它。
- Key 只交给主进程；系统安全存储可用时加密保存，不可用时如实显示为 Base64 明文兜底（Base64 不是加密）。
- 模型通过下拉框选择 `deepseek-chat`（默认）或 `deepseek-reasoner`，不再提供手动输入模型名。旧版 `settings.json` 里已保存的自定义模型名会作为「当前已保存」选项保留；`reasoner` 不发送 `temperature`。

---

## 快速开始

需要 Node.js 18+（建议 20 LTS）、npm、可访问 npm 源，以及一个 DeepSeek API Key：<https://platform.deepseek.com/>。

```bash
npm install
npm start
```

`npm start` / `npm run dev` 通过 `scripts/start.js` 启动：移除可能继承的 `ELECTRON_RUN_AS_NODE`，并以 `--no-sandbox` 运行 Electron 43.10.1（当前环境无法初始化 Chromium 的 OS 沙箱）。这只关闭 OS 级沙箱，不改变应用内的 `contextIsolation` / `sandbox` 配置。数据目录始终优先使用 `%APPDATA%\echo-agents`；`scripts/start.js` 会在启动 Electron 之前探测它是否可写，不可写时才通过 `--user-data-dir` 把 Chromium 的数据目录指向项目的 `.echo-data/`（也可以用 `ECHO_USER_DATA_DIR` 显式指定），避免 Electron 在加载应用代码之前就因为无法创建 AppData 目录而退出。设置页会显示实际路径。

`npm run dev` 当前与 `npm start` 等价，不需要先构建。需要打开开发者工具时：

```bash
# macOS / Linux
ECHO_DEVTOOLS=1 npm start
```

```powershell
# Windows PowerShell
$env:ECHO_DEVTOOLS = "1"
npm start
```

可选打包：

```bash
npm run dist          # 生成 Windows NSIS 安装包和未压缩目录，输出到 dist/
npm run dist:dir      # 只生成未压缩目录
```

`package` / `package:dir` 是 `dist` / `dist:dir` 的别名。`electron-builder.yml` 的产物目录是 `dist/`，目标包含 Windows NSIS、macOS DMG、Linux AppImage；应用图标在 `build/`（`icon.png` / `icon.ico`），安装包未签名。当前测试环境只验证了 Windows 产物。

- 打包使用 `electronDist: node_modules/electron/dist`，不会再次下载 Electron，也不依赖 `%LOCALAPPDATA%\electron\Cache` 的写权限。
- `scripts/package.js` 在 Windows 上通过 electron-builder 自带的 `UninstallerReader` 直接从中间安装器提取卸载器，绕开“运行 NSIS 中间安装器”这一步（在受限环境中运行它会报 `Error writing temporary file`）。
- 精简：只保留 `zh-CN` / `en-US` 语言包、7z 最大压缩，并在 `scripts/afterPack.js` 删除纯 2D 界面用不到的 `dxcompiler.dll` / `dxil.dll`。早期版本把安装包从约 97 MB 降到约 83 MB；升级到 Electron 43.10.1 后当前 Windows 安装包约 87.9 MB。
- 当前产物：`dist/Echo智能体 Setup 0.1.0.exe`（约 87.9 MB，未签名）和 `dist/win-unpacked/`。当前版本已在用户 Windows 11 机器上实际安装验证（无 SmartScreen/NSIS 报错）；**尚未在全新系统上完成安装/卸载测试**。
- 当前 Electron 43.10.1 版本已在含中文的临时目录中实测可直接运行 `dist/win-unpacked/Echo智能体.exe`；如果仍遇到启动即退出，可将整个 `win-unpacked` 目录复制到纯 ASCII 路径排查。

### 自动化测试

项目自带端到端测试，使用真实 Electron 与本地 mock DeepSeek 服务，不会访问外网或消耗 API Key：

```bash
npm install
npm run test:e2e      # 主流程 + 补充边界，约 90 秒
```

- 测试入口会把 `userData` 指向 `test/runs*/` 下的隔离目录，不会读写正式数据。
- 测试以 `--no-sandbox` 启动 Electron，不依赖真实 API Key。
- 截图和运行产物保存在 `test/shots/` 与 `test/runs*/`，已被 `.gitignore` 忽略。

---

## 目录结构

```text
.
├── index.html              # 页面入口，直接在根目录
├── styles.css
├── main.js                 # Electron 主进程入口
├── preload.js              # contextBridge / IPC 桥
├── main/
│   ├── api-url.js          # API 地址与模型名校验
│   ├── deepseek.js         # 会话请求、SSE 解析、错误翻译
│   ├── ipc.js              # IPC handler、导入导出对话框、流式事件
│   └── store.js            # agents.json、chats.json、设置与 Key
├── js/
│   ├── app.js              # 启动、导航、全局错误页
│   ├── icons.js            # 内联 SVG 图标
│   ├── utilities.js        # 转义、头像、时间、toast、图片压缩
│   ├── prompts.js          # 身份与角色 + 语料提示词、单人/双人消息构建
│   ├── chat-store.js       # 对话缓存 + 主进程持久化调用
│   └── views/
│       ├── agents.js       # 智能体库页面 + 编辑弹窗
│       ├── chat.js         # 单人对话页
│       ├── duet.js         # 双人剧场页
│       └── settings.js     # 设置页
├── build/
│   ├── icon.svg            # 应用图标矢量源
│   ├── icon.png            # 1024px 图标（macOS / Linux 打包）
│   ├── icon.ico            # Windows 图标
│   └── make-icon.py        # 图标生成脚本（开发用）
├── test/
│   ├── mock-deepseek.js    # 本地 mock DeepSeek（/models、SSE 对话）
│   ├── test-main.js        # 测试入口：隔离 userData 后加载真实 main.js
│   ├── e2e.js              # 主流程端到端测试
│   └── e2e-extra.js        # 补充边界测试
├── scripts/
│   ├── start.js            # npm start 包装：移除 Electron 相关环境变量、加 --no-sandbox
│   ├── package.js          # npm run dist 包装：调用 electron-builder 并提取 NSIS 卸载器
│   └── afterPack.js        # 打包后清理未使用的 Windows DLL
├── package.json
├── package-lock.json
├── electron-builder.yml
├── LICENSE                 # MIT 许可证
├── PRIVACY.md              # 隐私政策
├── README.md
├── Agent.md                # 给后续 AI 协作者的开发说明
└── AGENTS.md               # 通用 AI 入口，指向 Agent.md
```

没有打包器或 ES Module；渲染脚本通过 `window.Echo` 命名空间组织，加载顺序以 `index.html` 为准。

---

## 数据与隐私

数据目录默认由 Electron 的 `app.getPath('userData')` 决定（Windows 为 `%APPDATA%\echo-agents`），设置页会显示真实路径。`npm start` 的程序入口 `scripts/start.js` 会在 Electron 启动前探测该目录是否可写；不可写时通过 `--user-data-dir` 指向项目的 `.echo-data/`。直接启动 Electron（或打包版）时，主进程 `main.js` 也会在应用代码加载后做同样的探测并回退（开发模式到项目 `.echo-data/`，打包版到当前工作目录的 `.echo-data/` 或系统临时目录）。也可以用环境变量 `ECHO_USER_DATA_DIR` 显式指定一个可写目录。AppData 始终是第一优先。

| 文件 / 位置 | 内容 |
| --- | --- |
| `agents.json` | 智能体的名称、头像 data URL、身份与角色设定（字段名 `personality`）、原始语料、身份标识、时间戳 |
| `chats.json` | 单人对话历史；按智能体 id 分组；**不截断条数** |
| `settings.json` | API 地址和模型名 |
| `secrets.json` | API Key（`safeStorage` 密文或 Base64 明文兜底） |
| 渲染层 localStorage | 仅记住上次选择的智能体 id（`echo.lastAgentId`）；不再保存聊天记录 |

网络请求：

- `POST {baseUrl}/chat/completions`：单人对话、双人剧场（流式）。
- `GET {baseUrl}/models`：设置页「测试连接」。
- 创建、编辑智能体时不发任何 DeepSeek 请求。
- 渲染层 CSP 设置 `connect-src 'none'`，所有请求只能由主进程发起。
- 没有遥测、广告、自动更新或额外网络请求。

发送给 DeepSeek 的内容：

- 单人对话：该智能体的 system prompt（身份与角色设定 + 最多约 8,000 字本人发言样本 + 说话规则），最近最多 30 条 / 18,000 字消息，以及本次用户消息。
- 双人剧场：当前发言智能体的 system prompt、对方的名字、场景（如有），最近最多 30 句 / 18,000 字对白。
- 原始语料会以**明文**保存在本机 `agents.json`，对话记录以明文保存在 `chats.json`；请自行保护设备和备份。
- 导出 JSON 包含原始语料；导出前会显示提醒。

API Key：

- 只保存在主进程，渲染层无法读回完整 Key。
- 系统支持时用 `safeStorage` 加密；不支持时（如部分 Linux 环境）退化为 Base64 编码，设置页会明确显示「并非加密」。
- 换设备后 `safeStorage` 密文通常无法解密，需要重新填写。

---

## 进程与安全模型

- `BrowserWindow` 使用 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`。
- `preload.js` 只暴露白名单 API（智能体、对话、设置、AI 请求、应用信息），不暴露 `ipcRenderer`。
- 主进程通道：
  - `echo:agents:list / save / delete / export / import`
  - `echo:chats:get-all / save-agent`
  - `echo:settings:get / save / test`
  - `echo:ai:start / abort` + 事件 `echo:ai:event`
  - `echo:app:open-data-dir`
- 渲染层（index.html）使用严格 CSP：脚本只允许本地文件，禁止直连网络，禁止内联脚本。
- 所有权限请求、新窗口、webview、跨源导航都会被阻止。
- 所有用户文本进入 `innerHTML` 前都通过 `Echo.escapeHtml`；导入文件经过结构和长度校验。
- preload 运行在 sandbox 中，不能 `require` 本地文件，因此 IPC 通道名在 `preload.js` 与 `main/ipc.js` 中各有一份，必须同步维护。

更细的接口和易错点见 [Agent.md](./Agent.md)。

---

## 已知限制与待办

- 已在 Windows + Electron 43.10.1 上通过真实启动和自动化端到端测试（DeepSeek 用本地 mock 服务，**未调用真实 API**）；测试环境无法初始化 Chromium OS 沙箱，因此 `npm start` 和测试使用 `--no-sandbox`。
- 真实 DeepSeek API、系统原生文件对话框、macOS / Linux 构建、未加 `--no-sandbox` 的标准桌面启动尚未验证。
- 自动化测试位于 `test/`，可用 `npm run test:e2e` 运行；目前没有纯函数单元测试。
- 早期 Electron 版本在含中文的路径下直接运行曾会崩溃（`0xC0000005`）；当前 Electron 43.10.1 已实测可从含中文路径启动。NSIS 安装包已生成但尚未在干净机器上完成安装/卸载验证，安装包未签名。
- 单人对白不限制条数，但所有历史保存在一个 `chats.json` 中，每次追加消息会重写该文件；历史特别大时性能会下降。后续如有需要可以改成按智能体分文件或追加日志。
- 单人对白每次只发送最近最多 30 条给模型；更早的聊天仍保存，但不会进入上下文。
- 双人剧场的对白只保留在当前页面内存中，离开页面/重启后不保存，也不能导出为文本；单场最多 80 轮。
- 没有历史会话列表、搜索、文本导出。
- 没有安装包签名、多窗口、账号体系、自动更新（应用图标已提供在 `build/`）。
- 聊天语料没有自动脱敏；发送给 DeepSeek 前已离开本机，请自行判断。
- 双人剧场每次只发送最近最多 30 句；剧情超过该长度时模型不会看到最前面的内容。
- 没有做旧格式兼容（从未发布过打包版本，当前 JSON 格式固定为 v1）。

### 关于鸿蒙平板

当前项目是桌面 Electron 工程，Electron 官方支持 Windows、macOS、Linux；仓库**不包含鸿蒙原生运行时或壳**。如果要在鸿蒙平板上运行，需要：

1. 先在能运行 Electron 的桌面环境测试；或
2. 把渲染层（HTML/CSS/JS）嵌入 WebView / ArkWeb，并重写主进程能力（文件、API Key、HTTP）；或
3. 使用可用的兼容容器方案。

渲染层没有使用框架，迁移时主要替换 `main/` 与 `preload.js` 的主机能力。

---

## 常见问题

| 现象 | 排查 |
| --- | --- |
| 启动提示没有 Electron 桥接 | 不要用浏览器直接打开 `index.html`，在项目根目录运行 `npm start` |
| `npm start` 没有窗口 | 确认已执行 `npm install`；启动包装器会移除 `ELECTRON_RUN_AS_NODE` 并以 `--no-sandbox` 启动 Electron 43.10.1。仍失败时查看终端里 Electron 的报错 |
| 点「新对话」确认后输入不了 | Electron 43.1.0 在 Windows 上的已知问题：原生 confirm 关闭后键盘输入失效；官方在 43.7.6 修复。项目已升级到 43.10.1，请重新 `npm install` 并重启应用（或重装新安装包） |
| `dist/win-unpacked/Echo智能体.exe` 启动即退出 | 早期版本曾在含中文等非 ASCII 的路径下以 `0xC0000005` 退出；当前 Electron 43.10.1 已实测可在中文路径启动。若仍遇到，可把整个 `win-unpacked` 目录复制到纯 ASCII 路径再运行 |
| `npm run dist` 报 Electron 下载/缓存无权限 | 确认 `npm install` 成功且 `node_modules/electron/dist` 存在；配置已改为使用本地 Electron，不再依赖 Electron 下载缓存 |
| 保存设置报 `EPERM` / 无法写入数据目录 | 默认 `%APPDATA%\echo-agents` 不可写时会自动回退到项目下的 `.echo-data/`（设置页「数据目录」显示实际路径）；也可用环境变量 `ECHO_USER_DATA_DIR` 指定可写目录后重启应用。如果终端环境把项目文件标为 Windows Low integrity，Electron 会继承低完整性，导致 AppData 不可写；把 `dist` 和整个 `node_modules`（含 Electron 与 app-builder 构建辅助程序）设为 Medium 后重新启动/构建 |
| 双击安装包报 `NSIS Error: Error writing temporary file` | 先检查安装包是否带低完整性标签（`icacls "...exe"`）。如果项目在低完整性工作区，安装包会以 Low 完整性运行而无法写 `%TEMP%`；把 `dist` 和 `node_modules` 目录设为 `(OI)(CI)M`（含 `app-builder.exe` 等辅助程序），用普通权限终端重新构建，再确认安装包不再带 `Low Mandatory Level` |
| 不能发送消息 | 到「设置」填写 API Key 并保存，或点「测试连接」确认 |
| 401 / 403 | Key 错误、过期或代理权限不符 |
| 402 | DeepSeek 账号余额不足 |
| 429 | 触发限流，稍后再试，或降低双人剧场调用频率 |
| 无法连接 | 检查网络、API 地址；本机代理需可访问 |
| 智能体创建失败 | 检查名称、身份与角色、聊天语料是否为空；无需 API Key |
| 对话记录丢了 | 对话在 `userData/chats.json`；删除智能体会同时删除对应记录；清空数据目录会全部丢失 |
| 智能体换电脑后 Key 失效 | `safeStorage` 密文不可跨设备解密，需要在设置里重填 |

---

## 隐私政策

本项目随附 [Echo智能体隐私政策](./PRIVACY.md)。发布前请将文末的联系方式占位符替换为你自己的联系邮箱或项目主页。

---

## 许可证

本项目以 [MIT License](./LICENSE) 发布。
