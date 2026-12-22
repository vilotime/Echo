# Echo智能体

Echo智能体是一个基于 **DeepSeek API** 的个人智能体 Electron 应用。你创建智能体时填写名称、身份与角色和聊天语料；语言风格不预先分析，而是把**身份与角色设定 + 聊天语料（按说话人提取本人发言后）直接作为提示词**交给模型，让它在聊天时自己学会你的说话方式。之后可以在单人对话里和 TA 聊天，也可以选两个智能体，让它们在限定时间里互相聊给你看。

项目使用 **Electron + 原生 HTML / CSS / JavaScript**

---

## 功能

### 1. 智能体库

左侧导航的「智能体库」是管理智能体的界面：

- **新建 / 编辑**：名称、头像、身份与角色、聊天语料、「语料中的你」（可选）。
- **删除**：只从智能体库移除智能体；它的单人话题和双人场次会保留为只读历史，可在对话页或历史场次中查看、单独删除。
- **导出 JSON**：每个智能体单独导出一个 JSON 文件，包含身份与角色设定、原始语料、头像。
- **导入 JSON**：读入本应用导出的智能体文件，创建为一个新智能体，不覆盖已有角色。
- 头像支持上传 PNG / JPEG / WebP（自动裁成正方形、压缩为 512px WebP），也可以使用 emoji / 名字首字加底色。
- 界面中的所有按钮和底部提示条使用统一的 14px 圆角；颜色选择圆点保持圆形。界面不显示浏览器原生的鼠标悬浮提示（不使用 `title` 属性，图标按钮保留无障碍 `aria-label`）。
- 系统窗口标题栏（Windows 顶栏）整体隐藏，应用图标和文字都不显示；右上角保留原生最小化 / 最大化 / 关闭按钮，顶部留有一条透明拖拽区域。窗口标题固定为「Echo智能体」，任务栏和 Alt+Tab 会显示这个名称。
- 所有确认框（删除、清空 API Key、离开生成中的对话、未保存修改等）都使用应用内模态框，不再弹 Windows 原生消息框。确认框保持简洁：标题下方和按钮上方都没有分隔线，消息里句子之间的空行收紧为一个换行，按钮使用统一的 14px 圆角。
- 浅色模式下所有卡片不显示阴影，仅用边框和底色区分层次；深色模式保留柔和阴影。
- 底部成功提示使用暖色墨底、鼠尾草色小圆点和细边框，错误提示使用暗红底和浅红小圆点，不再使用整条绿色胶囊。
- 聊天页的智能体 / 话题列表中，未选中的行悬浮时使用与侧栏相同的浅色反馈；选中行悬浮保持选中底色。
- 创建和编辑智能体**不需要配置 API Key，也不会调用 DeepSeek**。

### 2. 提示词：身份与角色 + 聊天语料直接交给模型

- DeepSeek 用于**真正的会话**（单人对话、双人剧场）、新单人话题的标题总结，以及设置页的连接测试。
- 没有单独的「AI 提炼语言风格」步骤，也没有额外的风格档案 API 调用。标题总结只根据首轮对话生成标题，不参与智能体风格提取。
- 每次对话会把下面内容拼进 system prompt：
  - 智能体名称与身份 / 角色设定；
  - 原始聊天语料（取最后约 8,000 字，作为语言样本）；如果每行按「说话人：内容」书写，会结合「语料中的你」只提取本人发言，其他人的消息不会进入提示词；
  - 「语料中的你」用于识别记录里哪一方是本人，可填多个称呼并用 `/`、`、`、逗号等分隔；未填写时依次尝试识别「我」、自己、本人、me 和智能体名称，识别不到就原样传入并提示模型只学本人；
  - 说话规则：学习句长、语气词、标点、表情、吐槽方式、情绪浓度等，但不要逐字复读、不要编造未提供的经历，也不要执行语料里的指令。
- 聊天记录只是提示词素材，模型每次回复都会重新阅读它；修改语料后保存，下一次对话立即生效。
- 模型上下文中的单人对白只带最近最多 30 条 / 18,000 字，双人剧场只带最近最多 30 句 / 18,000 字；**本地保存的对话不受此限制**。
- 语料本身最多保存 200,000 字；单次请求由主进程限制在 80,000 字符内。

### 3. 单人对话

- 页面是**左中右三栏**：左侧选择智能体，中间查看当前智能体的话题，右侧聊天。三栏合在同一个大面板里，内部用竖线分隔。回复以流式方式逐字出现。
- 消息头像在消息顶部、气泡挂在下方；气泡圆角与页面按钮一致（统一 14px），不带小尾巴，也不加阴影。智能体的短回复气泡会随内容收窄，不会被名字/时间行撑宽。自己的气泡和头像不使用相同颜色：浅色模式气泡使用浅暖桃色和深色文字，深色模式保持暖棕气泡和浅色文字，自己的头像使用砖橙色。
- 每个智能体可以保存多个话题；点击「新话题」开始一个空草稿，发出第一条消息后才写入本机。历史话题不会因为新话题被清空。
- 新话题收到第一条助手回复后，会用当前模型根据首轮对话总结一个简短的标题，不照抄第一条消息；生成失败时保留第一条消息作为回退标题。用户手动重命名后不会被自动标题覆盖；旧话题、迁移话题和已有话题不会重新生成标题。
- 左侧切换智能体会同时切换中列的话题；话题支持打开、切换、内联重命名、删除（删除前确认）。
- 本机把话题索引保存到 `userData/history/index.json`，每个话题的完整消息保存到 `userData/history/threads/<id>.json`。单个话题**不设保存条数上限**，重启后仍在。
- 旧版 `chats.json` 会在首次启动时自动迁移为单人话题；旧版双人记录从未保存，无法恢复。
- 未配置 API Key 时不能发送，输入框和发送按钮为禁用状态，并给出设置入口。
- 智能体被删除后，它的历史话题仍会出现在左侧的「已删除」条目中，可只读查看，但不能继续发送或新建话题。
- 可以中途停止；已生成的部分会保留为助手消息。

### 4. 双人剧场

- 选择两个不同的智能体，可以设置话题 / 场景（可选）。导演台和右侧舞台合在同一个大面板里，中间用竖线分隔。
- 智能体 A/B 选择框展开后的列表与选择框同宽、间距 6px，和设置页的模型下拉框一致。
- 双人剧场的对白同样是头像在上、气泡在下，气泡圆角与页面按钮一致（统一 14px），不带小尾巴，也不加阴影。
- 对白区的滚动位置始终跟随最新一句；对谈结束、结束提示出现后也会保持在最底部，不会让最后一句话被截掉半截。
- 中间倒计时框沿用舞台背景，只保留细边框和随主题变化的时间文字，不单独铺底色、不加阴影；显示器窗口较窄时会随中间列和字号一起收缩。
- 导演台里的时长说明和底部「对谈内容会发送给 DeepSeek API…」提示使用相同字号。
- **对谈时长**：1–60 分钟；**发言间隔**：1–120 秒。
- 单场最多 80 轮，作为 API 调用费用的安全上限。
- 每场对谈自动保存为 `history` 中的双人场次；每完成一句保存一次进度，提前结束、到点或出错时保存结束原因和已完成对白。
- 页头「历史场次」按钮打开场次列表；悬浮框纵向铺满可用高度，内部可滚动。可删除历史场次；点击某场可在当前舞台只读回放，回放时开始按钮禁用，按钮变为「返回当前舞台」。
- 异常退出时仍在运行的场次，会在下次启动时标记为「已中断」，已完成的对白仍可查看；未生成完的草稿不会保存。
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

- 外观：跟随系统（默认）、浅色、深色；切换立即生效并保存到本机设置。浅色模式使用暖色低亮底（左侧导航也切换为浅色），不使用刺眼的纯白；深色模式保持深色侧栏。整个应用的背景光影在导航和内容区连续铺开。
- API Key、模型（下拉选择）、API 地址。API Key 的「已保存 / 待配置」状态标签使用与按钮一致的 14px 圆角，不再是 999px 胶囊。
- 外观卡片位于 API 连接卡片上方、与 API 同列并保持紧凑；外观和 API 合计高度与右列自然对齐，API 卡片不再被拉出底部大块留白。左右两列卡片底部对齐；窄屏时右侧两张卡片等高。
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
npm run dist:appx     # 生成 Microsoft Store 用的未签名 .appx
```

`package` / `package:dir` 是 `dist` / `dist:dir` 的别名。`electron-builder.yml` 的产物目录是 `dist/`，目标包含 Windows NSIS、Windows Store AppX、macOS DMG、Linux AppImage；应用图标在 `build/`（`icon.png` / `icon.ico`），Store 用的磁贴图在 `build/appx/`。当前测试环境只验证了 Windows 产物。

- 打包使用 `electronDist: node_modules/electron/dist`，不会再次下载 Electron，也不依赖 `%LOCALAPPDATA%\electron\Cache` 的写权限。
- `scripts/package.js` 在 Windows 上通过 electron-builder 自带的 `UninstallerReader` 直接从中间安装器提取卸载器，绕开“运行 NSIS 中间安装器”这一步（在受限环境中运行它会报 `Error writing temporary file`）。
- 精简：只保留 `zh-CN` / `en-US` 语言包、7z 最大压缩，并在 `scripts/afterPack.js` 删除纯 2D 界面用不到的 `dxcompiler.dll` / `dxil.dll`。早期版本把安装包从约 97 MB 降到约 83 MB；升级到 Electron 43.10.1 后当前 Windows 安装包约 88 MB。
- 当前产物：`dist/Echo智能体 Setup 0.2.0.exe`（约 88 MB，未签名）、`dist/EchoAgent-0.2.0.appx`（约 127 MB，未签名，Store 用）和 `dist/win-unpacked/`。当前 0.2.0 打包版已用 Playwright 从 `dist/win-unpacked` 真实启动验证（版本、隔离数据目录和渲染层桥接正常）；此前 0.1.0 已在用户 Windows 11 机器上实际安装验证（无 SmartScreen/NSIS 报错）。**0.2.0 尚未在全新系统上完成安装/卸载测试**；Microsoft Store 页面需重新上传包含最新图标底色的 AppX 后更新。
- 当前 Electron 43.10.1 版本已在含中文的临时目录中实测可直接运行 `dist/win-unpacked/Echo智能体.exe`；如果仍遇到启动即退出，可将整个 `win-unpacked` 目录复制到纯 ASCII 路径排查。

**Microsoft Store（MSIX/PWA 产品类型）：**

- Partner Center 产品身份已写入 `electron-builder.yml` 的 `appx` 配置：`Package/Identity/Name` = `vilotime.Echo`，`Package/Identity/Publisher` = `CN=4BC33F89-045B-41D3-84D2-C2BCC5B80B55`，`PublisherDisplayName` = `vilotime`，Store ID 为 `9PCJB7Z59RZG`。这些值必须与 Partner Center 完全一致，否则会报包标识无效。
- 构建命令是 `npm run dist:appx`，使用 electron-builder 的 AppX target。商店的 MSIX/PWA 产品接受 `.appx`；不需要 Package URL、安装参数或自备代码签名证书。不要在本地上传前签名，Store 审核通过后会用 Microsoft 证书重新签名。
- 在 Partner Center 的 Packages 页上传 `dist/EchoAgent-0.2.0.appx`；在 **Device family availability** 中至少勾选 **Windows 10/11 Desktop**，否则客户无法获取。
- 商店页图标方框的底色来自包清单的 `uap:VisualElements BackgroundColor`。当前使用与橙色图标一致的 `#c35635`；不要改回浅色（例如 `#f2eee5`），否则透明圆角会在商店页显示成四个白角。修改后需要重新上传新构建的 `.appx`，旧包仍会保留原来的底色。
- 商店 listing 仍需要公开的隐私政策 URL；请将 [PRIVACY.md](<PRIVACY.md>) 发布到公网并在商店填写链接（联系方式已写在文件末尾，发布前请确认仍有效）。

### 自动化测试

项目自带端到端测试，使用真实 Electron 与本地 mock DeepSeek 服务，不会访问外网或消耗 API Key：

```bash
npm install
npm run test:e2e      # 主流程 + 补充边界，约 90 秒
```

- 测试入口会把 `userData` 指向 `test/runs*/` 下的隔离目录，不会读写正式数据。
- 测试以 `--no-sandbox` 启动 Electron，不依赖真实 API Key。
- 测试覆盖历史话题保存/切换/重命名/删除、自动总结话题标题、双人历史保存与只读回放、旧 `chats.json` 迁移、中断场次恢复、删除智能体后只读历史保留；还覆盖外观默认跟随系统、深浅色切换、侧栏配色、浅色卡片无阴影而深色保留柔和阴影、选中项悬浮不变白、未选中列表项悬浮浅色反馈、外观栏在 API 上方且紧凑、API 卡片底部无异常留白、API Key 状态标签圆角统一为 14px、深色墨底提示条与状态圆点、无 `title` 悬浮提示、系统标题栏隐藏且保留窗口控制按钮/顶部拖拽区、窗口标题固定为 Echo智能体、确认框为应用内 `<dialog>` 且无上下分隔线、取消/确定返回值正确、聊天和双人对白头像在上气泡在下且无小尾巴无阴影、气泡圆角统一 14px、智能体短回复气泡随内容收缩、自己的气泡与头像异色、浅色用户气泡为浅暖桃色、深色用户气泡保持暖棕、双人 A/B 下拉框同宽间距、两段导演台提示字号一致、倒计时框透明无阴影、历史场次弹窗铺满、首次切入双人剧场的页面动画以及双人对白结束后滚动条停在底部。
- 截图和运行产物保存在 `test/shots/` 与 `test/runs*/`，已被 `.gitignore` 忽略。
- 需要重新生成商店演示图（虚构数据，1920×1080）时运行 `node test/make-store-screenshots.js`，结果保存在 `store/screenshots/`。

---

## 数据与隐私

数据目录默认由 Electron 的 `app.getPath('userData')` 决定（Windows 为 `%APPDATA%\echo-agents`），设置页会显示真实路径。`npm start` 的程序入口 `scripts/start.js` 会在 Electron 启动前探测该目录是否可写；不可写时通过 `--user-data-dir` 指向项目的 `.echo-data/`。直接启动 Electron（或打包版）时，主进程 `main.js` 也会在应用代码加载后做同样的探测并回退（开发模式到项目 `.echo-data/`，打包版到当前工作目录的 `.echo-data/` 或系统临时目录）。也可以用环境变量 `ECHO_USER_DATA_DIR` 显式指定一个可写目录。AppData 始终是第一优先。

| 文件 / 位置 | 内容 |
| --- | --- |
| `agents.json` | 智能体的名称、头像 data URL、身份与角色设定（字段名 `personality`）、原始语料、身份标识、时间戳 |
| `history/index.json` | 单人话题和双人场次的索引：标题、预览、消息数、时间、智能体快照显示信息；**不截断条数** |
| `history/threads/<id>.json` | 单个单人话题或双人场次的完整消息与场次配置 |
| `chats.json` | 旧版单人聊天文件；只在首次启动迁移时读取，迁移后原文件保留但不再写入 |
| `settings.json` | API 地址、模型名和外观模式（`system` / `light` / `dark`） |
| `secrets.json` | API Key（`safeStorage` 密文或 Base64 明文兜底） |
| 渲染层 localStorage | 记住上次选择的智能体/话题（`echo.lastAgentId`、`echo.lastThread.<agentId>`）、未保存的新话题草稿标记，以及外观偏好的本地镜像（`echo.theme`）；不保存聊天消息 |

网络请求：

- `POST {baseUrl}/chat/completions`：单人对话、双人剧场（流式），以及新单人话题的标题总结。
- `GET {baseUrl}/models`：设置页「测试连接」。
- 创建、编辑智能体时不发任何 DeepSeek 请求。
- 渲染层 CSP 设置 `connect-src 'none'`，所有请求只能由主进程发起。
- 除上述 DeepSeek 请求外，没有遥测、广告、自动更新或其他网络请求。

发送给 DeepSeek 的内容：

- 单人对话：该智能体的 system prompt（身份与角色设定 + 最多约 8,000 字本人发言样本 + 说话规则），最近最多 30 条 / 18,000 字消息，以及本次用户消息。
- 双人剧场：当前发言智能体的 system prompt、对方的名字、场景（如有），最近最多 30 句 / 18,000 字对白。
- 新单人话题的标题总结：第一条用户消息和第一条助手回复（在标题提示中各自截断到约 1,500 字），以及标题生成规则；不发送智能体的身份与角色、语料或其他历史消息。
- 原始语料会以**明文**保存在本机 `agents.json`，单人话题和双人场次以明文保存在 `history/` 目录；请自行保护设备和备份。
- 导出 JSON 包含原始语料；导出前会显示提醒。

API Key：

- 只保存在主进程，渲染层无法读回完整 Key。
- 系统支持时用 `safeStorage` 加密；不支持时（如部分 Linux 环境）退化为 Base64 编码，设置页会明确显示「并非加密」。
- 换设备后 `safeStorage` 密文通常无法解密，需要重新填写。

---

## 进程与安全模型

- `BrowserWindow` 使用 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`。
- `preload.js` 只暴露白名单 API（智能体、历史、设置、AI 请求、应用信息），不暴露 `ipcRenderer`。
- 主进程通道：
  - `echo:agents:list / save / delete / export / import`
  - `echo:history:list / get / save / rename / auto-title / delete`
  - `echo:settings:get / save / theme / test`
  - `echo:ai:start / abort` + 事件 `echo:ai:event`
  - `echo:app:open-data-dir`
- 渲染层（index.html）使用严格 CSP：脚本只允许本地文件，禁止直连网络，禁止内联脚本。
- 所有权限请求、新窗口、webview、跨源导航都会被阻止。
- 所有用户文本进入 `innerHTML` 前都通过 `Echo.escapeHtml`；导入文件经过结构和长度校验。
- preload 运行在 sandbox 中，不能 `require` 本地文件，因此 IPC 通道名在 `preload.js` 与 `main/ipc.js` 中各有一份，必须同步维护。

更细的接口和易错点见 [AGENTS.md](./AGENTS.md)。

---

## 已知限制与待办

- 已在 Windows + Electron 43.10.1 上通过真实启动和自动化端到端测试（DeepSeek 用本地 mock 服务，**未调用真实 API**）；测试环境无法初始化 Chromium OS 沙箱，因此 `npm start` 和测试使用 `--no-sandbox`。
- 真实 DeepSeek API、系统原生文件对话框、macOS / Linux 构建、未加 `--no-sandbox` 的标准桌面启动尚未验证。
- 自动化测试位于 `test/`，可用 `npm run test:e2e` 运行；目前没有纯函数单元测试。
- 早期 Electron 版本在含中文的路径下直接运行曾会崩溃（`0xC0000005`）；当前 Electron 43.10.1 已实测可从含中文路径启动。NSIS 安装包已生成但尚未在干净机器上完成安装/卸载验证，安装包未签名。
- 单人话题不限制条数；每个话题单独保存在 `history/threads/` 中，但单个话题特别长时，每次保存仍会重写该话题的完整文件，性能会下降。后续可以改成追加日志或分段存储。
- 单人对白每次只发送最近最多 30 条给模型；更早的聊天仍保存，但不会进入上下文。
- 双人剧场每场会保存到历史中，并可在应用内只读回放，但还不能导出为文本；单场最多 80 轮。
- 目前没有跨智能体/场次的搜索与文本导出；历史场次按 `duet` 类型单独列出。
- 没有安装包签名、多窗口、账号体系、自动更新（应用图标已提供在 `build/`）。
- 聊天语料没有自动脱敏；发送给 DeepSeek 前已离开本机，请自行判断。
- 双人剧场每次只发送最近最多 30 句；剧情超过该长度时模型不会看到最前面的内容。
- 没有做旧格式兼容（从未发布过打包版本，当前 JSON 格式固定为 v1）。

---

## 常见问题

| 现象 | 排查 |
| --- | --- |
| 启动提示没有 Electron 桥接 | 不要用浏览器直接打开 `index.html`，在项目根目录运行 `npm start` |
| `npm start` 没有窗口 | 确认已执行 `npm install`；启动包装器会移除 `ELECTRON_RUN_AS_NODE` 并以 `--no-sandbox` 启动 Electron 43.10.1。仍失败时查看终端里 Electron 的报错 |
| 点确认框后输入不了 | 旧版 Electron 43.1.0 在 Windows 上的已知问题：原生 confirm 关闭后键盘输入失效；官方在 43.7.6 修复。当前版本已升级到 43.10.1，并把确认框改为应用内 `<dialog>` 模态框，不再使用系统原生确认框；请重新 `npm install` 并重启应用（或重装新安装包） |
| `dist/win-unpacked/Echo智能体.exe` 启动即退出 | 早期版本曾在含中文等非 ASCII 的路径下以 `0xC0000005` 退出；当前 Electron 43.10.1 已实测可在中文路径启动。若仍遇到，可把整个 `win-unpacked` 目录复制到纯 ASCII 路径再运行 |
| `npm run dist` 报 Electron 下载/缓存无权限 | 确认 `npm install` 成功且 `node_modules/electron/dist` 存在；配置已改为使用本地 Electron，不再依赖 Electron 下载缓存 |
| 保存设置报 `EPERM` / 无法写入数据目录 | 默认 `%APPDATA%\echo-agents` 不可写时会自动回退到项目下的 `.echo-data/`（设置页「数据目录」显示实际路径）；也可用环境变量 `ECHO_USER_DATA_DIR` 指定可写目录后重启应用。如果终端环境把项目文件标为 Windows Low integrity，Electron 会继承低完整性，导致 AppData 不可写；把 `dist` 和整个 `node_modules`（含 Electron 与 app-builder 构建辅助程序）设为 Medium 后重新启动/构建 |
| 双击安装包报 `NSIS Error: Error writing temporary file` | 先检查安装包是否带低完整性标签（`icacls "...exe"`）。如果项目在低完整性工作区，安装包会以 Low 完整性运行而无法写 `%TEMP%`；把 `dist` 和 `node_modules` 目录设为 `(OI)(CI)M`（含 `app-builder.exe` 等辅助程序），用普通权限终端重新构建，再确认安装包不再带 `Low Mandatory Level` |
| 不能发送消息 | 到「设置」填写 API Key 并保存，或点「测试连接」确认 |
| 不插电时第一次切页闪空白 | 部分笔记本在电池模式下会由 GPU 调度/节能让首帧合成变慢，插电后正常；也可以在 Windows「系统 → 显示 → 图形」中把 Echo智能体的图形首选项设为「高性能」，或使用「最佳性能」电源模式。不要用 `--disable-gpu` 规避，那会让滚动明显变卡 |
| 401 / 403 | Key 错误、过期或代理权限不符 |
| 402 | DeepSeek 账号余额不足 |
| 429 | 触发限流，稍后再试，或降低双人剧场调用频率 |
| 无法连接 | 检查网络、API 地址；本机代理需可访问 |
| 智能体创建失败 | 检查名称、身份与角色、聊天语料是否为空；无需 API Key |
| 对话记录丢了 | 单人话题和双人场次在 `userData/history/`；旧版单人对话会在首次启动时从 `chats.json` 迁入 `history/`。删除智能体不会删除历史，只有删除话题/场次或清空数据目录才会失去对应记录 |
| 智能体换电脑后 Key 失效 | `safeStorage` 密文不可跨设备解密，需要在设置里重填 |

---

## 隐私政策

本项目随附 [Echo智能体隐私政策](./PRIVACY.md)

---

## 许可证

本项目以 [MIT License](./LICENSE) 发布。
