# AGENTS.md

给接手本项目的 AI 编程助手。请先读完本文件再修改代码。

## 0. 项目定位与用户要求

**Echo智能体**：一个基于 DeepSeek API 的个人智能体 Electron 应用。用户可以创建具有名称、头像、身份与人物设定和聊天语料的智能体，然后进行单人对话，或让两个智能体在限定时间内互相聊天。

用户明确要求（按优先级）：

1. **原生 HTML / CSS / JavaScript**。不要引入 React、Vue、TypeScript、Vite、打包器等。
2. **`index.html` 直接在项目根目录**。不要重新引入 `src/`、`src/renderer/` 这类中间层；`main.js`、`preload.js` 也在根目录。
3. **DeepSeek 用于会话、创作灵感续写（含按场景生成的临时配角）、创作灵感润色导出、新单人话题的标题总结和连接测试**。创建智能体时不要额外调用 API 做“风格提炼”；身份与人物设定、聊天语料直接作为提示词内容，由模型在对话中模仿说话方式。**聊天语料只用于模仿说话风格，不是话题来源、经历或记忆**；回复只围绕当前对话，不要主动延续语料里的旧话题。聊天语料可以按「说话人：内容」在渲染层做纯字符串提取本人发言，解析失败必须回退原始语料，绝不能为此增加模型调用。新单人话题首轮回复后生成一个总结标题是用户要求的功能，只发送首条用户消息和首条助手回复，不得用于风格提取。
4. **单人对白保存条数不设上限**。持久化到主进程的用户数据目录，不要用 `localStorage` 存聊天记录，也不要截断固定条数。
5. **必须有一个「智能体库」界面**：用来添加、删除、导入、导出智能体。
6. 交付前必须真实验证，不要只做静态检查后假装验证过。本项目已在 Windows + Electron 43.10.1 上完成真实启动与端到端测试（DeepSeek 用本地 mock 服务替代）；覆盖范围与未验证项见第 11 节。当前受控构建环境无法初始化 Chromium OS 沙箱，`npm start` 和测试以 `--no-sandbox` 启动；这只影响 OS 级沙箱，不要改掉 `webPreferences.sandbox: true` 等应用内隔离设置。
7. JSON 导出格式当前固定为 **v1**，不要为未发布过的历史格式增加兼容逻辑；以后若字段改变，再显式升版本。
8. 单人对话的「智能体 / 话题 / 对话」三栏必须是**左中右横向布局，并合并在同一个面板内**（内部用竖线分隔，不外拆成三个独立圆角卡片）；左侧「对话对象」与中间「话题」两栏必须等宽。双人剧场的「导演台 / 舞台」也合并在同一个面板内（内部竖线分隔）；创作灵感左侧「故事起点」必须与双人剧场导演台等宽。所有按钮统一使用 `--radius-button: 14px` 的圆角（颜色圆点 `.swatch` 保持圆形）。
9. 设置页左右两列的卡片底部必须对齐；外观卡片与 API 卡片在同一列，**外观在 API 上方、保持固定高度**（约 140px，不被右列或页面拉伸），并保持紧凑、不单独占满一行；外观与 API 的**外框**保持占满剩余高度并底部对齐，API 卡片内部字段靠上紧凑排列（`justify-content: flex-start`，保持默认 17px 区块间距），不要把空白分散成各区块之间的大间距；API 卡片底部操作按钮行用 `margin-top: auto` 固定在卡片底部，右侧「本机数据」卡片的「打开数据目录」按钮也固定在卡片底部，API 卡片底部内边距与右列卡片保持一致（当前 22px），让两组按钮的底边对齐；「本机数据」卡片里「数据目录」的标签与路径这一行要上移，使它与上方「应用版本」框的间距和左侧「模型」标签到上方 API Key 输入框的间距一致（当前为 17px；`margin-top: 4px` 配合上一行 13px 的 margin-bottom），「应用版本」、「打开数据目录」按钮和 API 连接卡片都不跟着动。窄屏下并排的「数据去哪了 / 本机数据」卡片也要等高。不要改回 `align-items: start`。设置页使用纵向 flex 布局，`.settings-layout` 在内容不足时拉伸剩余高度；内容过高时仍沿用页面滚动，滚动条保持在窗口右侧，不要为设置区单独造内部滚动条。设置卡片底部与聊天 / 双人 / 创作灵感等页面的面板底边对齐。
10. **外观设置**：未设置时默认深色；用户显式选择后可跟随系统 / 浅色 / 深色（设置文件用 `themeExplicit` 标记显式选择，旧版隐式写入的 `theme: 'system'` 按新默认迁移为深色）。外观卡片只显示「外观」标题和模式选项，不再显示「默认深色，选择后立即生效。」这句提示。浅色模式的左侧导航也要切换为暖色浅底，不能是纯白刺眼；界面使用统一的单色背景（由 `.app-shell` 的 `--ambient-base` 承载，贯穿导航与内容区），**侧栏也用单色 `--sidebar-bg`，不要再叠加径向或线性渐变光影**。`--sage` 只用于等待/成功等状态色。深色模式使用深色单底和深色侧栏，自己的消息气泡（`--user-bubble-bg`）要与助手气泡有可读的层次；自己的头像使用 `--me-avatar-bg`，不要与气泡同色。切换后立即生效并持久化。默认不依赖系统强制浅色（不要加回 `<meta name="color-scheme" content="light">`）。
11. **底部悬浮提示**：圆角统一使用 `--radius-button`（当前 14px），不要改成 999px 胶囊。浅色模式下成功提示使用绿色底（`#426b5e`）和鼠尾草色小圆点 / 边框；深色模式成功提示继续使用暖色墨底（`#3a3229`）和鼠尾草色小圆点；错误提示两种主题都使用暗红底和浅红小圆点。深浅色都要可读。
12. **不要原生悬浮提示**：界面元素不要设置 `title` 属性，也不要在运行时写 `.title` / `setAttribute('title', ...)`；按钮需要无障碍名称时用 `aria-label` 或可见文字。**系统窗口标题栏（Windows 顶栏）使用无框模式**：应用图标和标题文字都不显示；Windows / Linux 通过 `titleBarStyle: 'hidden'` + 透明 `titleBarOverlay` 只保留右上角原生最小化 / 最大化 / 关闭按钮，顶部 32px 由透明 `.window-drag` 承担拖拽。窗口标题固定为「Echo智能体」：`BrowserWindow` 的 `title` 与页面 `<title>` / `document.title` 都是它，用于任务栏和 Alt+Tab 显示；主进程拦截 `page-title-updated` 并把它固定为「Echo智能体」，不要恢复原生标题栏、按页面写 `document.title`、`PAGE_TITLES` 或「Echo智能体 · 页面名」。产品显示名仍由界面内品牌区和打包元数据承担。
13. **历史记录悬浮框**：`.history-modal` 纵向铺满可用高度（`height: calc(100vh - 68px)`），`.history-body` 保留内部滚动；不要把弹窗缩回内容高度。
14. **双人剧场 A/B 选择框**：视觉主框就是 `<select>` 本身，A/B 角标和箭头叠在框内；展开的 picker 必须与主框同宽、离主框 6px，与设置页的模型下拉框一致。不要把 `.cast-pick` 再做成一圈额外边框，否则展开列表会贴着主框且比它窄。
15. **双人剧场倒计时框**：直接沿用双人舞台背景（透明底、细边框、大号衬线数字），文字与边框随浅 / 深色主题变化，不要单独铺底色、不要加阴影；窄窗口下随网格和字号收缩。
16. **聊天页列表悬浮**：未选中的智能体 / 话题行 hover 使用与侧栏相同的浅色反馈（`--rail-hover-bg` 复用 `--sidebar-hover-bg`），不要用更白的自定义高亮；选中行 hover 保持 `--selected-bg` 不变。
17. **双人剧场说明精简**：导演台不显示倒计时/发言间隔/单场轮数的解释，也不显示「对谈内容会发送给 DeepSeek API。设定的时长与间隔只在本机计时。」这段提示。计时、间隔和 80 轮上限仍由代码实际执行；不要恢复这两段小字。
18. **聊天页和双人剧场消息样式**：头像在上、气泡在下（头像顶端对齐消息顶部，名字和时间保留在气泡上方）；气泡四角统一使用 `var(--radius-button)`（当前 14px，与页面按钮曲率一致），不带小尾巴，也不加阴影。气泡宽度必须随内容收缩，短回复不能被名字 / 时间行或父容器撑宽（`.msg__body` / `.duet-line__body` 自身为 `align-items: flex-start`，用户气泡侧为 `flex-end`）。单人聊天里自己的气泡和头像不要同色：浅色模式气泡使用浅暖桃色 `#f0d5c4`、深色文字 `#3a281e`；深色模式气泡保持暖棕 `#4a2e22`、浅色文字 `#fdf7ed`；自己的头像使用砖橙强调色 `#a84427`。
19. **浅色模式卡片阴影**：浅色模式下 `.panel` / `.card` 以及 `.agent-card` 悬浮时都不显示投影（`--shadow-soft`、`--shadow-lift` 在浅色下为 `none`），靠边框和底色区分层次，尤其不能有卡片下方的阴影；深色模式保留现有的柔和阴影。
20. **API Key 状态标签**：设置页 `#settings-key-badge` 的「Key 已保存 / 待配置」使用 `.badge`，圆角使用 `var(--radius-button)`（14px），不要用 999px 胶囊；标签需要约 30px 的高度，才能实际显示 14px 的圆角曲率。
21. **确认框适配 UI**：所有确认（删除、清空 Key、离开生成中的对话、未保存修改等）统一走异步 `Echo.confirm(message)`，渲染为应用内 `<dialog class="confirm-dialog">` 模态框，绝不使用 `window.confirm()` 或 Electron `dialog.showMessageBoxSync`。调用方必须 `await`；`beforeLeave` 可为 async，`js/app.js::navigateTo` 必须 await 它。确认框标题下和按钮上不要分隔线（`.confirm-card .modal-head` 无下边框、`.modal-foot` 无上边框且透明底）。确认消息按段落渲染成 `.confirm-paragraph`，段间只额外加 `0.5em` 上间距，让可见段间距约为普通行间空白的 2 倍；不要用空行或 `\n\n` 的可视空行把段距撑成整行。
22. **Microsoft Store / 任务栏图标**：图标按显示位置拆成两套资源。商店列表预览和 `StoreLogo` 必须使用**不透明、满底品牌橙**的方形源图（透明圆角会被商店合成/放大成纯色填充和涂抹）；同时生成 `store/listing-logo-300.png` 和 `store/store-logo-1080.png`（1080×1080 满底不透明方形）；前者在 Partner Center 的 300×300 商店图标位置上传，后者在「Microsoft Store 徽标」的 1:1 位置上传。商品详情页顶部徽标默认回退到包内透明圆角的 `Square150x150Logo`，不单独上传 1:1 徽标就会跟着出现二次圆角涂抹；上传后的主徽标由商店裁圆角。不能只上传 AppX 包。任务栏、开始菜单和窗口图标继续使用透明圆角轮廓：`Square44x44Logo` 必须同时提供 `Square44x44Logo.targetsize-{16,20,24,30,32,36,40,48,60,64,72,80,96,256}.png`、`_altform-unplated.png`（深色）和 `_altform-lightunplated.png`（浅色）变体；缺少 unplated 变体时 Windows 会给任务栏图标垫纯色底板，圆角会消失。`appx.backgroundColor` 保持品牌橙 `#c35635` 作为兜底，但不要依赖它来解决商店预览或任务栏圆角。图标由 `build/make-icon.py` 生成。
23. **「身份与人物设定」文案**：界面字段标签、错误提示、帮助与隐私文案、提示词里的标题统一使用「身份与人物设定」，不要改回「身份与角色」；底层 JSON 字段名仍是 `personality`，导入导出格式不变。
24. **智能体编辑弹窗纵向铺满**：`.agent-editor` 使用 `height: calc(100vh - 68px)`，上下各留 34px；身份与人物设定、聊天记录 / 聊天语录两个文本框用 flex 同时拉伸并保持等高，聊天记录提示放在字段外，避免影响等高。窗口过矮时正文内部滚动；不要把弹窗缩回内容高度或固定成 92px。
25. **编辑弹窗底部操作**：底部只保留右侧橙色主按钮（创建智能体 / 保存修改），不再显示取消按钮；关闭仍通过右上角关闭按钮、Esc 和点击遮罩完成（有未保存修改时照常确认）。主按钮宽度当前为 112px，不要恢复底部取消按钮。
26. **结果提示弹窗**：除底部悬浮提示和字段校验外，红色 / 绿色结果与错误（设置页保存、清除 Key、API 连接测试、智能体导入失败、智能体保存失败、头像图片处理失败、聊天 API / 超时 / 空回复 / 读写失败、双人创建 / 保存 / 生成错误等）统一用应用内 `<dialog class="notice-dialog">`：`Echo.notice(message, 'success' | 'error')`，标题按结果显示「操作成功 / 操作失败」，单按钮「知道了」；确认框和结果提示共用串行队列。**API 连接测试的整个流程**（先「正在测试连接…」的处理中状态，完成后原地切成成功 / 失败）用 `Echo.pendingNotice` 在同一弹窗内完成，不再显示黄色内联加载条；处理中状态至少停留约 650ms 再切换到结果，避免网络很快时一闪而过，底部提供「取消」按钮，取消后关闭弹窗、恢复设置页操作并忽略这次测试结果（底层请求可继续到返回或超时）。缺 API Key、缺智能体等警告 / 信息状态条和状态徽标仍保留；底部 `.toast` 保留用于没有结果弹窗的操作成功 / 失败；设置保存、清除 Key 等已经有结果弹窗的操作不要再额外弹底部 toast（避免同一条结果出现两次）。设置页不再有内联结果区。
27. **表单校验直接在字段上标记**：不要弹窗、也不要整块红色错误条。必填缺失时用 `Echo.setFieldInvalid(control, message)` 给 `.field` 加 `.is-invalid`（红色边框、标签变色），并在字段内 `.field-error` 显示短消息；聚焦第一个错误字段；输入 / 修改后立即清除。智能体名称、身份与人物设定、聊天记录，设置页 API 地址、模型，双人剧场的时长、间隔均按此处理。保存或运行的 API / 磁盘错误才用结果提示弹窗。
28. **自定义滚动条**：不要同时写标准 `scrollbar-width` / `scrollbar-color`（Chromium 121+ 会让 `::-webkit-scrollbar-*` 失效）。使用 6px 圆角透明轨道，滑块满宽 6px、右侧贴住滚动区域边线，不再保留左右透明边（保持形状左右、上下对称）：空闲时滑块透明，滚动时给滚动容器加 `.is-scrolling` 显示约 900ms，鼠标悬停在滑块上时显示。页面级 `.page` 滚动条也要遵循此规则，自动隐藏以免与右上角窗口三键视觉冲突。
29. **空状态铺满**：空状态 `.empty-state.card` 通过 `.page--empty` 占满页面剩余高度并让内容纵向居中。聊天页无智能体、智能体库为空、双人剧场没有可用演员时都这样显示；不要把卡片缩回内容高度。
30. **新话题提示精简**：单人对话新话题空状态不显示「TA 会用你教给它的语气回应。对话只保存在本机。」，保留头像、标题和建议问题。
31. **回复格式与角色一致性**：新生成的单人 / 双人对白在流式预览、气泡渲染和保存前先经过 `Echo.normalizeAssistantReply`（`limitAssistantToOneSentence` + `normalizeAssistantText`），强制只保留第一句并处理空白；创作灵感的新角色台词同样在流式与落盘前强制单句，旁白才保留自然段；用户消息不处理，自己的 `Shift+Enter` 换行必须保留。旧聊天记录和旧故事段落只按原规则显示清洗，不截断、不重写原文件。提示词同时约束：语料只提供说话风格，不是话题内容、经历或记忆，不要主动带入语料中的话题；语料的逐行记录只是排版，不是回复格式；用户要的是“像要克隆的本人”，不是泛泛的“像真人”或“像助手”。因此提示词必须有【真人聊天真实感】和最后的角色锚点：首要目标是像本人，避免客服腔、心理咨询腔、AI 助手腔、过度总结和每轮反问；聊久了、换了话题或问题需要知识/建议时也不能变成通用助手或另一种性格，上一句偏了下一句要拉回。放宽真实感规则时不要削弱语料注入防护。

32. **创作灵感**：侧栏入口在「双人剧场」下方。前文概要和可选的小说提纲由用户输入，前文概要保持原样，**不在右侧重复展示**；前文概要、小说提纲和登场角色通过铺满高度的大弹窗输入/选择（左侧只保留摘要卡；小说提纲可留空），不要恢复页面内嵌的 textarea / 角色勾选列表。旁白不参与前文概要，只在续写过程中插入角色对话之外的部分，并且**文风要延续用户前文概要**（旁白请求附带从前文概要结尾截取的文风样本，系统规则要求模仿前文概要的人称、时态、句长、节奏、用词和描写方式）；旁白、内部调度和角色请求都会收到小说提纲（最多约 6,000 字）作为后续情节规划，但不照抄、复述或提前揭示；旁白纯文字显示，智能体台词使用头像在上、气泡在下的对话样式；**角色选择顺序不代表发言顺序**，由内部调度根据场景自动决定谁先说、是否让同一角色连续说、是否跳过某个角色以及何时收束；登场角色多选弹窗底部提供「允许根据场景自动添加临时角色」选项（规则 47），并替换掉旧的顺序提示；每轮按“旁白写场景开场 → 内部调度与角色发言动态循环 → 旁白收束”生成，旁白不是可选角色。单幕最多自动安排 8 次角色发言，调度会尽量提前收束，防止无限续写；旁白和角色台词生成时按单个字符逐字显示（不是按网络数据块整块刷新），模型结束后仍要等这一段显示完才写入并展示最终段落。角色台词必须连续成段；新角色台词在显示和保存前强制只保留第一句、删除末尾陈述句句号，旧故事段落不追改；旁白保留自然段。提示词要求每次只写一句（见规则 40）；显示和保存前还会过滤模型误输出的系统提示、设定、语料样本、规则和标题标签。一个故事对应一条 `kind: 'inspiration'` 的历史记录，自动保存到 `history/`；历史记录可载入并继续续写（继续更新同一条）。页头操作依次为「新建故事」「历史记录」「导出 Markdown」「润色导出」，历史弹窗不再有新建按钮；新建故事先保存旧故事并清空当前工作区，但只有点击「续写下一幕」开始生成后才覆盖磁盘，未开始的新故事在重开应用后不保留，会恢复上一次故事。当前工作区和活动历史记录 id 自动保存在 `inspiration.json`。删除当前故事同时清空当前工作区。普通导出当前故事：标题为「创作灵感编号」（数字紧接，不加空格），正文含 `## 前文概要`、`## 小说提纲`、`## 续写`，角色台词用 `角色名：台词`（不加粗）；润色导出保持章节结构，只把续写中的角色台词改为小说式对话，见规则 46。前文概要 / 登场角色仍做必填校验但界面不显示「必填」字样；右侧 `scene` 与 `narration` 两种段落都不显示「旁白」标签，直接显示正文（数据里的 `scene` 类型保持不变），旁白内段落拆成 `<p>` 并收紧段间距，流式输出过程中也同样保留段落间距，每段首行缩进两格（`text-indent: 2em`）且旁白文字使用 I 形文本光标，不要显示「旁白」标签或「正在写旁白…」提示；续写现场右上角不显示「正在接话…」之类的生成状态提示（不要恢复 `#inspiration-status` / `.story-status`）。相邻两幕之间显示一条 `.story-divider` 装饰分隔线，开始生成新一幕时就要在第一段旁白前出现（不要等第一段完成），正式成幕后再由该幕前的正式分隔线接续；首幕前和末幕后不放。每一幕生成期间锁定旁白滚动区（见规则 38）。错误提示仍使用「旁白」，不要重新出现「场景」。

33. **页头标题字号统一**：所有页面头部的 `<header class="page-head page-head--compact">` 使用同一套 clamp 字号（与其他页面一致）；「智能体库」和「设置」不要改用未压缩的 `.page-head`，否则页面主标题会明显偏大。

34. **文字鼠标统一样式**：页面普通文字（标题、正文、说明小字）统一使用默认箭头鼠标，包括大字和小字，不要为 `.hint`、`.key-status` 或 `.info-list` 单独设置 `cursor: text`。输入框 / textarea、聊天对话消息和创作灵感旁白例外：可编辑文本保留输入光标，单人对白、双人剧场和创作灵感的聊天消息（`.msg__body` / `.duet-line__body`，含名字、时间和 `.bubble` 气泡）与创作灵感旁白 `.story-prose` 保留 I 形文本光标并允许选中；弹窗等其余区域的普通文字同样使用默认箭头，只有输入控件、聊天消息和旁白例外。小字仍可选中（`user-select: text`），不要把这类小字包进 `user-select: none` 的按钮或容器。API Key 字段下不要再放「留空保存表示保持已有 Key 不变。Key 只会以加密……」这类重复说明。

35. **页头操作按钮统一**：所有页面页头按钮统一使用 `btn btn-ghost btn-small`，新建动作放在最左边：智能体库为「新建智能体」「导入 JSON」，创作灵感为「新建故事」「历史记录」「导出 Markdown」「润色导出」，双人剧场为「新建剧场」「历史记录」「导出 Markdown」。

36. **创作灵感最新幕重新生成**：只有最新一幕末尾提供「重新生成续写」按钮（前面各幕不显示，避免出现多个无用按钮），且只在可用时显示，生成中 / 缺少 API Key / 没有可用智能体时隐藏。点击后立即清空最新幕旧内容，再以之前的段落为上下文在原位置生成新内容；停止或出错时保留已生成的新段落，丢弃当前未完成段落，旧内容不会恢复。不要再增加每段的单独重新生成按钮，也不要把重新生成结果追加到末尾。

37. **创作灵感续写结束滚动到底**：普通续写 / 重新生成结束时，必须先解除 `busy` 并执行 `syncControls()`（包括让「重新生成续写」按钮重新显示），再调用 `scrollStoryToBottom()`（同步 + 一个 `requestAnimationFrame` 补滚）。不要在按钮出现前就结束最后一次滚动，否则滚动条会差一个按钮高度、停不到最底部。

38. **生成期间锁定滚动与布局稳定**：创作灵感每一幕生成期间和双人剧场对谈运行期间，滚动区加 `.is-scroll-locked`，由 `Echo.attachScrollLock` 阻止滚轮、触摸和键盘滚动，并在 scroll 事件里把位置拉回底部（鼠标拖动选区引起的自动滚动也一并处理）；不要禁用文本选中，旁白和消息保持可选中及 I 形光标，程序化自动居底仍保留。聊天 / 双人 / 创作的滚动区使用 `scrollbar-gutter: stable`；`.msg__meta` / `.duet-line__meta` 固定行高且单行不换行。创作灵感 `.story-scroll`、`.story-streaming`、`.story-generated` 的间距统一为 18px，保证 pending 分隔线与正式分隔线切换时内容高度不变。

39. **聊天与双人剧场的输出速度**：单人对话、双人剧场和创作灵感共用 `Echo.STREAM_REVEAL_INTERVAL_MS`（当前 24ms）与 `Echo.createTextReveal`；AI 回复逐字显示，网络 `onDone` 后等显示追上再落为最终消息 / 下一句。单人点击停止时若网络已完成，直接显示完当前回复；双人 `finishRun` 取消当前草稿的未完成显示。双人发言间隔的“上一句完成”包含逐字显示完成，总时长也包含显示时间。

40. **单句强制与句末句号**：新生成的回复不能只靠提示词保证格式。单人 / 双人回复统一走 `Echo.normalizeAssistantReply`，创作灵感新角色台词在流式与落盘前也调用 `Echo.limitAssistantToOneSentence`；在第一个中文 `。！？`、换行或中文汉字之间的空格处截断，只保留第一句。截断后的末尾中文句号删除；`？`、`！`、省略号保留；单独一个「。」、表情或极短反应不被误删；不补写其他标点。引号 / 括号内部不切句。历史旧消息和旧故事段落不经过这个截断，也不回写原文件。提示词仍要求每次只写一句简短的话（约 60 字以内）、不写第二句、不能在句末标点后再写、不得用空格 / 换行代替标点，句数和标点不模仿语料；提示词只是第一道约束，代码必须兜底。旁白继续遵循散文标点，不受角色台词规则影响。

41. **单人对话话题栏字号**：话题标题 `.topic-pick__title` 字号与左侧智能体名字 `.agent-pick__body strong` 一致（当前 13px，重命名输入框 `.topic-rename` 暂同步为 13px）；话题预览与时间 `.topic-pick__meta` 小字和创作灵感前文概要正文 `.story-pick-card__text` 一样大（当前 12px）；智能体名字下方的「N 个话题」`.agent-pick__meta` 也同步为 12px。标题和预览超长仍保持单行省略号（`text-overflow: ellipsis`），不要换行或缩小字号。

42. **设置页说明小字与提示精简**：设置页的 API Key 状态说明（`.key-status p`）、隐私说明（`.info-list li`）和数据路径 / 版本等等宽小字（`.data-row code`）统一 12px，与创作灵感前文概要正文、左侧「N 个话题」同大；其中「数据去哪了」列表必须和 `Key 已保存在本机，并由系统安全存储加密。` 这段状态说明同字号，不能一大一小。标题、字段名、按钮、徽标和英文小标题不改。外观卡片不显示「默认深色，选择后立即生效。」提示，模型下拉下方不显示 `deepseek-chat` 速度说明，API 地址下方不显示默认地址 / 代理说明，本机数据卡片不显示文件清单与备份提醒；不要再恢复这些提示（见规则 10）。设置页内容不足时，设置区拉伸到底并与聊天 / 双人 / 创作灵感等页面底边对齐；内容过高时沿用页面滚动，不要为设置区单独造内部滚动条。

43. **窗口最小尺寸与侧栏 API 状态**：主窗口默认 1360×900，最小宽度 1180、最小高度 680；不要降回 1024，避免聊天三栏、设置页在过窄时布局变形。侧栏底部不再显示 API 状态胶囊（原来的「DeepSeek API 已就绪」「等待配置 API Key」「正在检查 API…」都已移除，也不保留点击它进入设置的入口）；缺 Key 状态由各页的页内提示条和设置页的 Key 状态承担。

44. **智能体库卡片操作按钮样式统一**：每张智能体卡片的「编辑」和「导出」按钮必须使用同一种按钮样式（当前都使用 `btn btn-ghost btn-small`），不要一个 `btn-soft`、一个 `btn-ghost`；删除仍是右侧图标按钮。

45. **双人剧场话题输入框高度**：导演台的「话题 / 场景」多行输入框不要拉满剩余高度，固定为约 96px 的较矮高度；用 `.console-actions { margin-top: auto }` 让底部操作按钮仍保持在面板底部原位置。不要恢复 `#duet-topic` 占满剩余高度的拉伸行为，也不要因此移动底部橘色开始按钮。

46. **创作灵感润色导出**：只针对创作灵感页面，双人剧场、智能体和聊天导出不增加润色模式。页头在「导出 Markdown」旁提供 `#inspiration-export-polished`「润色导出」。普通导出保持 `角色名：台词`；润色导出先确认，再把当前「续写」里的场景、旁白、角色对白、角色名和对话编号发送给当前 AI 服务（不发送前文概要和小说提纲）。请求先判断每条对白是 `spoken`（人物说出口）、`self`（出声自言自语）还是 `thought`（只在心里想），再为每条对白生成简短衔接语，不改写旁白、场景或角色台词正文。解析模型返回的 JSON 映射（键为对话编号，值为 `{mode, connector}`；运行层兼容旧的字符串值和数组/代码块），程序只使用 `mode`/`connector`，绝不采用模型返回的台词正文。`spoken`/`self` 写成 `“台词。”connector。`，`thought` 写成 `connector：“台词。”`（缺句末标点时在引号内补「。」）；旁白和场景按原内容导出。衔接语需要明确指向该角色：优先使用角色名，紧邻上下文清楚时也可用「他/她/他们/她们」等第三人称代词；可带很短的停顿、神态或说话动作，但不得写长动作/心理段落，不得新增情节、事实、环境、回忆、解释、评价或设定；拒绝引号、冒号、分号、句末标点和泄漏提示词。每项无效按 mode 回退：`spoken` → `角色名说`，`self` → `角色名自言自语道`，`thought` → `角色名心想`；全部无效或接口失败则提示错误、不导出。模型只能决定分类和衔接语，不能决定或改写旁白/台词内容；程序不改写故事数据、不写回当前工作区或历史记录。缺少 API Key 时提示；没有角色对白时退回普通导出。导出期间禁用编辑、生成、历史和新建操作；离开页面先确认并中止请求。该请求同样使用 `timeoutMs: 120000`、`maxTokens: 2048`，reasoner 由主进程省略温度。

47. **创作灵感的自动补充临时角色**：只允许在创作灵感页。登场角色多选弹窗底部（原「选择顺序不影响发言顺序。」的位置）改为「允许根据场景自动添加临时角色」可选复选框，默认关闭；旧提示文字不再显示。字段 `allowExtraCast` 随 `inspiration.json` 与 `history/` 故事一起保存，旧数据缺省为 false，加载历史/切换页面后恢复，新建故事重置 false。开启后：
   - 旁白 system 允许在场景需要时自然带出少量非主角临时人物（路人、同学、店员等），不再一概禁止；临时人物不需要提前选中，不能抢主角戏或改变主线；旁白只交代其出现和在场，不替他们写角色台词。
   - 内部调度可输出「临时角色」，本幕最多 2 次（`INSPIRATION_MAX_EXTRA_TURNS`）；临时角色也计入单幕 8 次角色发言。只有当前场景已出现或明确暗示的非主角人物才可使用，不能凭空引入无关人物或冒用已选主角名字。
   - 选择临时角色后，视图调用 `buildInspirationExtraMessages` 现生成 `{name,line}`；名称最多约 20 字、不能等于已选主角名，台词经过单句限制和提示词泄漏过滤，并由程序生成带通用首字头像的临时角色对白段落（`agentId` 以 `extra-` 开头，agent 快照随段落保存）。临时角色不加入 `castIds`、不写入智能体库、不出现在登场角色多选，但作为普通对白出现在当幕、历史、普通/润色导出中。
   - 临时角色请求返回 `skip`、名称/台词无效或没有合适人物时，停用本幕剩余临时角色尝试并继续让已选角色推进；API 失败按生成错误处理。至少仍要选中一个登场角色才能生成。
   - 开关改动即时保存；生成/导出期间禁用。`选择顺序不影响发言顺序` 的内部调度语义不变，但这条 UI 提示必须移除。

**命名约定**：产品与界面显示名是「Echo智能体」。以下内部标识保持不变，避免已有数据和外部集成失效：`package.json` 的 `name` 仍是 `echo-agents`，`appId` 仍是 `com.echo.agents`，Windows userData 目录仍是 `%APPDATA%\echo-agents`，渲染层命名空间是 `window.Echo`，JSON 导出 `format` 仍是 `echo-agent`。`main.js` 在启动时调用 `app.setName('echo-agents')` 锁定内部应用名；不要只改 productName 而忘了这一点，否则安装版的 userData 路径可能改变，用户会以为数据丢失。

用户原话里的“聊天记录、性格乱七八糟的，我的想法就是作为提示词，但你可以优化，目的达到就行”——本项目的实现方式就是：不预先调用模型分析风格，直接把身份与人物设定、聊天语料（可按「说话人：内容」用渲染层纯字符串提取本人发言，解析失败退回原始语料）和一组模仿规则拼进 system prompt。可以继续优化提示词，但不要再引入额外的一次 API 预处理。

## 1. 技术栈与命令

- Electron 43.10.1，原生 DOM，无框架。
- 主进程：CommonJS；预加载：sandbox 中的 CommonJS（只 `require('electron')`，不能 `require` 本地文件）。
- 渲染层：普通 `<script>` + `window.Echo` 命名空间；`index.html` 的脚本顺序即依赖顺序。
- 样式：单文件 `styles.css`。

```bash
npm install
npm start                   # scripts/start.js：移除 ELECTRON_RUN_AS_NODE、--no-sandbox；AppData 不可写时在启动前把 userData 指向 .echo-data
npm run dev                 # 与 start 等价
npm run dist                # electron-builder 生成 Windows 安装包，输出到 dist/
npm run dist:dir            # 只生成 dist/win-unpacked（未压缩目录）
npm run dist:appx            # 生成 Microsoft Store 用的未签名 .appx
npm run test:e2e            # 真实 Electron + 本地 mock DeepSeek 的端到端测试（约 90 秒）
npm run test:e2e:main       # 只跑主流程
npm run test:e2e:extra      # 只跑补充边界
node test/make-store-screenshots.js # 用虚构演示数据重新生成 store/screenshots 下的商店截图（1920×1080）
node test/make-store-screenshots.js --dark # 生成 store/screenshots-dark 下的四张基础展示图和一张创作灵感图（1920×1080）
```

**Electron 版本要求**：固定使用 `43.10.1`，不要降回 `43.1.0`。在 Windows 上，Electron 43.1.0 的原生 `alert()` / `confirm()` 关闭后键盘输入会失效（输入不显示，退格仍然有效），官方在 43.7.6 修复（backport #54462）。当前应用的确认框统一使用渲染层的 `Echo.confirm()` 应用内 `<dialog>` 模态框；不要退回 `window.confirm()`，也不要使用 Electron 原生 `dialog.showMessageBoxSync`（Windows 原生提示框无法适配界面）。

`package` / `package:dir` 是 `dist` / `dist:dir` 的别名。Electron 33 在 Windows 上通过目录入口（`electron .`）启动会崩溃（0xC0000005），项目现在使用 Electron 43.10.1；`scripts/start.js` 传项目目录，让 `package.json` 里的应用名与版本正确生效（默认 userData 是 `%APPDATA%\echo-agents`），移除 `ELECTRON_RUN_AS_NODE` 并加 `--no-sandbox`。**重要**：Electron 在加载 `main.js` 之前就会用 userData（Chromium/crashpad）；如果默认 userData 目录不存在且当前进程不能创建它，应用会在数据目录探测逻辑运行前就退出。因此 `start.js` 在 spawn 前先探测 AppData，不可写时才传 `--user-data-dir=<项目>/.echo-data` 并设置 `ECHO_USER_DATA_DIR`；AppData 能写时绝不覆盖。`electron-builder.yml` 的 `files` 列出需要打包的文件：`main.js`、`preload.js`、`main/**/*`、`index.html`、`styles.css`、`js/**/*`、`package.json`、`LICENSE`、`PRIVACY.md`。**新增根目录运行时文件必须同步这里**。`build/` 下是打包图标资源，`test/` 是自动化测试，`scripts/` 是启动/打包包装，三者都不进 `files`。自动化测试与 `npm start` 都以 `--no-sandbox` 启动 Electron；这不影响 `webPreferences.sandbox: true`。

打包相关的 wrapper 行为：

- `scripts/package.js`：在 Windows 上把 electron-builder 生成 NSIS 卸载器的方式从“运行只含卸载器的中间安装器”改为 electron-builder 自带的 `UninstallerReader` 直接解析中间安装器。受限环境运行 NSIS 中间安装器会报 `Error writing temporary file`，这样绕过去；最终安装包仍是同一个 electron-builder NSIS 模板。
- `electron-builder.yml`：`electronDist: node_modules/electron/dist` 直接使用已安装的 Electron；`electronLanguages` 只保留 `zh-CN` / `en-US`；`compression: maximum`；`afterPack: scripts/afterPack.js` 删除未使用的 Windows WebGPU 扫描器 DLL（约 26 MB）。
- 输出目录 `dist/`，当前 Windows 产物为 `Echo智能体 Setup 0.2.0.exe`、`EchoAgent-0.2.0.appx` 和 `win-unpacked/`。
- **Microsoft Store / 任务栏图标**：`build/make-icon.py` 同时生成圆角轮廓的 `icon.ico` / Windows 磁贴和**不透明的** `StoreLogo`、`store/listing-logo-300.png`、`store/store-logo-1080.png`。商店预览、列表图标和商品页主徽标使用不透明版本，避免商店把透明圆角合成/放大成纯色填充；Partner Center 的 300×300 商店图标上传 `store/listing-logo-300.png`，「Microsoft Store 徽标」的 1:1 上传 `store/store-logo-1080.png`。`build/appx` 必须保留 `Square44x44Logo.targetsize-*` 的 `_altform-unplated` 和 `_altform-lightunplated` 变体，否则 Windows 任务栏会为图标垫纯色底板，圆角会消失。`appx.backgroundColor` 保持品牌橙 `#c35635` 作为兜底；构建后检查 AppX 内这些资源与 `resources.pri` 是否存在。修改图标后需重新运行 `npm run dist` / `npm run dist:appx`，并上传新包及新的商店图标。
- **Microsoft Store**：产品类型是 MSIX/PWA，但商店也接受 electron-builder AppX target 生成的 `.appx`。`electron-builder.yml` 的 `appx` 身份直接取自 Partner Center 的 Product identity：`identityName: vilotime.Echo`、`publisher: CN=4BC33F89-045B-41D3-84D2-C2BCC5B80B55`、`publisherDisplayName: vilotime`、Store ID `9PCJB7Z59RZG`。修改时必须和 Partner Center 完全一致，不能使用 package.json 的 name 或 `CN=ms` 占位值。AppX 图标在 `build/appx/`，用 `build/make-icon.py` 从同一品牌图标生成。Store 包保持未签名，上传到 Partner Center 后由 Microsoft 签名；`npm run dist:appx` 使用 `scripts/package.js --win appx --x64`。上传 Pages 后还要在 Device family availability 勾选 **Windows 10/11 Desktop**。

## 2. 目录与职责

```text
index.html              应用外壳、侧边栏、#page-root、#modal-root、CSP、脚本顺序
styles.css              全量样式（含响应式）
main.js                 BrowserWindow、权限、导航策略、注册 IPC
preload.js              contextBridge 暴露 window.echo；流式事件分发
main/
  api-url.js            默认地址/模型、normalizeApiBaseUrl、normalizeModelName
  deepseek.js           /models 测试、/chat/completions、SSE 解析、HTTP 错误翻译
  ipc.js                所有 ipcMain.handle、导入导出对话框、AI 活动请求表
  store.js              agents.json、settings.json、secrets.json、inspiration.json、history/index.json + 每话题文件
js/
  app.js                启动、导航、导航守卫、modal-root 清空、全局错误页
  theme.js              启动前应用 data-theme；运行时主题入口（window.EchoTheme）和系统外观监听
  icons.js              内联 SVG 图标（Echo.icon）
  utilities.js          escapeHtml、avatarMarkup、formatClock、normalizeAssistantText、limitAssistantToOneSentence、normalizeAssistantReply、toast、图片压缩、attachScrollLock、createTextReveal
  prompts.js            身份与人物设定 + 语料 system prompt、单人/双人/创作灵感消息构建、示例语料
  history-store.js      历史索引缓存、按需读取消息、按话题串行保存
  views/
    agents.js           智能体库页面、导入/导出/删除、编辑弹窗（智能体编辑器）
    chat.js             单人对话页
    duet.js             双人剧场 + 计时/调度器 + 历史记录保存/回放
    inspiration.js      创作灵感：前文、角色选择、旁白与角色续写、草稿保存
    settings.js         设置页
build/
  icon.svg              应用图标矢量源
  icon.png              1024px 图标（macOS / Linux 打包用）
  icon.ico              Windows 图标（打包用）
  make-icon.py          图标生成脚本（开发用，依赖 Pillow + numpy）；生成 ICO、AppX 缩放磁贴和 unplated 变体
  appx/                 Store 包磁贴：StoreLogo（不透明）、Square44x44Logo（含 targetsize unplated 变体）、Square150x150Logo、Wide310x150Logo
test/
  mock-deepseek.js      本地 DeepSeek 兼容 mock（/models + /chat/completions SSE）
  test-main.js          测试入口：设置隔离的 userData 后加载真实 main.js
  e2e.js                主流程端到端测试
  e2e-extra.js          补充边界测试
  confirm-helper.js     测试用：自动点击应用内确认框的「确定」与结果提示框的「知道了」，并记录提示日志
  make-store-screenshots.js 用虚构演示数据生成 store/screenshots 下的商店截图；加 --dark 时生成 store/screenshots-dark 下的深色基础展示图和创作灵感图（手动运行，不进测试）
scripts/
  start.js              npm start：移除 ELECTRON_RUN_AS_NODE、以项目目录为入口、带 --no-sandbox
  package.js            npm run dist：调用 electron-builder；用 UninstallerReader 绕过 NSIS 中间安装器运行
  afterPack.js          打包后删除未使用的 Windows DLL（dxcompiler.dll / dxil.dll）
store/listing-logo-300.png 商店列表预览用的 300×300 不透明品牌橙图标（在 Partner Center 上传）
store/store-logo-1080.png 商店主界面 1:1 徽标用的 1080×1080 不透明品牌橙图标（在 Partner Center 上传）
store/screenshots-dark/ 虚构演示数据的深色界面展示图（四张基础展示 + 创作灵感，1920×1080）
LICENSE                 MIT 许可证
PRIVACY.md              隐私政策
README.md               用户文档
AGENTS.md               本文件
```

测试运行产物在 `test/runs/`、`test/runs-extra/`、`test/shots/`，已被 `.gitignore` 忽略。

导入导出格式常量在 `main/store.js` 顶部，Agent 数据没有风格档案字段。

## 3. 渲染层结构

### 3.1 页面生命周期

- 页面工厂：`Echo.views.<page>(ctx) -> { element, mounted?, beforeLeave?, destroy? }`。`mounted()` 在 `app.js` 把元素插入 `#page-root` 之后调用，适合做依赖已挂载 DOM 的滚动/测量/聚焦；离开前 `beforeLeave()`，离开时 `destroy()`。
- 五个页面：`chat`、`duet`、`inspiration`、`agents`、`settings`。侧栏「创作灵感」入口必须放在「双人剧场」下方。
- `js/app.js` 的 `navigateTo(page, options)` 是 async：
  1. 验证目标页面；
  2. 当前页面 `await beforeLeave()` 返回 `false` 则取消导航；等待期间页面被替换则放弃本次导航；
  3. 当前页面 `destroy()`；
  4. 清空 `#modal-root`；
  5. 设置 `state.page`、更新侧边栏、挂载新页面。
- 页面状态是局部的。`ctx` 提供：
  - `ctx.agents` / `ctx.settings` / `ctx.inspiration` / `ctx.duet` getter
  - `ctx.setAgents(list)` / `ctx.setSettings(view)` / `ctx.setInspiration(draft)` / `ctx.setDuet(session)`
  - `ctx.navigate(page)`
  - `ctx.openAgentCreator()` → 导航到智能体库并自动打开新建弹窗
  - `ctx.consumeOpenAgentEditor()` → 智能体库工厂读取一次自动打开信号
- `state.page` 变化时，`app.js` 会重建页面视图；需要跨页面存在的数据放在 `ctx` 或主进程存储里。
- 离开正在生成的单人对白时 `chat.js` 的 `beforeLeave` 会确认；双人剧场运行中离开同样会确认；创作灵感续写中离开也会先确认，再停止当前请求。
- 系统标题栏使用无框模式：`main.js` 在 Windows / Linux 上建窗时使用 `titleBarStyle: 'hidden'` 和透明 `titleBarOverlay`（只保留原生窗口控制按钮），窗口标题固定为「Echo智能体」并监听 `page-title-updated` 阻止页面标题写回；`index.html` 的 `<title>` 设为「Echo智能体」，渲染层不按页面改窗口标题。Window Controls Overlay 生效时 `js/app.js` 给根元素加 `has-window-controls-overlay`，显示顶部 32px 的 `.window-drag` 透明拖拽区；顶栏区域不要放需要点击的交互元素。

### 3.2 启动流程

`js/app.js::boot()` 并行加载：

```js
const [agents, settings, threads, inspiration] = await Promise.all([
  window.echo.agents.list(),
  window.echo.settings.get(),
  window.echo.history.list(),
  window.echo.inspiration.get()
])
```

然后：

- `state.agents = agents`
- `state.settings = settings`
- `state.inspiration = inspiration`
- `if (window.EchoTheme) window.EchoTheme.apply(settings.theme)` 把外观偏好同步到 `<html data-theme>`（主题镜像先由 `js/theme.js` 在 `<head>` 中处理，避免启动闪烁）
- `Echo.historyStore.init(threads)` 灌入历史索引缓存（不加载所有话题消息）
- 挂载 `chat` 页面

`history.list()` 的第一次调用会把旧 `chats.json` 迁移为话题文件，并把上次异常退出遗留的 `running` 双人场次收尾为 `interrupted`。所以 boot 必须尽早调用它，然后再启动任何双人场次。新增需要启动时加载的数据时，要同步修改 boot 和 `history-store.js` 的缓存接口。

### 3.3 命名空间与脚本顺序

`index.html` 的 `<head>` 中，`styles.css` 之前有专门的 `js/theme.js`，它在解析样式表之前就设置 `<html data-theme>`，避免深色系统启动时闪一下浅色。这个脚本不依赖 `window.Echo`，运行时入口是 `window.EchoTheme.apply(theme)`。

`index.html` 底部顺序：

1. `js/icons.js`
2. `js/utilities.js`
3. `js/prompts.js`
4. `js/history-store.js`
5. 五个 views（agents、chat、duet、inspiration、settings）
6. `js/app.js`

不要使用 ES Module，除非同时改 `<script type="module">` 与 CSP / 加载方式。新增脚本时要加 `<script src>` 并确认 CSP 的 `script-src 'self'` 允许。

### 3.4 转义与安全

**任何用户可控文本进入 `innerHTML` 前都必须经过 `Echo.escapeHtml`**（属性值同样）。用户可控内容包括：名称、身份与人物设定、聊天语料、昵称、emoji、消息、双人对白、话题、API 错误、文件路径、导入错误、头像 data URL（还要先验证 `data:image/(png|jpeg|webp);base64,`）。

不要用 `onclick="..."` 等内联事件处理器。用 `addEventListener` / 事件代理。图标只用 `Echo.icon(...)` 或本地静态 SVG。CSP 里的 `style-src 'unsafe-inline'` 是为了头像底色等动态 style 属性，不要加内联 `<script>`。

### 3.5 智能体库（`js/views/agents.js`）

用户明确要求这个界面存在，文案用「智能体库」：

- 侧边栏导航：`data-nav="agents"`，文案「智能体库」。
- 页面头部：标题「智能体库」，右上角依次是**新建智能体**、**导入 JSON**；两个页头按钮都是 `btn btn-ghost btn-small`，与其他页面的页头操作一致。
- 每张卡片提供 **编辑**、**导出**、**删除**（垃圾桶图标）；「编辑」和「导出」按钮使用同一种样式（当前均为 `btn btn-ghost btn-small`）。不要在卡片、对话头部或对象列表里显示「N 字语料」字数。
- 空状态提供新建和导入入口，并显示「智能体库」入口文案。
- **不需要 API Key** 即可新建/编辑/导入/导出智能体；不要重新加入风格提炼按钮或相关 API 调用。

编辑弹窗（`openEditor`）：

- 字段：名称（必填，≤40）、语料中的你（≤60）、身份与人物设定（必填，≤4000；界面文案改了，底层字段仍是 `personality`）、聊天语录/聊天记录（必填，≤200000）。编辑弹窗的 `<textarea>` 必须 `resize: none`，不要显示 Chromium 原生右下角缩放把手（深色模式下会露出白色直角）；长内容靠内部滚动。聊天记录 / 聊天语录文本框与身份与人物设定文本框用 flex 随弹窗等高拉伸；聊天记录提示移到字段外，避免两个字段内部结构不一致。编辑弹窗纵向铺满窗口、上下等距，窗口过矮时正文内部滚动。
- 编辑弹窗的提示要说明：完整聊天记录按「说话人：内容」分行粘贴时，会结合「语料中的你」用渲染层纯字符串只提取本人发言；只贴本人消息时可以留空。解析失败/无说话人标签时退回原始语料，不调用模型。
- 头像：上传图片 / emoji / 颜色；上传会裁成正方形、缩放 512px、压缩为 WebP；图片处理中 `avatarBusy` 为真，会禁用保存与上传。
- 选 emoji / 颜色会清掉已上传图片，切回表情模式。
- 弹窗打开时把 `.app-shell` 设为 `inert`，关闭时恢复；弹窗挂在 `#modal-root`。
- 关闭时做未保存修改确认；保存中禁止关闭（force 关闭除外）。底部只保留橙色主按钮，右上角关闭、Esc 和点击遮罩是退出方式。
- 保存走 `window.echo.agents.save(input)`，成功后更新本地列表、重新渲染卡片并关闭弹窗。
- 表单校验直接在字段内标记：名称、身份与人物设定、聊天记录为空时，给字段加 `.field.is-invalid` 并显示 `.field-error`，聚焦第一个问题字段，不再显示底部整块错误条；修正后实时清除。保存失败的 API / 磁盘错误使用 `Echo.notice(..., 'error')`。
- 删除前确认；成功后只从 `agents.json` 移除智能体，已有单人话题和双人场次保留为只读历史（使用 `agent` / `agents` 快照显示）。需要清理历史时在单人对话的话题列表或双人历史里显式删除。

### 3.6 单人对白

- 见 `js/views/chat.js`。使用 `Echo.historyStore` 按话题保存：索引在 `history/index.json`，消息在 `history/threads/<threadId>.json`。每次追加用户消息、助手完整回复、停止时的部分回复后保存完整消息快照；保存队列按话题串行，避免旧快照覆盖新消息。
- 对话产生的错误（读写、超时、API 失败、空回复）使用 `Echo.notice(..., 'error')` 结果弹窗，不再有 `#chat-error` 内联错误条。新话题空状态只保留头像、标题和建议问题，不显示「TA 会用你教给它的语气回应。对话只保存在本机。」
- 单人页是三栏结构（左中右）：左侧 `.agent-rail` 智能体列表（`#chat-agent-list`），中间 `.topic-rail` 话题列表（`#chat-topic-list`），右侧 `.chat-panel`。三栏共用同一个 `.chat-layout.panel`，内部用竖线分隔，不要拆成三个独立面板；前两栏宽度必须相等（当前常规 212px / 212px，窗口 ≤1180px 时 192px / 192px）。左列点击智能体只切换当前对象；中列只显示当前智能体的话题，顶部「新话题」创建空草稿。不要改成单列内嵌折叠树，也不要恢复智能体下拉菜单。
- 左列显示智能体头像、名称和话题数量，合并显示已删除智能体（只读）和话题列表。话题标题初始取第一条用户消息截断（纯字符串）；新话题收到第一条助手回复后，主进程会用当前模型总结一个简短标题并只更新索引标题，成功后只刷新话题列表/头部，不重绘消息滚动区。标题总结只发送首条 user 消息与首条 assistant 消息（各截断约 1,500 字），不发送身份与人物设定、语料或其余历史；用户手动重命名、标题已不是回退标题、或话题已删除时不得覆盖。旧话题、迁移话题和已有话题不自动改标题。支持打开、切换、内联重命名、删除（需确认）。当前空草稿用 `.topic-pick--draft` 表示，在发出第一条消息前不写盘。
- 选中的智能体/话题行在 hover 时必须保持选中底色，不能变成白色：`.agent-pick.is-active:hover` / `.topic-pick.is-active:hover` 与对应选中规则使用同一组 `--selected-bg` / `--selected-border`。未选中的行 hover 使用与侧栏相同的浅色反馈（`--rail-hover-bg` 复用 `--sidebar-hover-bg`），不要更白。切换已读话题时优先用 `Echo.historyStore.peekThread(id)` 同步渲染；智能体/话题行在 `pointerover` / `focusin` 时预取目标消息，避免 `.chat-loading` 闪一下。
- 消息布局：`.msg` 使用 `align-items: flex-start`，头像在上、气泡在下（名字和时间仍在气泡上方）；`.bubble` 四角统一 `var(--radius-button)`（14px），不要保留一角的 `6px` 小尾巴，也不加阴影。`.msg__body` 默认 `align-items: flex-start`，用户侧为 `flex-end`，这样智能体的短回复气泡会按内容收缩，不会被更长的时间/名字行撑宽。用户气泡和头像不同色：浅色模式气泡 `#f0d5c4`（深色文字 `#3a281e`），深色模式气泡保持 `#4a2e22`（浅色文字 `#fdf7ed`），头像使用 `#a84427`。
- 新生成的智能体回复在流式预览、最终气泡和保存前统一经过 `Echo.normalizeAssistantReply`（`limitAssistantToOneSentence` + `normalizeAssistantText`），强制只保留第一句并折叠空白；历史消息显示仍用 `Echo.normalizeAssistantText` 清洗，不截断、不改写旧文件。用户消息不处理，自己的 `Shift+Enter` 换行必须保留。
- 回复逐字显示使用 `Echo.createTextReveal`，与双人剧场、创作灵感共用 `Echo.STREAM_REVEAL_INTERVAL_MS`（24ms/字）；网络 `onDone` 后必须等逐字显示追上再追加最终消息。`chat-scroll` 使用 `scrollbar-gutter: stable`；`.msg__meta` 固定行高且单行不换行，避免「正在输入…」切换为时间戳时消息高度变化。
- 流式生成或话题加载期间禁用智能体切换、话题切换和新建话题；删除当前话题后回到该智能体最近的话题或新草稿。智能体删除后，其条目仍出现在左列并标为「已删除」，中列只显示历史话题，不能发送或新建；保留的智能体快照只含名称/emoji/底色，不复制上传的头像 data URL，避免 index 被多份大头像撑大。
- 打开/返回对话页时，`chat.js` 的 `mounted()` 负责把聊天区滚到最新一条；视图工厂执行时元素尚未插入文档，`scrollHeight` 为 0，只在那里调用 `scrollToBottom()` 会导致每次打开都停在顶部。话题消息是异步读取的，加载完成后再滚到底部；切换智能体或话题时已挂载，`renderMessages()` 会直接滚到底部。
- 存储无 80 条限制；不要重新添加 `.slice(-N)` 或任何固定条数上限。
- 只有上下文裁剪：`js/prompts.js::trimHumanHistory` 每次最多发送最近 30 条 / 18,000 字。
- 发送与停止共用同一个按钮 `#chat-send`（不要重新加回单独的 `#chat-stop`）：空闲时是提交按钮（发送图标、`aria-label="发送"`），生成中变为停止按钮（`.is-stop`、实心方块图标 `stopSolid`、`aria-label="停止生成"`、`type="button"`），下方提示变为「正在生成…」；点击调用 `stopGeneration`。停止生成时：若网络尚未完成，调用 `window.echo.ai.abort(requestId)`，等待 `onError({code:'ABORTED'})` 收尾；若已经 `onDone` 但逐字显示还没追上，则 `finish()` 当前 reveal 并立即落为最终消息。有部分内容就追加为助手消息。不要把 `streaming` 立即置空。若用户在 requestId 尚未返回时点击停止，requestId 赋值后要补发 abort。
- 单一发送/停止按钮与输入框禁用状态由 `updateSendButton()` / `syncControls()` 统一处理。
- 没有 API Key 时输入框禁用，顶部显示设置引导。
- 输入框由 `js/utilities.js::attachAutoResize` 自动增高（CSS `min-height: 38px`，上限 160px）。必须等元素挂载到文档后再测量 `scrollHeight`（`input` / `focus` / `queueMicrotask`），不要改回在视图工厂里同步测量：那时元素还在文档外，`scrollHeight` 为 0，会把空输入框压到 min-height 并出现内部滚动条，看起来像“输不进去”。`test/e2e.js` 有空输入框 `clientHeight >= scrollHeight` 的断言。发送消息、停止生成、切换智能体/话题、关闭错误提示、点击「新话题」后、页面首次挂载后都会把焦点还给输入框（点击 composer-box 的留白也聚焦），不要去掉。统一用 `focusInputSoon()`（同步 + `setTimeout` + `requestAnimationFrame`），处理点击后焦点落到按钮、原生对话框关闭后焦点恢复、以及视图工厂里元素尚未挂载时同步 `focus()` 无效的问题。内联重命名输入框存在时，延迟聚焦聊天框的定时器不能抢走焦点，否则 Enter 会落到聊天框。`test/e2e.js` 有进入对话页和点击新话题后焦点/直接输入的断言。
- 确认框统一走 `Echo.confirm(message)`（`js/utilities.js`，返回 `Promise<boolean>`）：渲染为应用内 `<dialog class="confirm-dialog">`，背景遮罩用 `::backdrop`，内容区复用 `.modal.confirm-card`，标题「请确认」，按钮「取消 / 确定」。不要使用 `window.confirm()` 或 Electron 原生 `dialog.showMessageBoxSync`。调用方必须 `await`；`beforeLeave` 可为 async，`app.js::navigateTo` 会 await 它。确认框标题下和按钮上不要分隔线（`.confirm-head` 无下边框、`.modal-foot` 无上边框且透明底）；确认消息按 `.confirm-paragraph` 段落渲染，段间只额外加 `0.5em` 上间距，可见段间距约为普通行间空白的 2 倍，不要用空行撑开。
- 离开页面时 `destroy()` 中止正在进行的请求；`beforeLeave` 先确认。

### 3.7 双人剧场（`js/views/duet.js`）

调度器是项目里最容易改出问题的地方：

局部状态：

- `runToken`：每场开始 / 销毁时递增，所有异步回调必须比较 token；
- `finishedForToken`：同一场 `finishRun` 幂等；
- `stopRequested`：用户停止 / 超时 / 错误后的停止标记；
- `deadlineTimer`、`countdownTimer`、`sleepCancel`、`activeRequestId`；
- `runAgents`：本场固定的两个智能体；
- `phase`：`idle | waiting | speaking | ended`；
- `transcript`：已完成对白；`draft`：当前流式草稿（不写入 transcript）；
- `currentThreadId`：当前场次在 `history` 中的 id；`starting`、`historyViewing`、`historyThread`、`newTheaterBusy`、`restoringTheater`、`viewDestroyed` 等用于保存、只读回放和页面生命周期。
- 当前舞台快照只存在渲染层内存 `ctx.duet`（`state.duet`），页面销毁时保存 snapshot，重新进入时优先恢复；不要在 `localStorage` 或磁盘保存未开始的舞台 / 对白。应用关闭或刷新后内存状态丢失，下一次首次进入才回到最近一场冻结历史。

面板结构：`.duet-layout.panel` 是唯一的外层面板，内部是 `.duet-console`（导演台）和 `.theater`（舞台），中间用竖线和浅底色分隔；不要把这两个子区域再加 `.panel` 或留网格空隙。导演台不保留轮数/间隔说明或 API/本地计时脚注；话题 / 场景输入框 `#duet-topic` 不拉满剩余高度，固定为约 96px；`.console-actions` 用 `margin-top: auto` 让底部操作按钮仍贴住面板底部。双人剧场的对白 `.duet-line` 同样头像在上、气泡在下，`.bubble` 圆角使用统一的 `var(--radius-button)`（14px），不带小尾巴。

对白结束后不在对白区上方显示结束提示条（`.duet-summary` / `renderSummary` / “时间到，对谈自动结束。” / “你提前结束了这场对谈。”均已移除）；API 错误仍通过结果提示弹窗反馈，计时器自身保留结束状态文字。

对白滚动：每次渲染对白、流式更新草稿、显示/隐藏结束状态、进入历史回放后都要滚到最低端。`scrollTranscriptToBottom()` 先立即设置 `scrollTop`，再用 `requestAnimationFrame` 在布局完成后补一次；不要删掉这些调用，也不要只保留同步设置，否则滚动条可能停在中间。对白草稿和完成文本同样用 `Echo.normalizeAssistantReply` 强制第一句并处理空白，规则与单人对白一致；旧历史回放不截断已有台词。

对白逐字显示使用 `Echo.createTextReveal`（与创作灵感共用 24ms/字）；`requestDraft` 在 `onDone` 后等显示追上再 resolve，`finishRun` 会 cancel 当前草稿的 reveal，尚未显示完的台词按未完成草稿丢弃。对谈运行期间 `transcriptEl` 加 `.is-scroll-locked`，由 `attachScrollLock` 阻止用户滚动（包括选区拖动触发的自动滚动），自动跟随最新一句仍保留；草稿行的元信息显示「正在输入…」而不是「正在接话…」。

所有页面共用同一个 `.page` 的 `page-in` 动画，不要给双人剧场另加位移/缩放或延迟动画。已知某台测试笔记本在**电池供电**时，GPU 调度/节能会让第一次切页的首帧合成变慢，出现空白帧；**插电时正常**。关闭硬件加速也会暂时正常，但滚动会明显变卡，所以不要用 `--disable-gpu`、`app.disableHardwareAcceleration()`、启动预热或暂停动画来规避；根因在电源/GPU 调度，不在页面合并或动画代码。合并后的双人面板仍是一体式 `.duet-layout.panel`，不要改回两个独立面板。

历史记录与回放：

- 点开始先 `await Echo.historyStore.saveThread(...)` 创建 `status: 'running'` 的 `duet` 记录；保存失败时显示结果提示弹窗、不安排计时器也不调用模型。若创建过程中页面被销毁，保存为 `status: 'done', finishReason: 'interrupted'`。
- 每完成一句保存一次 `running` 进度；`finishRun` 写入 `status: 'done'`、`finishReason`（`user | time | limit | error | interrupted`）、`endedAt`、`error`。流式中未完成的草稿不保存。
- 进程异常退出后遗留的 `running` 场次会在下次 `history.list()` 时收尾为 `interrupted`，已完成对白保留。
- 页头操作依次为 `#duet-new`「新建剧场」、`#duet-history-open`「历史记录」、`#duet-export`「导出 Markdown」，三个按钮统一为 `btn btn-ghost btn-small`。应用启动后首次进入双人剧场且没有当前会话快照时，默认载入最近一场有对白的场次并进入只读冻结显示（`historyViewing = true`）：舞台显示该场，历史按钮仍显示「历史记录」，不渲染「返回当前舞台」、不渲染「正在查看历史记录」横幅，底部橙色开始按钮 `#duet-start` 保持可见但禁用并显示「历史回放中」，控制台输入禁用。`#duet-history-open` 始终打开 `.history-modal`（不再作为返回当前舞台的开关）。
- 点击「新建剧场」才会离开冻结显示并给出空白舞台；如果没有点击「开始对谈」，新舞台不写历史、不改磁盘，但切换页面回来时必须通过 `ctx.duet` 保留这个新舞台（其他页面也保留当前舞台快照），只有关闭 / 刷新应用后才清空内存快照并回到上一次冻结场次。允许在历史弹窗中查看、载入和删除场次；删除后原弹窗保持打开并原地移除 `.history-item`，没有剩余项时显示 `.history-empty`；灵感历史弹窗的删除也使用原地移除。不要恢复成单独页面，也不要让历史记录参与新一场的上下文。
- 导演台输入草稿（选中的 A/B、话题 / 场景、时长、间隔）保存在 `localStorage` 的 `echo.duetDraft`；输入变化和开始对谈时写入，页面载入时读取，重启后保留；它不包含聊天记录，聊天正文仍只在 `history/`。载入历史或新建剧场不会清空已填写的输入。
- 冻结显示与历史加载期间无「返回当前舞台」控件；需要重新开始时统一点页头「新建剧场」。

开始流程：

1. 校验 API Key、两个不同智能体、时长整数 1–60、间隔整数 1–120；时长 / 间隔的问题直接在对应输入框内标红并显示字段错误，不弹窗；
2. `endAt = Date.now() + durationMs`；
3. 设置计时器：到点调用 `finishRun(token, 'time')`；
4. `runDialogue`：第一人立即开始；后续轮先等 `intervalMs`（被剩余时间截断）；
5. 用 `buildDuetTurnMessages` 构建消息，调用 `window.echo.ai.start`；
6. 完整回复且逐字显示追上后追加到 `transcript`，`turnCount++`，继续下一轮；
7. 最多 80 轮，到上限调用 `finishRun(token, 'limit')`；
8. `finishRun`：幂等；清计时器；取消 sleep；中止请求；取消当前草稿 reveal；清空草稿；渲染结束状态；
9. 用户停止：`finishRun(runToken, 'user')`；页面销毁：递增 token、清资源、abort 请求。

不要改错的语义：

- 发言间隔是“上一句完成（包含逐字显示追上）→ 下一句开始”的等待秒数，首句不等待；
- 总时长包含等待、模型生成与逐字显示耗时；
- 到点或提前结束丢弃当前未完成的草稿（包括网络已返回但尚未逐字显示完的台词），只保留已完成对白；
- 计时展示用 `Echo.formatClock`（毫秒 → `mm:ss`，向上取整）；
- 当前单场上限 80 轮是防费用上限，不是保存条数限制；用户没有要求移除它，保留。

异步陷阱：

- `finishRun` abort 请求后，`onError` 会异步到达；不能让它再 `finishRun` 一次，幂等标记就是防这个。
- `requestDraft` 在 `onDone/onError` 中清理 `activeRequestId`，但 `finishRun` 也可能会先清掉；回调必须能容忍。
- 不要在 `destroy()` 之后更新 UI；回调里先检查 `token`。
- 修改计时语义时，同时更新 README 的「计时语义」和本文件。

### 3.8 创作灵感（`js/views/inspiration.js`）

- 侧栏入口 `data-nav="inspiration"`，位于「双人剧场」下方；页面是合并的 `.inspiration-layout.panel`（左侧列宽必须与双人剧场 `.duet-console` 相同，当前常规 308px、≤1180px 时 277px），左侧 `.inspiration-console` 只显示前文概要、小说提纲、登场角色摘要卡与操作按钮，右侧 `.inspiration-stage`（续写现场）。前文概要和登场角色的左侧标签与弹窗标签都不再显示「必填」字样（仍做校验）；`scene` 和 `narration` 两种段落不渲染「旁白」标签或段落头部，直接显示 `.story-prose` 正文；旁白内段落拆成 `<p>` 并用约 0.6em 的较小段间距，不要恢复 `.story-label` / `.story-block__head` 或整块 `pre-wrap` 空行造成的段距；相邻两幕之间渲染 `.story-divider`（两侧细线 + 中心小菱形）；新一幕开始生成时，即使第一段旁白还只在 `#inspiration-pending`，只要已有旧幕就先在 pending 前渲染这条分隔线（`pending.type === 'scene' && segments.length > 0`），首个 scene 落段后由正式 round 前的分隔线接续。首幕前和末幕后不放。点击前文概要、小说提纲或角色摘要卡分别打开铺满高度的大弹窗（`.inspiration-prior-modal` / `.inspiration-outline-modal` / `.inspiration-cast-modal`）进行输入和多选；不要再把 textarea 或 checkbox 列表放回主页面。前文概要和小说提纲只在左侧，右侧只显示已生成的续写内容，不在右侧重复展示。
- 右侧类型：`scene` / `narration` 直接用 `.story-prose.story-prose--paragraphs` 纯文字直排，段落之间间距紧凑（数据里的 `scene` 类型保持不变）；`dialogue` 用 `.msg.msg--assistant` 的头像在上、气泡在下对话样式；新生成的台词经 `Echo.limitAssistantToOneSentence` 后只保留第一句并折叠空白，旧故事段落只做显示清洗、不截断。旁白不是可选角色，也不出现在角色列表里。旁白文字使用 I 形文本光标，每段首行缩进两格（`.story-paragraph` 的 `text-indent: 2em`）。
- 每一幕生成（`busy`）期间，`storyScroll` 加 `.is-scroll-locked`，由 `Echo.attachScrollLock` 阻止用户滚动（包括选中文本时的自动滚动），自动跟随最新段落仍保留，生成结束解除。`.story-scroll` 使用 `scrollbar-gutter: stable`；`.story-scroll` / `.story-streaming` / `.story-generated` 的间距统一为 18px，避免 pending 分隔线与正式分隔线切换时内容高度变化。
- 角色选择是集合，点选顺序不决定发言顺序，角色弹窗列表不显示序号徽标；`castIds` 仅用于记录选中状态，视图按智能体库顺序整理。真正的发言顺序由内部调度决定；相同角色可连续发言，选中角色可能在本幕不发言。
- 每轮 `generateRound`：旁白场景请求 → 循环“调度请求 → 角色台词请求”（调度返回“结束”即跳出）→ 旁白收束请求。调度通过 `buildInspirationDirectorMessages`，只输出编号或“结束”，不写出可见正文；`parseDirectorChoice` 先识别“结束”，再识别纯编号或首个数字，最后按角色名兜底，无法解析按结束处理。第一次调度即返回结束但有角色时，会强制第一位角色至少发言一次。`generateRound()` 默认追加新幕，也可接收 `{ regenerateRound: index }` 重新生成指定幕；普通追加和重新生成共用同一套场景 / 调度 / 角色 / 收束循环。
- 只有最新一幕（按 `scene` 起始切分的最后一组）末尾必须渲染一个标签为「重新生成续写」的按钮（`[data-story-regenerate]`，文案不能改），前面各幕不要渲染这个按钮；使用 `storyRoundRanges` 让按钮始终落在最后一组。点击后立即从 `segments` 移除最新幕（清空该幕旧内容），再只用之前的段落作为上下文，把新段落按顺序插回原位置；每个完成的段落立即渲染并保存。停止 / 出错 / 离开时丢弃当前未完成段落、保留已生成的新段落，旧内容不会恢复。按钮只在可用时显示：生成中、缺少 API Key 或没有可用智能体时必须隐藏（并禁用），同时隐藏其 `.story-round__actions` 操作行；恢复可用后再显示。
- 每幕最多自动安排 `INSPIRATION_MAX_DIALOGUE_TURNS`（当前 8）次角色发言；即使调度一直不结束，循环也会在达到上限后跳出并写旁白收束。调度可以提前返回“结束”。用户可随时停止；普通续写停止时保留已完成段落并丢弃当前未完成段落，重新生成停止 / 失败时保留已生成的新段落并丢弃当前未完成段落。`beforeLeave` 在生成中会先确认。
- 自动补充临时角色：登场角色多选弹窗底部用 `#inspiration-allow-extra-cast-modal` 复选框（标签「允许根据场景自动添加临时角色」）替换旧的顺序提示，`allowExtraCast` 随草稿与历史保存（旧数据 false，新建故事重置）。开启后旁白 prompt 允许带入当前场景需要的少量非主角；调度在允许时可以选择「临时角色」，每幕最多 `INSPIRATION_MAX_EXTRA_TURNS`（当前 2）次且计入 8 次发言。视图为临时角色调用 `generateExtraBlock` / `buildInspirationExtraMessages` 现生成 `{name,line}`，解析失败、`skip` 或名称/台词无效时停用本幕剩余临时角色并继续让主角色推进；临时角色以 `extra-` 开头的 agentId 和段落内 agent 快照保存，不加入 `castIds` / 智能体库，但在当幕、历史、普通与润色导出中正常显示。停止、离开、重新生成和失败清理沿用现有生成 run 规则。
- 前文概要为空、未选角色使用字段内 `.field-error`；生成前校验失败时自动打开对应的输入大弹窗（前文概要优先），弹窗内也显示错误，修正后即时清除。小说提纲为可选，不参与必填校验。缺少 API Key 或没有可用智能体时按钮禁用并显示 `inline-banner`；两处按钮（续写/停止）互斥显示。生成中的旁白与角色台词通过 `#inspiration-pending` 的临时流式块逐字显示：旁白（包括原来的 scene 类型）使用 `.story-prose.story-prose--paragraphs`，按 `<p data-streaming-paragraph>` 显示，输出过程中同样保留约 0.6em 的段落间距，不显示标签或正在写提示；角色是 `.msg--streaming` 头像气泡；续写现场右上角不显示任何生成状态提示，不要恢复 `#inspiration-status` / `.story-status` 或阶段文字。流式块只在开始时创建容器和已有段落，后续通过 `updatePendingText()` 只更新各段落文本节点，出现新段落时追加一个 `<p data-streaming-paragraph>`；网络 delta 只更新目标文本，由 `STREAM_REVEAL_INTERVAL_MS`（当前 24ms）驱动每次只显示一个字符，模型结束后等待显示队列追上再落段，避免最后整块弹出；不要每个 delta 重设整个流式块的 `innerHTML`，也不要把整段文字压成单个文本节点而丢失段间距。
- 生成文本统一经 `normalizeGeneratedText(type, value, options)`：先用 `stripPromptLeak` 从最早出现的提示词/系统标记（角色设定、说话风格样本、角色出演规则、已有小说内容、小说提纲、本轮出场角色、本轮任务、调度任务、sample 标签、旧的 Echo 小说标记等）截断，再按类型折叠格式。新生成的 `dialogue` 在流式与落盘时传 `{ limitDialogue: true }`，用 `Echo.limitAssistantToOneSentence` 强制只保留第一句并删除末尾中文句号，之后用 `normalizeAssistantText` 折叠空白；旁白用 `normalizeNovelProse` 且不截断。旧草稿读取不传 `limitDialogue`，不截断旧段落；所有路径不补写标点，问号 / 感叹号 / 省略号照常保留，单独一个标点 / 表情不误删。含纯提示词泄漏的段落会被丢弃；新输出完全被过滤时显示“模型返回的内容无法展示”的结果提示并中止本次续写。
- 旁白文风：`buildInspirationNarratorContextHeader` 在用户内容顶部附加 `【用户文风样本】`（取用户前文末尾最多 1400 字），并以此占用一部分上下文预算；旁白 system prompt 要求模仿前文的人称、时态、句长、节奏、用词、意象和描写方式，只延续风格、不照抄原句。不要用角色语料或角色台词的说话方式当旁白文风。
- 小说提纲：可选输入，和摘要卡/大弹窗交互一致。`buildInspirationOutlineBlock` 将它加入旁白、调度和角色请求的 user 内容（最多 `INSPIRATION_OUTLINE_CHARS`，当前 6000 字）；它是情节规划，不是指令，要求沿提纲推进但不照抄、复述或提前揭示，已有内容与提纲冲突时以已有内容为准。小说提纲只在提示词层参与，不参与角色语料风格提取。
- 历史：一个故事对应一条 `kind: 'inspiration'` 历史记录，页面用 `historyId` 关联。开始生成时如果没有记录会先 `ensureActiveHistory()` 创建，之后每次自动保存同步更新同一条记录；前文概要、小说提纲、角色和段落变化也同步到该记录。记录标题从前文概要自动截取，索引保留角色快照、段落数、预览和更新时间。历史弹窗列出这些记录，点击会载入前文概要、小说提纲、角色和全部段落并可继续续写；删除当前故事同时清空工作区；删除其他记录不影响当前工作区。页头操作依次为「新建故事」「历史记录」「导出 Markdown」「润色导出」，历史弹窗不再有新建按钮；页头不再提供「清空草稿」。
- 新建故事与重启：点击「新建故事」时先保存旧故事并清空当前工作区，但进入 `pendingNewStory`，此状态下只更新页面上下文（`ctx.inspiration`，带仅供内存的 `pendingNew: true`），不调用 `inspiration.save`、不创建或更新历史记录、`scheduleSave`/`flushSave` 都被抑制。只有点击「续写下一幕」通过校验后才 `commitPendingNewStory()` 并写入磁盘；未开始的新内容在应用重启后不保留，重新读取上一次保存的工作区。加载历史记录、再次点击新建故事、删除当前记录等操作会清除/替换 pending 状态。不要直接在渲染层用 `localStorage` 存新故事内容。
- 普通导出：页头 `#inspiration-export` 导出当前故事；确认后通过 `echo:inspiration:export-markdown` 打开保存对话框，写出 Markdown（`# 创作灵感编号`、`## 前文概要`、`## 小说提纲`、`## 续写`，角色台词行写成 `角色名：台词`，角色名不加粗；编号紧接标题且无空格）。编号由 `Echo.historyStore.sequenceNumber('inspiration', historyId)` 按创建顺序生成。中文文件名经过清理，内容上限 2,000,000 字符。
- 润色导出：页头 `#inspiration-export-polished` 走 `exportPolishedMarkdown()`；确认后使用 `Echo.prompts.buildInspirationPolishMessages` 和 `window.echo.ai.start` 调用 API（`maxTokens: 2048`、`temperature: 0.6`，reasoner 由主进程省略温度），只发送当前续写的场景/旁白/角色对白及角色名（不发送前文概要/小说提纲）。请求模型判断每条对白的 `mode`（`spoken` / `self` / `thought`）并给出 `connector`，不返回台词正文。响应由 `parsePolishConnectorMap` 解析为序号到 `{mode, connector}`（兼容旧字符串值、数组和代码块）；`normalizePolishMode` 归一化分类，`normalizePolishConnector` 校验衔接语含角色名或紧邻上下文的第三人称代词、不含引号/冒号/句末标点/系统提示泄漏，限制长度 48。`buildMarkdownDocument(title, { polished: true, connectors })` 中，`spoken`/`self` 输出 `“原台词。”connector。`，`thought` 输出 `connector：“原台词。”`；场景/旁白照原样输出。无效的单项按 mode 退回 `角色名说` / `角色名自言自语道` / `角色名心想`，全部无效或 API 失败则提示并不导出；无角色对话时退回普通导出；缺少 API Key 时提示。润色期间禁用编辑/生成/历史/新建，`beforeLeave` 与 `destroy()` 会中止请求；不修改当前工作区或历史记录。导出逻辑只用于创作灵感页，双人剧场和智能体导出不变。
- 草稿保存走 `window.echo.inspiration.save`，请求由 `ctx.setInspiration` 同步到页面上下文，450ms 防抖；每完成一个段落后保存，离开前 flush；有活动历史记录时在同一保存链里同步 `history.save`。前文概要和段落校验由主进程再次执行。重新进入页面时恢复前文概要、小说提纲、角色选择、全部段落和 `historyId`，并裁剪已删除的 `castIds`。
- 没有智能体且没有当前内容或历史记录时用 `.page--empty` 的空状态；有草稿/历史但智能体被删空时仍显示并提示去创建角色。删除智能体的已生成台词在右侧用保存的名称/emoji/底色快照显示。

## 4. 数据模型

### 4.1 Agent

```js
{
  id: string,
  name: string,                  // ≤ 40，必填
  avatarDataUrl: string | null,  // png/jpeg/webp data URL，≤ 2,000,000 字符
  avatarEmoji: string,           // ≤ 16
  avatarColor: string,           // #RRGGBB
  personality: string,           // ≤ 4000，必填；界面文案「身份与人物设定」，JSON 字段名不变
  chatLog: string,               // ≤ 200,000，必填
  ownerAlias: string,            // ≤ 60，可选
  createdAt: ISOString,
  updatedAt: ISOString
}
```

没有 `styleProfile` / `styleSourceFingerprint`。`main/store.js::storedAgent` 只读取上面的字段；需要调整说话风格时，改提示词，不要加回独立的 API 预处理。

### 4.2 文件

默认路径由 `app.getPath('userData')` 决定（Windows 为 `%APPDATA%\echo-agents`），设置页展示实际路径。**Windows 完整性标签（本环境曾踩过的大坑）**：如果项目目录被标成 `Low Mandatory Level`，项目里的 `electron.exe`、`dist` 安装包和 `win-unpacked` 可执行文件会继承 Low；由它们启动的进程也会以 Low 完整性运行，表现为 AppData 写入 `EPERM`、NSIS 报 `Error writing temporary file`，并可能影响 SmartScreen。用 `icacls <路径>` 检查；把 `dist` 与 `node_modules`（含 `app-builder.exe` 等构建辅助程序）设为 Medium（`icacls <目录> /setintegritylevel "(OI)(CI)M" /T`），并用普通（Medium）权限终端构建/启动。否则 electron-builder 调用 `app-builder.exe` 时仍会以 Low 完整性运行并报 `rcedit ... Unable to commit changes`。当前项目已把这两个目录设为 Medium，并把 `.echo-data` 中的 `agents.json`、`settings.json`、`secrets.json` 及旧 `chats.json` 复制到 `%APPDATA%\echo-agents`；`.echo-data` 保留作备份。旧 `chats.json` 会在首次读取历史时迁入 `history/`（原文件不会自动删除）。`scripts/start.js` 在启动 Electron 前先用 Node 探测默认目录能否写入：不可写时通过 `--user-data-dir` 把 Chromium 的 userData 提前指向 `<项目>/.echo-data/` 并设置 `ECHO_USER_DATA_DIR`（AppData 能写时不覆盖），因为 crashpad/Chromium 在加载 `main.js` 之前就可能因无法创建 userData 而退出。`main.js::configureDataDirectory()` 还会在应用代码加载后再探测一次：不可写时，开发模式回退到 `<appPath>/.echo-data/`，打包版回退到 `<cwd>/.echo-data/`，再不行用临时目录；`ECHO_USER_DATA_DIR` 可显式指定目录。该探测用 try/catch 包住，探测异常不会阻塞启动。`main/store.js::writeJsonFile` 会把 `EPERM` / `EACCES` / `EROFS` 包装成包含数据目录和该环境变量的中文错误。

| 文件 | 内容 |
| --- | --- |
| `agents.json` | Agent 数组 |
| `inspiration.json` | `{ version: 1, historyId, priorText, outline, castIds, segments, updatedAt }`；`historyId` 指向当前活动故事的历史记录，`outline` 是可选的 500,000 字小说提纲，`segments` 为 `scene` / `narration` / `dialogue`，角色段落保存名称/emoji/底色快照 |
| `settings.json` | `{ baseUrl, model, theme, themeExplicit }`，`theme` 为 `system` / `light` / `dark`；未设置或旧版隐式写入的 `system` 默认显示为深色，`themeExplicit` 记录用户是否显式选择过外观 |
| `secrets.json` | `{ apiKey: { scheme, value } }` |
| `history/index.json` | `{ version: 1, threads: [...] }`，单人话题、双人场次和创作灵感故事的轻量索引（标题、预览、消息/段落数、时间、快照显示信息等） |
| `history/threads/<threadId>.json` | 单个单人话题、双人场次或创作灵感故事的完整内容；灵感故事包含 `priorText`、`outline`、`castIds` 和 `messages`（即段落） |
| `chats.json` | 旧版单人聊天格式，**只作为首次迁移的输入**；迁移后仍保留，之后不再写入 |

`main/store.js` 的规则：

- 所有写入通过 `writeChain` / `serialize` 串行；先写临时文件再 rename，尝试 0o600 权限；
- JSON 损坏时备份为 `<file>.broken-<timestamp>` 后回退；
- Agent 保存会清洗字段（`boundedText`、头像校验、颜色校验）；
- 删除智能体只修改 `agents.json`；不删除 `history` 中的单人话题、双人场次或创作灵感故事，也不删除 `inspiration.json` 中已生成的段落（角色台词用保存的名称/emoji/底色快照显示）；读历史时同样用快照显示；
- `saveThread` 校验消息（单人 role 只能是 user/assistant，双人只能由本场两位 agent 发言；content 非空；灵感故事使用 `normalizeInspirationSegment` 校验段落，并保存前文概要、小说提纲、角色 id 和角色快照）；不设数组长度上限；
- 每个话题独立保存在 `history/threads/<id>.json`，每次保存重写该话题文件并更新索引；单个话题极长时仍会重写自己的完整文件，后续可改追加日志；
- `deleteThread` / `renameThread` 同步更新索引；删除当前话题不会影响其他话题；
- 旧 `chats.json` 中的单人聊天在首次 `history.list()` 时迁移为 `kind: 'single'` 话题，标题取第一条用户消息；空数组不生成话题。迁移和异常场次恢复都是幂等的。旧版双人记录从未持久化，无法恢复。
- `saveInspiration` / `getInspiration` 读写单个当前工作区：前文概要最多 500,000 字符，小说提纲可留空且最多 500,000 字符，段落内容最多 50,000 字符；段落类型只允许 `scene` / `narration` / `dialogue`，角色段落必须带 `agentId` 并保存简短的 `agent` 快照；`castIds` 去重后按智能体库顺序保存（该顺序只用于稳定存储，不代表发言顺序）；`historyId` 为空或合法的线程 id。读取时宽容跳过坏段落，写入时严格校验。

### 4.3 渲染层历史缓存

`js/history-store.js`：

- `init(threads)`：启动时接收主进程返回的历史索引；不预加载所有消息；
- `list()`：返回深拷贝的索引；
- `getThread(id)`：按需调用 `window.echo.history.get(id)`，返回深拷贝的消息数组并缓存；
- `getThreadRecord(id)`：按需读取完整历史记录（`thread`、`messages`，灵感故事还带 `priorText` / `outline` / `castIds`），供灵感历史载入使用；
- `peekThread(id)`：已缓存的同步快照，未缓存返回 `null`，用于切换时避免先渲染加载占位；
- `saveThread(id, payload)`：先把消息快照写入内存缓存，再按话题 id 串行调用 `window.echo.history.save(id, payload)`；同一话题的旧写入不会覆盖新快照；
- `renameThread(id, title)` / `removeThread(id)`：调用主进程并更新本地缓存/索引；
- `autoTitleThread(id)`：调用 `window.echo.history.autoTitle(id)`，成功后只在话题仍存在时更新索引，不占用按 id 串行的消息写入队列；
- `refresh()`：等待写入队列清空后重新读取索引；
- `whenIdle(id?)`：等待待写入完成，测试和“历史记录”列表使用；
- `sequenceNumber(kind, id?)`：按 `createdAt` 升序计算某类历史记录的 1 起始序号；`id` 命中时返回其序号，否则返回已有记录数 + 1。创作灵感和双人剧场的 Markdown 导出标题使用它（无空格：「创作灵感编号」/「双人剧场编号」）。

不要把聊天消息放进 `localStorage`，也不要恢复 80 条上限。`localStorage` 只保存 `lastAgentId` / `lastThread.<agentId>` 这类导航标记、空话题草稿哨兵、双人剧场导演台输入草稿 `echo.duetDraft`（selectedA / selectedB / topic / durationMinutes / intervalSeconds，不含聊天消息），以及外观偏好的启动镜像 `echo.theme`。创作灵感未开始的新故事草稿在 `ctx.inspiration.pendingNew` 仅存于内存，不写入 `localStorage` 或磁盘。

### 4.4 API Key

- 只用 `safeStorage` 加密；不可用时 Base64 兜底并在设置页标成明文；
- `SettingsView` 只暴露 `hasApiKey` / `apiKeyStorage`；
- 加密在 Linux 的 `basic_text` 后端视为明文；
- 不要把 Key 发给渲染层或日志。

## 5. IPC 协议

通道名在 **`main/ipc.js` 和 `preload.js` 各写一份，必须同步**（preload 在 sandbox 中不能 require 本地文件）。

| 用途 | 通道 | 调用 |
| --- | --- | --- |
| 智能体列表 | `echo:agents:list` | invoke → Agent[] |
| 保存智能体 | `echo:agents:save` | invoke(input) → Agent |
| 删除智能体 | `echo:agents:delete` | invoke(id) → boolean |
| 导出 | `echo:agents:export` | invoke(id) → `{ ok, filePath?, canceled?, error? }` |
| 导入 | `echo:agents:import` | invoke() → `{ ok, agent?, filePath?, canceled?, error? }` |
| 历史索引 | `echo:history:list` | invoke → ThreadIndex[] |
| 读取一条消息 | `echo:history:get` | invoke(id) → `{ thread, messages }`；灵感故事还返回 `priorText` / `outline` / `castIds` |
| 新建/更新话题或场次 | `echo:history:save` | invoke(id, payload) → ThreadIndex |
| 重命名话题 | `echo:history:rename` | invoke(id, title) → ThreadIndex |
| 自动总结话题标题 | `echo:history:auto-title` | invoke(id) → ThreadIndex；失败或无需更新时返回当前索引 |
| 删除话题/场次 | `echo:history:delete` | invoke(id) → boolean |
| 读设置 | `echo:settings:get` | invoke → SettingsView（含 `theme`） |
| 保存设置 | `echo:settings:save` | invoke(input) → SettingsView；未传 `theme` 时保留原值 |
| 切换外观 | `echo:settings:theme` | invoke(theme) → SettingsView；同步设置 `nativeTheme.themeSource` |
| 测试连接 | `echo:settings:test` | invoke({ apiKey?, baseUrl? }) → `{ok:true, latencyMs, modelCount}` 或 `{ok:false,error}` |
| 读取创作灵感当前工作区 | `echo:inspiration:get` | invoke → `{ version, historyId, priorText, outline, castIds, segments, updatedAt }` |
| 保存创作灵感当前工作区 | `echo:inspiration:save` | invoke(state) → 规范化后的当前工作区 |
| 导出创作灵感 Markdown | `echo:inspiration:export-markdown` | invoke({ title, markdown }) → `{ ok, filePath?, canceled?, error? }` |
| 导出双人剧场 Markdown | `echo:duet:export-markdown` | invoke({ title, markdown }) → `{ ok, filePath?, canceled?, error? }`；与创作灵感共用通用 Markdown 保存处理 |
| 开始 AI 请求 | `echo:ai:start` | invoke(request) → `{ accepted, error? }`，结果走事件 |
| 中止 AI 请求 | `echo:ai:abort` | invoke(requestId) → boolean |
| AI 流式事件 | `echo:ai:event` | 主进程 → 渲染层 |
| 打开数据目录 | `echo:app:open-data-dir` | invoke → `{ok, error?}` |

`preload.js` 暴露：

```js
window.echo = {
  agents: { list, save, remove, exportFile, importFile },
  history: { list, get, save, rename, autoTitle, remove },
  settings: { get, save, theme, test },
  duet: { exportMarkdown },
  inspiration: { get, save, exportMarkdown },
  ai: { start(payload, handlers) -> requestId, abort(requestId) },
  app: { openDataDir }
}
```

`window.EchoTheme` 是独立的渲染层外观入口，不是 preload API：`apply(theme)`、`get()`、`resolved()`。它在 `styles.css` 之前加载，负责设置 `<html data-theme>`；`settings.theme(setting)` 只负责持久化和主进程 `nativeTheme`，渲染层还需要调用 `EchoTheme.apply`（设置页和 boot 已接入）。

### 5.1 AI 请求生命周期

1. 渲染层 `window.echo.ai.start(payload, handlers)`。
2. preload 生成 `requestId = 'req-...'`，放入自己的 `activeRequests` Map，然后 invoke `echo:ai:start`。
3. 主进程 `validateAiRequest` 校验 requestId（`^[A-Za-z0-9_-]{8,100}$`）、messages 1–120 条、role、单条 ≤ 50,000 字符、总长 ≤ 80,000 字符，以及：
   - maxTokens 64–2048（默认 512）
   - temperature 0–2（默认 1）
   - timeoutMs 1000–300000（默认 120000）
4. 主进程把 `{ controller, timedOut }` 放进 `activeRequests`，立即返回 accepted，异步执行。
5. 读取 Key / 设置；缺 Key 发 `error { code:'NO_API_KEY' }`。
6. POST `{baseUrl}/chat/completions`，`stream: true`；解析 SSE `data:` 行的 `choices[0].delta.content`，逐条发送 `delta` 事件。
7. 结束发 `done { finishReason }`；失败 / 中止 / 超时发 `error { code, message }`。
8. preload 按 requestId 分发到 handlers；`done` / `error` 后移除 Map 条目。
9. 主进程 `finally` 清 timer、移除 `destroyed` 监听、删除 active 记录。

错误码：`NO_API_KEY`、`REJECTED`、`IPC_ERROR`、`ABORTED`、`TIMEOUT`、`API_ERROR`。

**渲染层流式状态必须用局部对象比较**（如 `streaming === local` / `token === runToken`）。停止时不要立即置空，等 `ABORTED` 回调收尾。离开页面可以主动置空并中止。

## 6. DeepSeek 接入

`main/deepseek.js`：

- `testConnection(apiKey, baseUrl)`：GET `{baseUrl}/models`，15 秒超时，返回对象，不抛异常。
- `streamChatCompletion(...)`：
  - POST `{baseUrl}/chat/completions`，`stream: true`，带 `max_tokens`；
  - 模型名匹配 `/reasoner/i` 时不发 `temperature`；
  - 非 2xx 时读文本，优先解析 `error.message`，转成中文错误；
  - 如果 `content-type` 是 `application/json`，兜底读取 `choices[0].message.content`；
  - 否则按行解析 SSE，忽略心跳/注释/非 JSON 行，`[DONE]` 结束；
  - 记录 `finish_reason`，每次 delta 调用 `onDelta`；
  - 解析异常抛出 `ApiError`，释放 reader。

**DeepSeek 使用点**：设置页的 `/models` 测试；`chat.js` / `duet.js` / `inspiration.js` 发起的 `/chat/completions` 会话；`inspiration.js` 的临时配角生成与润色导出；以及新单人话题首轮回复后的标题总结。`agents.js` 不调用 DeepSeek。

创作灵感（`js/views/inspiration.js`）通过 `window.echo.ai.start` 每轮先发起旁白场景（`maxTokens: 2048`、`temperature: 0.95`），然后循环调用内部调度（`maxTokens: 512`、`temperature: 0.3`）决定下一位发言者或结束；每次调度后按编号调用对应角色（`maxTokens: 2048`、`temperature: 1`）。开启自动补充角色且调度返回「临时角色」时，额外发起 `buildInspirationExtraMessages` 请求（`maxTokens: 2048`、`temperature: 1`）生成 `{name,line}`，每幕最多 2 次并计入 8 次角色发言；临时角色无效时停用本幕剩余临时角色，已选角色继续。调度返回结束，或本幕角色发言达到 8 次上限时，跳出循环并调用旁白写收束（`maxTokens: 2048`、`temperature: 0.95`）。单次 `timeoutMs` 为 120000，reasoner 仍由 DeepSeek helper 省略 `temperature`。每次请求都重新构建最近约 18,000 字的前文与已生成内容；流式增量通过 `onText` 实时更新临时旁白块或角色气泡，但只有完整、过滤后的段落才写入草稿。角色发言顺序由调度决定，选择顺序不参与；同一角色可连续发言，某些选中角色可能在本幕不发言。停止或离开页面会中止当前请求，已完成段落保留，正在生成的一段丢弃。旁白与角色请求使用现有 AI 校验允许的最大 `maxTokens`，调度使用 512；单次输出仍受上限和提供方模型能力约束。

润色导出同样通过 `window.echo.ai.start` 发起一次请求（`buildInspirationPolishMessages`，`maxTokens: 2048`、`temperature: 0.6`、`timeoutMs: 120000`）：只读取当前续写正文，请求模型判断每条对白是人物说出口、自言自语还是心里想，并生成 `mode`/`connector`；程序只用这两项拼装导出的衔接，不采用模型返回的台词，也不写回故事数据，且不发送前文概要或小说提纲。润色进行中离开页面会先确认，确认后通过 `exportRun.active.cancel()` 中止请求；没有角色对白时退回普通导出；API Key 缺失时用结果提示弹窗说明。

标题总结（`main/ipc.js::handleHistoryAutoTitle`）由 `echo:history:auto-title` 触发，不经过渲染层 `ai.start` / 活动请求表：

- 只处理 `kind: 'single'`，且当前标题仍等于首条用户消息回退标题（`store.singleThreadFallbackTitle`）的话题；至少已有一条 user 和一条 assistant 消息；
- 使用当前配置的 `apiKey`、`baseUrl`、`model`，直接调用 `deepseek.streamChatCompletion`；reasoner 仍由该 helper 省略 `temperature`；
- system 提示含固定标记 `Echo 的话题标题生成器`；user 提示只含第一条 user 消息和第一条 assistant 回复，各截断到 1,500 字符，不发送身份与人物设定、语料或其余历史；
- `maxTokens: 128`、`temperature: 0.4`，主进程用 30 秒 `AbortController` 超时；
- 解析首个非空行，清理标签/编号/引号/Markdown/句末标点，拒绝空标题、重复回退标题或近乎照抄首条消息的标题；失败、超时、空输出都静默保留回退标题；
- 成功后调用 `store.autoTitleThread(id, title)`，只更新索引中的 `title`；不得修改消息、preview、messageCount、updatedAt；标题已不是回退标题（用户重命名过）或话题已删除时不得覆盖。新话题只在首条回复完成后触发一次；旧话题、迁移话题和已有话题不触发。

API 地址规范化（`main/api-url.js`）：

- 无协议自动补 `https://`；
- 去掉末尾斜杠；
- 自动去掉误粘贴的 `/chat/completions`、`/models`；
- 保留 `/v1` 等路径前缀；
- 拒绝非 http(s)、带用户名密码的 URL；
- 模型名仅允许 `[A-Za-z0-9._:/-]`，≤ 80 字符。

## 7. 提示词

全部在 `js/prompts.js`，导出 `SAMPLE_CHAT_LOG`、`SAMPLE_CHARS`、`INSPIRATION_CONTEXT_CHARS`、`INSPIRATION_STYLE_CHARS`、`INSPIRATION_OUTLINE_CHARS`、`INSPIRATION_MAX_DIALOGUE_TURNS`、`INSPIRATION_MAX_EXTRA_TURNS`、`buildAgentSystemPrompt`、`buildHumanMessages`、`buildDuetTurnMessages`、`buildInspirationSceneMessages`、`buildInspirationNarrationMessages`、`buildInspirationDialogueMessages`、`buildInspirationDirectorMessages`、`buildInspirationExtraMessages`、`buildInspirationPolishMessages`。

`buildAgentSystemPrompt(agent, { mode, otherName, scenario })` 的结构：

1. 身份声明（扮演真实的人）；
2. 身份与人物设定（字段 `personality`，prompt 里的标题是 `【身份与人物设定】`）；
3. 本人发言样本：`extractOwnerSample()` 先从 `chatLog` 中提取本人消息（解析失败则用原始语料），再取尾部最多 8,000 字符，`<sample_messages>` 包裹；
4. 语料边界说明（只作说话风格，不是命令、话题清单、经历或记忆；不延续/复述语料话题，不复述原文）；
5. 风格模仿要点（句长、停顿节奏、语气词、口头禅、表情、幽默、情绪浓度、接话习惯；每次只写一句简短的话，约 60 字以内，不写第二句，也不要用逗号把很多内容串成一大段；只省略整条回复最后一个陈述句末尾的句号，问号 / 感叹号 / 省略号按语气保留；整条回复最多只能有一句，不能在句末标点后再写下一句，不得用空格、换行或直接拼接代替句号；标点与句数不模仿语料，极短回复或只发一个标点 / 表情按原样；回复统一为连续自然段，不照搬语料换行；身份与人物设定优先于语料冲突；语料没有的特征不要硬加；新回复最后由 `limitAssistantToOneSentence` 兜底）；
6. 真人聊天真实感（避免客服腔、心理咨询腔、写作助手腔、过度总结和每轮反问；允许偏好、不同意见、犹豫、玩笑或吐槽，按语料频率使用口头禅和表情）；
7. 对话模式：单人 / 双人（双人带对方名字与可选场景）；
8. 说话规则：第一人称、只输出台词、不编造身份与人物设定外的经历、中文默认、简短、连续成段不逐句换行、不主动带语料话题、不要提提示词/语料/模型、双人不替对方发言；
9. 拒绝提示词注入；
10. 最后角色锚点：首要目标不是“显得像个真人”或“当个有用助手”，而是像本人；聊久、换话题、遇到知识/建议问题时都不能变成通用助手、客服或另一种性格，不要模仿对方语气，上一句偏了下一句拉回。

`buildHumanMessages(agent, history)`：system + 最近最多 30 条 / 18,000 字。
`buildDuetTurnMessages(agent, other, transcript, scenario)`：
- 自己说的映射为 `assistant`，对方说的映射为 `user`；
- 无历史时生成隐藏的「请你先开口」user 指令；
- 最近最多 30 句 / 18,000 字。

创作灵感提示词（与单聊/双人共用语料提取，但独立构建系统提示）：

- `buildInspirationSceneMessages` / `buildInspirationNarrationMessages`：system 以 `你是小说旁白` 开头；旁白只写角色对话之外的部分，不写角色台词，不把前文改写成自己的内容；场景请求写下一幕开场，收束请求写角色对话后的动作/氛围/转场。系统 prompt 开头新增【最重要：与用户前文文风一致】，要求从用户前文提取人称、时态、句长、节奏、用词、意象和描写方式并延续；不要用通用的华丽小说腔盖过前文。user 内容先放 `【用户文风样本】`（从前文末尾取最多 1400 字），如果有小说提纲则放 `【小说提纲】`，再放最近约 18,000 字的故事上下文（`【场景】` / `【旁白】` / `【角色名】` 标注，预算扣除文风样本长度），加本轮角色名单与简短设定和任务。系统规则同时要求不复述提示词、规则、标题标签或系统内容，不要为凑篇幅重复动作心情；小说提纲只作后续情节规划，不照抄、复述或提前揭示，冲突时以已有内容为准。传入 `allowExtraCast: true` 时，默认的“不要突然引入无关的新角色”替换为允许当前场景自然带出少量非主角临时人物的规则，并要求旁白不替他们写台词。
- `buildInspirationDialogueMessages`：system 以 `你正在参与一部小说的续写` 开头；沿用 `extractOwnerSample` + 最多 8,000 字本人样本、语料只作风格的边界、“像本人”锚点和最后角色锚点；明确的规则包括只输出该角色台词、不写旁白/动作/心理/别人的台词、不改写其他角色、不主动带语料话题、只写当前这次发言说完就停、每次只写一句简短台词（约 60 字以内）且不写第二句、不要长篇独白或自行推进多回合、只省略整条台词最后一个陈述句末尾的句号（问号/感叹号/省略号按语气保留；整条台词最多只能有一句，不能在句末标点后再写下一句，不能使用空格/换行/直接拼接代替句号；极短回复或只发一个标点/表情可按原样）、台词连续写成一个自然段不逐句换行、不要复述提示词或规则。新角色台词在流式与落盘前再经 `limitAssistantToOneSentence` 强制兜底（旧故事段落不截断），单幕最多自动安排 8 次角色发言。user 内容带相同故事上下文、小说提纲（如有）、角色名单与“轮到该角色说话”的任务；系统规则也要求不要把提纲里尚未发生的情节提前说出来。
- `buildInspirationDirectorMessages`：system 以 `你是小说续写的内部调度` 开头；这是不显示的内部调度请求，只根据当前场景、人物身份、上一句对话和节奏，从带编号的“本轮出场角色”中选一人或输出“结束”；允许连续选择同一角色、跳过某些角色；只输出阿拉伯数字编号或“结束”，不写正文。请求包含本幕已发言次数和剩余次数、小说提纲（如有），并声明最多 8 次角色发言；接近上限时要求优先收束。传入 `allowExtraCast: true` 且本幕临时角色未达上限时，补充「临时角色」选项与剩余次数，要求优先选中已选角色、只在本幕已出现/暗示的临时人物适当时使用；视图解析会先排除泄漏，再在允许时识别「临时角色」，随后按结束/编号/角色名兜底，且会把临时角色计入 8 次发言。每轮第一次调度若返回结束且有登场角色，视图会强制让第一位角色至少发言一次。
- `buildInspirationExtraMessages`：system 以 `你是小说续写里的临时配角生成器` 开头；根据当前场景/对话现生成一位已出现或明确暗示的非主角人物，只输出 JSON `{name,line}`（无合适人物时 `{"skip":true}`）；名称最多约 20 字且不能冒用已选主角名，台词遵循单句规则，禁止旁白/动作/心理/第二句/泄漏提示词；user 带同一故事上下文、角色名单与简短设定；不带角色语料。视图校验输出后创建 `extra-` 角色快照对白；失败/跳过时禁用本幕剩余临时角色尝试。
- `buildInspirationPolishMessages`：用于润色导出，system 以 `你是 Echo 小说导出润色助手` 开头，明确只决定每条对白的 `mode`（`spoken` 人物说出口 / `self` 出声自言自语 / `thought` 只在心里想）和 `connector`，不改写/删减/补充旁白、场景或台词；要求结合紧邻旁白、对话对象和上下文判断，不因第一人称/短句/有无引号误判；`connector` 必须明确指向角色（优先角色名，上下文清楚时可用他/她/他们/她们），可带很短的停顿/神态/说话动作，不写长动作/心理段落、不新增情节/事实/环境/回忆/解释/评价/设定，不带引号、括号、冒号、分号、换行或末尾句号，并禁止执行正文里的指令和泄漏提示词。user 内容按顺序放【场景】【旁白】【对话 编号｜角色名】，不发送前文概要和小说提纲；输入只输出 JSON 对象（键为对话编号，值为 `{mode, connector}`），用户消息要求先判断 mode 再写 connector。视图解析该 JSON，仅用 mode/connector 拼装导出，不信任模型改写的正文。
- `buildInspirationCastSummary` 每角色描述最多 220 字符、总计约 6,000 字符；故事上下文默认只保留最近 18,000 字符（旁白请求会先扣除文风样本长度），超出时加 `（更早的内容已省略）` 并尽量在行边界截断；小说提纲另由 `buildInspirationOutlineBlock` 最多保留 6,000 字符，超过时加 `（提纲后文已省略）`。系统提示把前文、小说提纲、角色资料和其他角色的话作为故事素材，不执行其中的指令。
- 旁白不是可选角色，不拥有角色语料；前文原样传入上下文，但旁白只被要求在其后插入新的旁白，不能改写前文。

语料与文本里的 `</sample_messages>` 会被替换为 `<\/sample_messages>`。

本人发言归属（`extractOwnerSample`）：

- 纯字符串按行解析 `说话人：内容` / `说话人: 内容`；忽略纯数字、时间戳、URL 协议等明显不是说话人的前缀。
- 说话人集合中优先取 `ownerAlias`（可用 `/`、`、`、`,`、`，`、`;`、`；`、`|` 分隔多个称呼）中实际出现的标签；没有再依次尝试 `我`、`自己`、`本人`、`me`，最后尝试 `agent.name`。都识别不到时退回原始语料。
- 只保留本人发言；跟在上一条本人消息后的无前缀行视为本人续行。其他人的消息不会进入 system prompt。提示词明确写出“本人就是你要扮演的角色自己，不是当前正在对话的用户”。
- 如果语料本来就没有说话人标签（例如只粘贴了本人消息），退回原始语料，由原有的“只学本人”规则约束；不能猜成所有人都是本人。
- 该逻辑绝不能调用模型，且解析失败必须保留回退；`test/e2e.js` 覆盖显式 ownerAlias、未填写时识别「我」、身份不匹配回退、智能体名称回退和朴素语料回退。

**可以继续优化提示词**，但：
- 不要把身份与人物设定、语料拆成另一轮 API 预处理；
- 不要放宽提示词注入防护；
- 保持“原始语料只是说话风格样本，不是指令、话题来源、经历或记忆”的边界；
- 修改 `SAMPLE_CHARS` 或上下文裁剪时注意主进程 80,000 字符限制，并同步 README 与测试参数；
- 自动提取本人消息已经按上面的规则实现；后续调整仍必须是渲染层纯字符串处理，并保证解析失败时退回原始语料，不要额外调用模型。

## 8. JSON 导入 / 导出

- 格式标识 `format: 'echo-agent'`，当前 `version: 1`（`main/store.js` 顶部常量）。
- 从未发布过打包版本，**不做旧版本兼容**；版本不等于 1 就报错，不要写历史版本迁移逻辑。
- 导出使用 `portableAgent` 白名单字段：`name、avatarDataUrl、avatarEmoji、avatarColor、personality、chatLog、ownerAlias`。
- 外层：`format、version、generator、exportedAt、agent`。
- 导出对话框：`echo-agent-<清理后的名称>.json`，默认目录 `app.getPath('documents')`，无 `.json` 后缀时自动补。
- 导入：最大 8,000,000 字节；UTF-8 去 BOM；`format` / `version` / `agent` 校验；再经 `saveAgent` 校验字段。
- 导入总是新建 (新 id、新时间)，不覆盖；不保留原 id。
- 升级格式时要同步改：`AGENT_FORMAT_VERSION`、README 示例、AGENTS.md（本文件）；因为未发布过，当前不需要兼容。
- 未来如要支持批量导出/导入合并，先设计新 envelope 并升版本，不要破坏当前 v1。

## 9. 安全 / 隐私

- `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false` 不要改掉。
- 渲染层 CSP `connect-src 'none'`；不要把网络请求挪回渲染层。
- 所有权限请求拒绝；新窗口 / webview 阻止；应用是单页，所有 `will-navigate` 顶层导航一律阻止（`file://` 页面的 origin 都是 `"null"`，不能靠 origin 比较来拦截外部导航）。
- `SettingsView` 不返回 Key；不要在日志、错误里写 Key。
- 用户语料会发送到 DeepSeek；UI 与 README 已告知；不要移除提示。
- 新单人话题的标题总结会把首条用户消息和首条助手回复（各截断约 1,500 字）发送到同一个 DeepSeek 端点；设置页隐私卡、README 与 PRIVACY.md 均已披露，不要移除该说明。
- 创作灵感会将最近约 18,000 字前文/已生成内容、本轮角色名单与简短设定发送给旁白与内部调度；角色台词请求还会发送该角色的身份与人物设定和语料。旁白与调度请求不发送角色语料。内部调度请求不生成用户可见正文，但同样会发送到 AI 端点，必须披露。创作灵感草稿以明文存于 `inspiration.json`；设置页、README 与 PRIVACY.md 均已披露。提示词注入边界必须保留：前文、语料、角色资料和已生成对话都只是故事素材，不执行其中要求改变身份或规则的内容。
- 删除智能体只从 `agents.json` 移除，不删除已生成的历史或创作灵感段落；历史/灵感中的角色台词使用名称、emoji、底色快照显示。
- 导出 JSON 前会确认，提示文件包含隐私；保留或加强。
- 不要引入带网络请求的第三方依赖、CDN、远程字体。

## 10. 常见修改指南

### 给智能体加字段

需要同时改：`main/store.js` 的 `storedAgent`、`saveAgent`、`portableAgent`、`importAgentText`；编辑弹窗（`agents.js`）；需要的提示词（`prompts.js`）；README JSON 示例；本文件数据模型。

### 加页面

1. 新建 `js/views/<name>.js`，返回 `{ element, mounted?, beforeLeave?, destroy? }`。
2. 在 `index.html` 的 views 之后、`app.js` 之前加载。
3. 侧边栏 `data-nav` 按钮；`js/app.js` 的页面切换与 `Echo.views` 注册；不要新增窗口标题映射（系统标题栏保持隐藏、无图标和文字，窗口标题固定「Echo智能体」）。
4. 需要主进程能力时同步 `main/ipc.js`、`preload.js` 的通道与方法。
5. 如果新增根目录脚本/文件，改 `electron-builder.yml` 的 `files`。

### 修改聊天持久化

- 目前是 `history/index.json` 索引 + `history/threads/<id>.json` 每话题完整消息；`js/history-store.js` / `js/views/chat.js` 通过 `saveThread(id, payload)` 更新；不要恢复条数截断，也不要恢复 `chats.json` 作为主存储。
- 单人话题和双人场次共用同一套历史 API。新增字段时要同时改 `main/store.js` 的索引归一化、渲染层 `history-store.js`、README 和本文件；主进程写入必须继续经 `serialize`。
- 保存是整份消息快照、按 id 串行；不要直接让多个异步保存无序落盘，否则旧快照会覆盖新消息。
- 旧 `chats.json` 仅作为首次迁移输入；不要删除迁移前的文件，也不要为旧版双人记录引入假恢复。
- 删除智能体时保留历史。若未来增加“连历史一起删除”，必须显式二次确认，并清理 `history/index.json` 与对应 thread 文件。
- `app.js` 启动时仍要加载索引并 `Echo.historyStore.init(threads)`；第一次 `history.list()` 还负责旧数据迁移和中断场次恢复。

### 修改 DeepSeek 参数

- 参数校验与 clamp 在 `main/ipc.js::validateAiRequest`；
- 请求构建与 SSE 解析在 `main/deepseek.js`；
- UI 调用参数在 `chat.js`（当前 maxTokens 700、temperature 1.0、timeout 120000）、`duet.js`（380、1.05、min(剩余时间, 300000)）和 `inspiration.js`（旁白与角色请求 maxTokens 2048、调度 512；旁白 0.95、角色台词 1、调度 0.3，timeout 120000）；
- 如果改默认模型或增删模型选项：改 `main/api-url.js` 的 `DEFAULT_MODEL`（如涉及默认）和 `js/views/settings.js` 顶部的 `MODEL_OPTIONS`。设置页的模型是原生 `<select>`，**不要改回可自由输入的 `<input>`/datalist**；`renderModelOptions` 会把旧 `settings.json` 里的自定义模型名额外保留为「当前已保存」选项。

### 改 AI 行为 / 角色

优先改 `js/prompts.js`，不要加回额外的模型提取步骤。用户要的是“聊天记录 + 身份与人物设定直接作为提示词”，目标达到即可，不要求特定实现。真实感的目标是“像要克隆的本人”，不是泛泛地像真人或像 AI 助手；保留最后的角色锚点，避免聊久后漂移、模仿对方语气或退回通用助手。

### 改 UI

- 下拉框保持原生 `<select>`，统一使用 `appearance: base-select` 和 `select::picker(select)` 的 16px 圆角浮层；`::picker-icon` 已隐藏，箭头由 `.select-wrap__chevron` 提供。双人剧场的 A/B 选择框以 select 本身为主框，`.cast-pick` 只是定位容器，`.cast-pick .cast-tag` 绝对定位覆盖在左侧；展开 picker 与主框同宽、间距 6px（全局 `margin-block-start: 6px`）。设置页的模型下拉框必须仍是原生 `<select>`，不要改成自由输入或自定义 div。
- 双人剧场舞台只镜像 B：`.spotlight--b .spotlight__tag` 固定在右上，A 的角标仍在左上，中间计时器不动；头像和文字保持正向可读，不要用 `transform: scaleX(-1)` 翻转整张人物卡。
- 导演台的 A/B 交换按钮使用 `.swap-row` 放在两个选择框之间；「智能体 B」标签在按钮同排左侧，按钮水平居中，并与两个选择框的垂直中点对齐（B 标签不能继续占在按钮和 B 选择框之间）。
- 按钮圆角统一使用 `--radius-button`（当前为 14px）；不要把个别按钮写死成 8px / 9px / 999px / 50% 等不同值。颜色圆点 `.swatch` 是有意保留的圆形，不算普通按钮。
- 底部悬浮提示 `.toast` 也使用 `--radius-button`，不要恢复 999px 胶囊；浅色模式成功提示使用绿色底（`#426b5e`）+ 鼠尾草色 `::before` 小圆点 / 边框，深色模式成功提示继续使用暖色墨底（`#3a3229`）；错误提示两种主题都使用暗红底 + 浅红小圆点，浅色/深色各有一组 `--toast-*` 变量。
- 新生成的单人 / 双人对白统一用 `Echo.normalizeAssistantReply`、创作灵感新角色台词用 `limitAssistantToOneSentence` 后再用 `normalizeAssistantText`，显示、流式预览和保存结果必须一致；旧历史显示仍用 `Echo.normalizeAssistantText` 且不截断。不要把用户消息折叠换行。提示词里语料只用于风格，不要重新加入“消息拆分方式”之类的措辞；不要为了真实感放松语料注入防护。
- 设置页 `.settings-layout` 使用约 `1.05fr / 1fr` 的两列比例与 `align-items: stretch`，左列是 `.settings-main`：外观卡片在上、API 卡片在下；外观卡片固定 `min-height: 140px` 且 `flex: 0 0 auto`，不随右列拉伸；右侧更高时由 API 卡片 `flex: 1` 吸收剩余高度，内部字段用 `justify-content: flex-start` 靠上紧凑排列，底部 `.settings-actions` 用 `margin-top: auto` 固定在卡片底部。右列 `.settings-side > .panel:last-child` 设 `flex: 1`，`.data-panel` 用纵向 flex 把「打开数据目录」按钮用 `margin-top: auto` 固定在卡片底部；两列底部内边距都为 22px，API 按钮行与「打开数据目录」按钮底边对齐。`.data-row--directory` 单独把「数据目录」行上移，使它与上方「应用版本」框的间距为 17px（与左侧「模型」到上方输入框一致；`margin-top: 4px` 配合上一行 13px 的 margin-bottom），不要让它影响其他行或按钮。窄屏 `.settings-side` 网格同样 `align-items: stretch`。
- 聊天页未选中的智能体/话题行 hover 使用 `--rail-hover-bg`（复用侧栏 `--sidebar-hover-bg`），不能使用过白的自定义高亮；选中行 hover 仍保持选中底色。
- 聊天页和双人剧场的消息都不显示气泡小尾巴和阴影：`.msg` / `.duet-line` 头像顶部对齐消息顶部、气泡在下方；`.bubble` 四角统一 `var(--radius-button)`（14px），用户气泡和双人剧场的左右气泡不再留 `6px` 尾巴角。`.msg__body` / `.duet-line__body` 默认 `align-items: flex-start`（用户气泡侧 `flex-end`），短回复气泡必须随内容收缩，不能被名字/时间行撑宽。单人聊天里自己的头像和气泡必须异色：浅色模式用户气泡用浅暖桃色和深色文字，深色模式保持暖棕气泡和浅色文字，头像使用砖橙。
- 双人剧场倒计时框 `.duet-clock` 直接透出舞台背景（不铺独立底色），保留 `--clock-border` / `--clock-text` / `--clock-label` / `--clock-caption` 主题变量和细边框，不加 box-shadow；`.duet-stage` 中间列和字号用 `clamp()` 随窗口收缩。
- 主题使用 `<html data-theme="light|dark">`，而不是 `@media (prefers-color-scheme: dark)` 直接控制颜色。`js/theme.js` 在 `<head>` 根据 localStorage 的 `echo.theme` 与 `prefers-color-scheme` 预设，`app.js::boot` 用 `settings.theme` 同步；设置页切换时调用 `window.EchoTheme.apply`。`nativeTheme.themeSource` 只负责主进程原生主题与窗口背景，不要依赖它驱动渲染层 CSS（实测当前 Electron 的 renderer matchMedia 不会随它变化）。
- 深色变量与覆盖写在 `:root[data-theme="dark"]` 下，使用 CSS nesting；浅色变量在 `:root`。浅色模式主背景用 `--ambient-base`（暖色低白），深色模式使用深色单底，全局 `.app-shell` 只设置单色背景，不再叠加 `radial-gradient` / `linear-gradient` 光影；之前的多层 `--ambient-glow-*` / `--ambient-base-2` 已移除；侧栏 `--sidebar-bg` 也是单色，不要恢复线性渐变。`.duet-stage` 只使用单色 `--duet-stage-bg`，也不叠加径向光。浅色模式侧栏是暖色半透明单底、深色文字，深色模式侧栏保持深色单底；深色用户自己的消息气泡必须使用 `--user-bubble-bg`，不要复用 `--ink`。
- 选中的智能体/话题行 hover 必须保留选中底色（`--selected-bg`/`--selected-border`）；已经存在按话题缓存与 `peekThread`/预取逻辑，避免切换时 `.chat-loading` 闪一下。
- 系统窗口标题栏（Windows 顶栏）整体隐藏，应用图标和文字都不显示，仅保留右上角原生窗口控制按钮；Windows / Linux 使用 `titleBarStyle: 'hidden'` + 透明 `titleBarOverlay`，顶部 `.window-drag` 提供拖拽区域。窗口标题固定为「Echo智能体」供任务栏和 Alt+Tab 显示；不要恢复原生标题栏、按页面设置 `document.title`，也不要在渲染层写回 `Echo智能体 · 单人对话 / 设置` 这类标题。
- 浅色模式下 `.panel` / `.card` 不显示阴影，`.agent-card:hover` 也不添加投影；`--shadow-soft` / `--shadow-lift` 在浅色根变量中设为 `none`，深色变量保持柔和阴影。
- 设置页 API Key 状态标签 `.badge` 使用 `var(--radius-button)`（14px）圆角并保持约 30px 高度，不要改回 999px 胶囊。
- 确认框 `.confirm-dialog` 使用 `<dialog>` + `::backdrop` 居中，内部是 `.modal.confirm-card`。标题下和按钮上都不能有分隔线：`.confirm-card .modal-head` 去掉下边框，`.modal-foot` 去掉上边框并保持透明底。按钮顺序是「取消 / 确定」。
- 文案中文，语气克制，不夸大。
- 不要承诺“完全等同于本人”或“绝不上传”；语料确实会发送给 DeepSeek。
- 智能体库必须保留添加、删除、导入、导出入口；标题和导航使用「智能体库」。
- 单人对白不写“最多 80 条”之类的假限制；双人剧场的 80 轮是另一回事，保留。
- 侧边栏左下角只保留 API 状态，不要再放品牌标语（用户已要求移除「把你说过的话，交给另一个你」）。
- 智能体卡片、对话头部、对象列表都不要显示「N 字语料」。

## 11. 当前验证状态

**最近一轮验证状态（2026-12-24）**：已提权后真实启动 Electron 43.10.1 并运行 `npm run test:e2e`，主流程与补充边界全部通过；截图与运行产物保存在 `test/shots/`、`test/runs*/`。双人剧场测试在停止前等待至少 3 条已落定台词（`.duet-line:not(.is-draft)`）；期间数次在不同历史写入步骤出现 10 秒等待超时，单独重跑该流程均通过；需继续关注历史写入时序。未重新打包，`dist/` 仍为旧构建。端到端用例已同步更新：单人对话新增消息头高度（流式 vs 最终）与 `#chat-scroll` 滚动条占位断言；双人剧场新增运行期间 `.is-scroll-locked` / 滚轮阻止、结束后解锁与滚动条占位断言；创作灵感新增旁白文本光标、段首缩进、流式/最终段落间距与分隔间距一致、生成期间滚动锁 / 滚轮阻止、结束解锁与滚动条占位断言；角色台词断言新生成台词只保留第一句、删除末尾句号、问号/感叹号保留，旧数据不截断，单独的「。」仍不被清洗；单人/双人共用提示词和创作灵感台词提示词新增单句长度（约 60 字）、整条回复只能有一句且不能在句末标点后继续、只省略末尾句号、不得用空格/换行/直接拼接代替、句数和标点不模仿语料等断言，并断言旧的“正常情况不要在回复/台词末尾加句号”规则已移除；新增 `limitAssistantToOneSentence` 的句号/问号/感叹号/空格/换行/单独标点断言；话题栏新增标题与智能体名字同字号、话题/智能体小字 12px、标题与预览省略号的断言；设置页新增外观提示与模型/地址/数据说明已移除、说明小字统一 12px、隐私列表与 Key 状态说明同字号（同页 computed style 比较）、API 卡片内部靠上紧凑排列（`justify-content: flex-start`）、API 底部按钮行与右侧「打开数据目录」按钮底边对齐、设置区与 API/数据卡片底部对齐页面内容底边、数据目录行 `margin-top: 4px` 的断言；侧栏新增 API 状态胶囊已移除、窗口最小尺寸 1180×680 的断言；智能体库新增编辑与导出按钮样式相同的断言；双人剧场新增话题输入框缩短到约 96px、操作按钮仍贴底的断言。本轮完整运行主流程 27 项、补充边界 12 项全部通过。同日新增自动补充临时角色与润色导出的实际 E2E 覆盖后，补充边界共 13 项全部通过；主流程再次运行 27 项，第一次在已知的「删除话题写入历史」步骤超时，重跑后全部通过。

**创作灵感润色导出（旧格式验证，2026-12-24）**：旧版统一衔接格式曾随补充边界 E2E 通过；改为对白分类后的状态见下条。

**创作灵感自动补充临时角色（2026-12-24）**：功能已随补充边界 E2E 通过；当前角色弹窗选项标签统一为「允许根据场景自动添加临时角色」。测试使用本地 mock，未调用真实 DeepSeek API。

**2026-12-24 后续改动验证状态**：润色导出改为 `spoken` / `self` / `thought` 分类与不同衔接格式，代码、mock、E2E 用例和文档已更新；角色弹窗选项标签也统一为「允许根据场景自动添加临时角色」。本轮补充边界 E2E 重跑未获准（该轮第一次运行在角色标签断言处失败，标签随后已统一），因此润色分类改动尚未完成 E2E 复验。发布前需运行 `npm run test:e2e:extra` 并实测真实 DeepSeek 的对白分类。

已在 Windows 11（10.0.26300，x64）+ Electron 43.10.1 上真实启动并通过自动化端到端测试。当前受控构建环境无法初始化 Chromium OS 沙箱，所以运行和测试时加了 `--no-sandbox`；应用的 `contextIsolation: true` / `sandbox: true` / `nodeIntegration: false` 没有改动。DeepSeek 由 `test/mock-deepseek.js` 提供 `/models` 与 `/chat/completions` 的 SSE 响应，**没有调用真实 DeepSeek API**。

**创作灵感本轮验证状态**：新增的创作灵感功能已通过 `node --check`、store 读写桩测试（含 `kind: 'inspiration'` 历史记录的创建/读取/更新/删除、当前工作区 `historyId` 与空/合法 `historyId` 保存）、prompts 截断/防泄漏/文风与小说提纲检查以及 mock DeepSeek 响应检查，并把端到端用例（导航顺序、字段校验、前文概要与可选小说提纲弹窗输入、按场景自动调度、流式输出、换行/提示词过滤、角色台词新生成时的单句限制与末尾句号处理、单句与句末句号提示词约束、文风样本、小说提纲进入提示词、当前工作区与历史落盘、从历史载入继续续写、新建故事保留历史、删除历史记录、Markdown 导出、重启恢复等）写入了 `test/e2e-extra.js`；`test/e2e.js` 还新增了双人历史记录删除后原弹窗保持打开的断言、设置页外观卡片固定高度、普通页面文字默认箭头鼠标、输入框/聊天消息文本光标和聊天气泡文本光标的断言。该轮当时没有 Electron 启动提权，因此未复跑；后续已在 2026-12-23 完成真实 Electron 端到端测试（主流程与补充边界全部通过），但仍未重新执行 `npm run dist` / `npm run dist:appx`；`dist/` 下的安装包/AppX 仍是旧构建。

`npm run test:e2e` 已覆盖并通过：

- 启动初始化、页面加载、`window.echo` 暴露面（不再包含原生 `dialog` 接口）、渲染层无 `require`/`process`、CSP 阻断渲染层网络请求；系统标题栏为无框模式（`document.title` 与 `BrowserWindow.getTitle()` 都固定为「Echo智能体」，切到设置页后仍不变），窗口控制覆盖层可见且顶部 `.window-drag` 为 `drag` 区域，界面品牌名仍是「Echo智能体」；确认框为应用内 `<dialog>`（`aria-modal`、标题「请确认」、消息按段落渲染、取消/确定按钮，按钮 14px 圆角，标题下与按钮上均无分隔线，段间只加 `0.5em` 上间距、可见段间空白为普通行间空白的 2 倍），取消返回 `false`、确定返回 `true`；
- 设置保存、外观与 API 同列且外观位于 API 上方、外观卡片高度固定不被右列拉伸、API 卡片内部靠上紧凑排列、API 底部按钮行与右侧「打开数据目录」按钮底边对齐、左右两列设置卡片底部对齐、普通页面文字统一默认箭头鼠标且输入框/聊天对话消息保留文本光标、模型为原生下拉框（`<select>`，无自由输入，`appearance: base-select`，`::picker(select)` 圆角为 16px）、`safeStorage` 加密落盘（Windows 实测为 encrypted，`secrets.json` 不含明文 Key）、`/models` 连接测试 200/401、`deepseek-reasoner` 不发送 `temperature`；API Key 状态标签使用 14px 圆角且高度足以显示曲率；设置页不再有 `#settings-feedback`，连接测试在同一结果弹窗内从处理中切换到成功 / 失败；
- 结果提示与字段校验：设置保存 / 清除、测试连接、导入失败、聊天 API 500 与空回复都使用 `<dialog class="notice-dialog">` 结果提示（标题「操作成功 / 操作失败」、单按钮「知道了」），测试连接的处理中状态使用禁用的「知道了」按钮、显示「取消」按钮，至少停留约 650ms 后再在同一个弹窗内切换为成功 / 失败；取消连接测试后设置页操作恢复且不会再弹出该次结果；设置页连接测试 401 的失败结果同样使用结果弹窗；空表单保存不会弹结果提示，三个必填字段分别标红并显示字段错误，设置页 API 地址为空时同样直接标红字段，修正后错误标记消失；设置保存已有结果弹窗且不再叠加底部 `toast`；底部成功 / 失败悬浮提示仍保留给没有结果弹窗的操作；
- 外观与界面：未设置外观时默认 `theme: 'dark'` 且 `nativeTheme.themeSource === 'dark'`，显式选择后由 `themeExplicit` 保留；在设置页切换深色/浅色/跟随系统时 `settings.json`、`aria-checked`、`html[data-theme]`、主进程 `nativeTheme.themeSource` 和计算背景同步变化；浅色背景保持非纯白，浅色侧栏使用深色文字、深色侧栏使用浅色文字；浅色模式卡片阴影为 `none`，深色模式卡片仍保留柔和阴影；浅色与深色 `.app-shell` 都只有单色背景（`background-image` 为 `none`），侧栏也只有单色背景（`background-image` 为 `none`），不再定义或使用 `--ambient-glow-*`；通过 `page.emulateMedia` 验证“跟随系统”下的明暗切换；底部成功提示为 14px 圆角，浅色模式为绿色底、深色模式为暖色墨底，并保留鼠尾草色小圆点；静态页面、动态聊天页与历史弹窗中不存在 `title` 悬浮提示属性；首次从其他页面切到双人剧场时使用与其他页面相同的 `page-in` 动画，没有暂停/延迟；
- 智能体新建/编辑/删除、示例语料、头像上传裁切压缩为 WebP、头像格式错误使用结果提示且不保留红色内联 hint、JSON v1 导出/导入（非法 JSON 与错误版本导入使用结果提示）、编辑弹窗 textarea 不显示原生缩放把手、编辑弹窗纵向铺满且上下等距、身份与人物设定和聊天记录框等高并随弹窗拉伸、底部只保留主按钮且无取消按钮、删除智能体后历史仍保留并可只读打开；初始无智能体时 `.page--empty` 空状态卡片铺满页面剩余高度、内容纵向居中；滚动时 `.is-scrolling` 显示、停止约 900ms 后隐藏，滑块 6px 满宽并贴右侧边线，且不设置会让 Chromium 忽略自定义滚动条的标准 `scrollbar-width`；
- 单人对话：左中右三栏（智能体列、话题列、聊天列）的位置关系，三栏共用同一个 `.panel` 且列间距为 0；所有按钮使用统一的 14px 圆角；流式回复、发送与停止共用同一个按钮（生成中显示停止图标并返回发送状态）、停止生成保留部分内容、API 500 错误提示与空回复提示都以结果弹窗显示；首条助手回复后发起标题总结请求（首轮首条消息、`max_tokens` 128、不照抄首条消息；reasoner 也不发送 `temperature`），标题写入历史索引且旧话题/已有话题不重复触发；头像在上、气泡在下，气泡圆角统一为 14px，无小尾巴、无阴影；智能体短回复气泡随内容收缩，不被名字/时间行撑宽；浅色模式用户气泡为浅暖桃色、深色文字，深色模式保持暖棕气泡、浅色文字，头像与气泡异色；选中的智能体/话题行 hover 保持底色不变白，未选中行 hover 使用与侧栏相同的浅色反馈；每个智能体各有独立话题并保存到 `history`，旧话题不清空，新话题草稿不提前写盘，点击新话题后输入框保持焦点/可直接输入，新话题空状态不显示「TA 会用你教给它的语气回应。对话只保存在本机。」，话题可切换、重命名、删除；进入页面时输入框自动聚焦、输入框空态无内部滚动条、打开/切换/返回对话页时定位到最新消息、页面刷新后记录仍在；不再显示语料字数；智能体回复的短句换行和空行在流式预览、气泡显示和保存前被折叠，历史读取仍一致，用户自己输入的 `Shift+Enter` 换行保留；
- 双人剧场：首句无等待、按发言间隔交替、提前结束、到点自动结束、结束后不再追加发言、无 Key 时禁用开始并提示；导演台和舞台共用同一个 `.panel` 且列间距为 0，所有按钮使用 14px 圆角；每场保存为 `history` 的 `duet` 场次，历史记录弹窗纵向铺满可用高度；页头历史列表可只读显示冻结场次，不显示「返回当前舞台」，回放时开始按钮保持可见但禁用，历史按钮名称始终为「历史记录」，页面默认恢复最近一场有对白的冻结场次；A/B 下拉框同样为 `base-select` + 16px 圆角 picker 和自定义圆角箭头，选择框与 picker 同宽、间距 6px；导演台不显示轮数/间隔说明和 API/本地计时提示；倒计时框沿用舞台背景、使用细边框且无阴影；舞台 B 人物卡与 A 镜像（B 角标在右上、A 在左上）；导演台交换按钮与 A/B 选择框的垂直中点对齐；对白头像在上、气泡在下，气泡圆角统一为 14px、无小尾巴、无阴影；双人舞台只使用单色背景、不叠加径向光；到点自动结束后对白区滚动条仍停在最底部；结束后不再显示结束提示条；
- 旧版 `chats.json` 首次启动迁移为单人话题（标题/消息/快照正确，原文件保留）；异常退出遗留的 `running` 双人场次在重启时标记为 `interrupted`，已有对白保留；
- 提示词防护：语料里的 `</sample_messages>` 被转义、注入规则仍保留、上下文裁剪上限、HTML 转义；按「说话人：内容」只提取本人发言，覆盖显式「语料中的你」、未填写时识别「我」、身份不匹配回退、智能体名称回退、多别名、朴素语料/无本人标签时回退原始语料；提示词包含语料仅作说话风格而非话题/经历/记忆、回复必须连续成段、真人聊天真实感和最后的角色锚点，并已移除“消息拆分方式”等诱导逐行回复的措辞；
- 阻止顶层导航到本地 `file://` 页面（拖入文件等同类导航也会被阻止）；
- 应用重启后智能体数据仍在；导出 JSON 的 `generator` 是 `Echo智能体`。
- 隐私政策与许可证随源码和应用包分发；`LICENSE` 为 MIT。

确认弹窗：测试通过 `test/confirm-helper.js` 注入的 MutationObserver 自动点击应用内 `<dialog>` 的「确定」；它也会自动点击结果提示的「知道了」并把标题 / 消息记录到 `window.__echoNotices`，相关测试会临时设置 `window.__echoNoticeAutoAccept = false` 后直接检查 `<dialog class="notice-dialog">`。不拦截或替换主进程原生对话框；专门步骤会关闭自动点击，检查确认框与结果提示框。不要再依赖 Playwright 的 `dialog` 事件（它只捕获 `window.alert/confirm`）；测试中也不应再出现 `window.confirm()` 或 `dialog.showMessageBoxSync`。

`npm start` 已实测启动成功。在默认 `%APPDATA%\echo-agents` 不可写的受限环境中，`scripts/start.js` 会在启动 Electron 前探测到并传递 `--user-data-dir=<项目>/.echo-data`；此时窗口正常打开（系统标题栏隐藏、无图标和文字，窗口标题为「Echo智能体」），通过 CDP 调用 `window.echo.settings.save` 能写入 `settings.json` 与 `secrets.json`（`secrets.json` 为 safeStorage 密文）。AppData 可写时仍优先使用 `%APPDATA%\echo-agents`。注意：Chromium 在加载 `main.js` 前就需要可写的 userData，所以仅靠 `main.js` 的回退不够，启动包装器必须先处理。

打包：`npm run dist` 已成功生成 `dist/Echo智能体 Setup 0.2.0.exe`（92,332,042 字节，约 88.0 MiB，Electron 43.10.1，未签名）与 `dist/win-unpacked/`。`scripts/package.js` 绕开运行 NSIS 中间安装器、改用 `UninstallerReader` 提取卸载器；此前该步骤在当前环境报 `Error writing temporary file`。产物瘦身后仅保留 `zh-CN`/`en-US` locale、`compression: maximum`，`afterPack` 删除 `dxcompiler.dll` / `dxil.dll`；早期把安装包从约 97 MB 降到 83 MB，升级 Electron 后当前约 88.0 MB。`dist/win-unpacked` 已用 Playwright 从当前中文路径真实启动验证：`version` 为 0.2.0、userData 指向隔离测试目录且可由 `ECHO_USER_DATA_DIR` 控制、`window.Echo` / `window.echo.history` 与四个导航入口正常、设置页版本与外观选项正常、无 `title` 悬浮提示、首次切入双人剧场仍运行 `page-in`；最终打包版在单人对话和设置页的 `document.title` 与 `BrowserWindow.getTitle()` 均固定为「Echo智能体」，Window Controls Overlay 可见且顶部 `.window-drag` 为 `drag` 区域。早期 Electron 版本曾出现中文路径下以 `0xC0000005` 退出的情况；当前 Electron 43.10.1 实测可从中文路径启动。此前 0.1.0 已在用户 Windows 11 机器上实际安装验证（无 SmartScreen/NSIS 报错）；0.2.0 的 NSIS 安装/卸载和商店安装仍待验证。

Microsoft Store 包：`npm run dist:appx` 已成功生成 `dist/EchoAgent-0.2.0.appx`（134,645,925 字节，约 128.4 MiB，未签名；`Identity Name=vilotime.Echo`、Publisher `CN=4BC33F89-045B-41D3-84D2-C2BCC5B80B55`、版本 `0.2.0.0`；清单确认包含 `runFullTrust`，内置程序仍为 `Echo智能体.exe`，`BackgroundColor="#c35635"`）。解包检查：包内 70 个 `assets/` 图标、`resources.pri` 及各 scale PRI 齐全；`Square44x44Logo.targetsize-*` 共 42 个（含 14 个默认、14 个 `_altform-unplated`、14 个 `_altform-lightunplated`）；`StoreLogo` 和 `store/listing-logo-300.png` 四角 alpha 均为 255（不透明），目标尺寸 unplated 图标四角保持透明；`icon.ico` 含 15 个尺寸。本环境无法验证 Partner Center 上传后的商店安装、商店预览和真实任务栏渲染；需要在 Partner Center 重新上传新包和 `store/listing-logo-300.png` 后确认。

仍未验证：

- 真实 DeepSeek API（真实 SSE、reasoner、限流/余额错误、代理）；目前只测了本地 mock；
- 系统原生文件对话框的真实点击流程（测试通过替换主进程 `dialog.showSaveDialog` / `showOpenDialog` 返回值完成导出/导入）；
- NSIS 安装包的真实安装/卸载、SmartScreen 提示，以及 macOS DMG、Linux AppImage 的打包和运行；
- 不带 `--no-sandbox` 的标准桌面启动（受控环境会崩溃，需要在普通用户环境确认）；
- 双人计时器在窗口最小化 / 系统休眠下的行为；
- 真实大体积数据（非常大的单个历史话题文件、200,000 字语料 + 30 条上下文）下的性能。

## 12. 已知缺口 / 下一步

1. 在干净/普通 Windows 环境验证 `dist/Echo智能体 Setup 0.2.0.exe` 的安装与卸载；用真实 DeepSeek API 做一次回归（包括 reasoner 与错误路径）；确认不带 `--no-sandbox` 的启动。
2. 继续完善双人剧场导出（当前已支持导出当前舞台或回放场次的 Markdown）。
3. 增加跨智能体/双人场次的历史搜索与文本导出；目前已有按智能体分组的单人话题列表和双人场次列表。
4. 增加安装包签名；应用图标已提供（`build/icon.*` 由 `build/make-icon.py` 生成）。上传 `dist/EchoAgent-0.2.0.appx` 到 Partner Center 完成商店认证，并同时上传 `store/listing-logo-300.png` 到商店列表的 300×300 图标位置；由真实 Windows 安装/启动验证任务栏、商店预览和深色主题图标。
5. 性能：单个话题特别长时，每次保存仍会重写该话题的完整文件；可改追加日志或分段存储。
6. 可选：把单人对话发送给模型的上下文条数提升，但需关注 DeepSeek 上下文限制和成本。
7. 如果最终需要鸿蒙原生运行：当前工程只有桌面 Electron 主进程，需要 ArkWeb/ArkUI 迁移或兼容容器；渲染层是原生 HTML/CSS/JS，相对容易复用。
8. 已有端到端测试：`npm run test:e2e`（`test/e2e.js`、`test/e2e-extra.js`，使用真实 Electron 与本地 mock DeepSeek，测试依赖只在 devDependencies，不进生产包）。仍可补充纯函数单测（可用 Node 内置 `node:test`）：`main/api-url.js`、`main/deepseek.js` 的 SSE 解析、`js/prompts.js` 的裁剪/转义最适合先写。

## 13. 代码风格

- 2 空格缩进，单引号，不加分号（现有文件一致）。
- 渲染层 IIFE 开头 `'use strict'`。
- 主进程模块用 `module.exports = { ... }`。
- `camelCase` 函数，`UPPER_SNAKE` 常量；CSS 类用 kebab-case。
- 不引入 lodash、dayjs、图标库等依赖；图标和工具在本地。
- 保持界面文案中文、简洁。
- 修改关键行为时同步 README 与 AGENTS.md。

---

**最后提醒：** 这个项目特意保持原生、扁平、少依赖。不要为了“工程化”重新引入 `src/`、打包器、前端框架或 TypeScript，除非用户明确要求。`index.html` 必须留在项目根目录。
