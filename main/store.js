'use strict'

const { app, safeStorage } = require('electron')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const {
  DEFAULT_BASE_URL,
  DEFAULT_MODEL,
  normalizeApiBaseUrl,
  normalizeModelName
} = require('./api-url')

const MAX_AVATAR_DATA_URL_CHARS = 2_000_000
const MAX_CHAT_LOG_CHARS = 200_000
const MAX_AGENT_FILE_BYTES = 8_000_000
const AGENT_FORMAT = 'echo-agent'
const AGENT_FORMAT_VERSION = 1
const AVATAR_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/
const DEFAULT_AVATAR_COLOR = '#C8553D'
const HISTORY_VERSION = 1
const INSPIRATION_VERSION = 1
const MAX_INSPIRATION_PRIOR_CHARS = 500_000
const MAX_INSPIRATION_OUTLINE_CHARS = 500_000
const MAX_INSPIRATION_SEGMENT_CHARS = 50_000
const THREAD_ID_RE = /^[A-Za-z0-9_-]{8,100}$/
const MAX_THREAD_TITLE_CHARS = 60
const AUTO_TITLE_CHARS = 32
const MAX_THREAD_PREVIEW_CHARS = 80
const DUET_STATUSES = new Set(['running', 'done', 'interrupted'])
const DUET_FINISH_REASONS = new Set([
  'time',
  'user',
  'limit',
  'error',
  'interrupted'
])
const THEME_VALUES = new Set(['system', 'light', 'dark'])
const DEFAULT_THEME = 'dark'

function normalizeTheme(value) {
  return THEME_VALUES.has(value) ? value : DEFAULT_THEME
}

/* ------------------------------------------------------------------ */
/* 基础文件工具                                                        */
/* ------------------------------------------------------------------ */

function dataDir() {
  return app.getPath('userData')
}

function agentsPath() {
  return path.join(dataDir(), 'agents.json')
}

function settingsPath() {
  return path.join(dataDir(), 'settings.json')
}

function secretsPath() {
  return path.join(dataDir(), 'secrets.json')
}

function chatsPath() {
  return path.join(dataDir(), 'chats.json')
}

function inspirationPath() {
  return path.join(dataDir(), 'inspiration.json')
}

function historyDir() {
  return path.join(dataDir(), 'history')
}

function historyIndexPath() {
  return path.join(historyDir(), 'index.json')
}

function historyThreadsDir() {
  return path.join(historyDir(), 'threads')
}

function historyThreadPath(id) {
  return path.join(historyThreadsDir(), `${id}.json`)
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

async function readJsonFile(filePath, fallback) {
  try {
    const text = await fs.readFile(filePath, 'utf8')
    if (!text.trim()) return fallback
    return JSON.parse(text)
  } catch (error) {
    if (error && error.code === 'ENOENT') return fallback

    if (error instanceof SyntaxError) {
      // 不静默丢弃用户数据：损坏文件改名备份，再以空数据启动。
      const backupPath = `${filePath}.broken-${Date.now()}`
      await fs.rename(filePath, backupPath).catch(() => undefined)
      console.error(`[store] ${filePath} 无法解析，已备份到 ${backupPath}`)
      return fallback
    }

    throw error
  }
}

async function writeJsonFile(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
  try {
    await fs.writeFile(tempPath, JSON.stringify(value, null, 2), {
      encoding: 'utf8',
      mode: 0o600
    })
    await fs.rename(tempPath, filePath)
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => undefined)
    if (
      error &&
      (error.code === 'EPERM' || error.code === 'EACCES' || error.code === 'EROFS')
    ) {
      const wrapped = new Error(
        `无法写入本机数据目录（${dataDir()}）：${error.code}。请检查目录权限，或设置环境变量 ECHO_USER_DATA_DIR 指向一个可写目录。`
      )
      wrapped.code = error.code
      throw wrapped
    }
    throw error
  }
}

/** 串行化所有写操作，避免多个 IPC 同时保存时互相覆盖。 */
let writeChain = Promise.resolve()

function serialize(task) {
  const run = writeChain.then(
    () => task(),
    () => task()
  )
  writeChain = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

/* ------------------------------------------------------------------ */
/* 字段清洗与校验                                                      */
/* ------------------------------------------------------------------ */

function asText(value) {
  return typeof value === 'string' ? value : ''
}

function boundedText(value, label, max, required = false) {
  const text = asText(value).trim()
  if (required && !text) throw new Error(`请填写${label}。`)
  if (text.length > max) throw new Error(`${label}过长（最多 ${max} 个字符）。`)
  return text
}

function normalizeAvatar(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string') throw new Error('头像数据格式无效，请重新上传。')
  if (value.length > MAX_AVATAR_DATA_URL_CHARS) {
    throw new Error('头像图片过大，请换一张更小的图片。')
  }
  if (!AVATAR_DATA_URL_RE.test(value)) {
    throw new Error('头像只支持 PNG、JPEG 或 WebP 图片。')
  }
  return value
}

function normalizeColor(value) {
  const color = asText(value).trim()
  if (!HEX_COLOR_RE.test(color)) {
    throw new Error('头像底色格式无效，应为 #RRGGBB。')
  }
  return color
}

function storedAgent(value) {
  if (!isRecord(value)) return null

  const id = asText(value.id).trim()
  const name = asText(value.name).trim()
  if (!id || !name) return null

  const now = new Date().toISOString()
  const rawAvatar = value.avatarDataUrl
  const safeAvatar =
    typeof rawAvatar === 'string' &&
    rawAvatar.length <= MAX_AVATAR_DATA_URL_CHARS &&
    AVATAR_DATA_URL_RE.test(rawAvatar)
      ? rawAvatar
      : null
  const color = asText(value.avatarColor)

  return {
    id,
    name: name.slice(0, 80),
    avatarDataUrl: safeAvatar,
    avatarEmoji: asText(value.avatarEmoji).slice(0, 16),
    avatarColor: HEX_COLOR_RE.test(color) ? color : DEFAULT_AVATAR_COLOR,
    personality: asText(value.personality).slice(0, 4000),
    chatLog: asText(value.chatLog).slice(0, MAX_CHAT_LOG_CHARS),
    ownerAlias: asText(value.ownerAlias).slice(0, 60),
    createdAt:
      typeof value.createdAt === 'string' && value.createdAt
        ? value.createdAt
        : now,
    updatedAt:
      typeof value.updatedAt === 'string' && value.updatedAt
        ? value.updatedAt
        : now
  }
}

/* ------------------------------------------------------------------ */
/* 智能体                                                              */
/* ------------------------------------------------------------------ */

async function listAgents() {
  const raw = await readJsonFile(agentsPath(), [])
  if (!Array.isArray(raw)) return []

  const seen = new Set()
  const result = []
  for (const item of raw) {
    const agent = storedAgent(item)
    if (!agent || seen.has(agent.id)) continue
    seen.add(agent.id)
    result.push(agent)
  }
  return result
}

async function saveAgent(input) {
  if (!isRecord(input)) throw new Error('智能体数据格式无效。')

  return serialize(async () => {
    const agents = await listAgents()
    const id = typeof input.id === 'string' ? input.id.trim() : ''
    const existing = id ? agents.find((agent) => agent.id === id) : null
    if (id && !existing) {
      throw new Error('要编辑的智能体不存在，可能已被删除。')
    }

    const name = boundedText(input.name, '名称', 40, true)
    const personality = boundedText(input.personality, '身份与人物设定', 4000, true)
    const chatLog = boundedText(
      input.chatLog,
      '聊天语录 / 聊天记录',
      MAX_CHAT_LOG_CHARS,
      true
    )
    const ownerAlias = boundedText(input.ownerAlias, '语料中的你', 60)
    const avatarEmoji = boundedText(input.avatarEmoji, '头像表情', 16)

    const now = new Date().toISOString()
    const fields = {
      name,
      avatarDataUrl: normalizeAvatar(input.avatarDataUrl),
      avatarEmoji,
      avatarColor: normalizeColor(input.avatarColor),
      personality,
      chatLog,
      ownerAlias
    }

    const record = existing
      ? { ...existing, ...fields, updatedAt: now }
      : {
          id: randomUUID(),
          ...fields,
          createdAt: now,
          updatedAt: now
        }

    const next = existing
      ? agents.map((agent) => (agent.id === record.id ? record : agent))
      : [...agents, record]
    await writeJsonFile(agentsPath(), next)
    return record
  })
}

async function deleteAgent(id) {
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('缺少要删除的智能体 id。')
  }

  return serialize(async () => {
    const agents = await listAgents()
    const next = agents.filter((agent) => agent.id !== id)
    if (next.length === agents.length) return false
    await writeJsonFile(agentsPath(), next)
    // 历史话题/场次默认保留，使用快照显示；用户可在历史列表中单独删除。
    return true
  })
}

/* ------------------------------------------------------------------ */
/* 历史话题 / 场次：index + 每话题一个文件                             */
/* ------------------------------------------------------------------ */

function cleanInlineText(value) {
  return asText(value).replace(/\s+/g, ' ').trim()
}

function clipInlineText(value, max) {
  const text = cleanInlineText(value)
  if (!text) return ''
  return text.length > max ? text.slice(0, max - 1) + '…' : text
}

function safeTimestamp(value, fallback) {
  if (typeof value === 'string' && value) {
    const time = Date.parse(value)
    if (Number.isFinite(time)) return new Date(time).toISOString()
  }
  return fallback
}

function snapshotOfAgent(agent, fallbackId) {
  const id = agent && agent.id ? agent.id : fallbackId
  const color =
    agent && HEX_COLOR_RE.test(asText(agent.avatarColor))
      ? agent.avatarColor
      : DEFAULT_AVATAR_COLOR
  return {
    id,
    name: (agent && agent.name ? String(agent.name) : '已删除的智能体').slice(0, 80),
    avatarEmoji: agent ? asText(agent.avatarEmoji).slice(0, 16) : '',
    avatarColor: color
  }
}

function normalizeAgentSnapshot(value, fallbackId) {
  if (!isRecord(value)) return snapshotOfAgent(null, fallbackId)
  return snapshotOfAgent(value, fallbackId)
}

function normalizeChatMessage(value) {
  if (!isRecord(value)) return null
  if (value.role !== 'user' && value.role !== 'assistant') return null
  if (typeof value.content !== 'string' || !value.content.trim()) return null
  const now = new Date().toISOString()
  return {
    id:
      typeof value.id === 'string' && value.id.trim()
        ? value.id
        : randomUUID(),
    role: value.role,
    content: value.content,
    createdAt: safeTimestamp(value.createdAt, now)
  }
}

function normalizeDuetMessage(value) {
  if (!isRecord(value)) return null
  const agentId = asText(value.agentId).trim()
  if (!agentId) return null
  if (typeof value.content !== 'string' || !value.content.trim()) return null
  const now = new Date().toISOString()
  return {
    id:
      typeof value.id === 'string' && value.id.trim()
        ? value.id
        : randomUUID(),
    agentId,
    content: value.content,
    createdAt: safeTimestamp(value.createdAt, now)
  }
}

function emptyInspiration() {
  return {
    version: INSPIRATION_VERSION,
    historyId: '',
    priorText: '',
    outline: '',
    castIds: [],
    allowExtraCast: false,
    segments: [],
    updatedAt: ''
  }
}

function normalizeInspirationSegment(value, strict) {
  if (!isRecord(value)) {
    if (strict) throw new Error('续写草稿包含无效的段落。')
    return null
  }
  const type = asText(value.type).trim()
  if (type !== 'scene' && type !== 'narration' && type !== 'dialogue') {
    if (strict) throw new Error('续写草稿的段落类型无效。')
    return null
  }
  if (typeof value.content !== 'string' || !value.content.trim()) {
    if (strict) throw new Error('续写草稿包含空段落。')
    return null
  }
  const content = value.content.trim()
  if (content.length > MAX_INSPIRATION_SEGMENT_CHARS) {
    if (strict) {
      throw new Error(
        `续写段路过长（最多 ${MAX_INSPIRATION_SEGMENT_CHARS} 个字符）。`
      )
    }
    return null
  }
  const now = new Date().toISOString()
  const segment = {
    id:
      typeof value.id === 'string' && value.id.trim()
        ? value.id.trim()
        : randomUUID(),
    type,
    content,
    createdAt: safeTimestamp(value.createdAt, now)
  }
  if (type === 'dialogue') {
    const agentId = asText(value.agentId).trim()
    if (!agentId) {
      if (strict) throw new Error('角色台词缺少智能体标识。')
      return null
    }
    segment.agentId = agentId
    segment.agent = normalizeAgentSnapshot(value.agent, agentId)
  }
  return segment
}

async function getInspiration() {
  const raw = await readJsonFile(inspirationPath(), null)
  if (!isRecord(raw)) return emptyInspiration()
  const priorText =
    typeof raw.priorText === 'string'
      ? raw.priorText.slice(0, MAX_INSPIRATION_PRIOR_CHARS)
      : ''
  const outline =
    typeof raw.outline === 'string'
      ? raw.outline.slice(0, MAX_INSPIRATION_OUTLINE_CHARS)
      : ''
  const castIds = []
  if (Array.isArray(raw.castIds)) {
    for (const id of raw.castIds) {
      const text = asText(id).trim()
      if (text && !castIds.includes(text)) castIds.push(text)
    }
  }
  const segments = []
  if (Array.isArray(raw.segments)) {
    for (const item of raw.segments) {
      const segment = normalizeInspirationSegment(item, false)
      if (segment) segments.push(segment)
    }
  }
  return {
    version: INSPIRATION_VERSION,
    historyId:
      typeof raw.historyId === 'string' && THREAD_ID_RE.test(raw.historyId)
        ? raw.historyId
        : '',
    priorText,
    outline,
    castIds,
    allowExtraCast: raw.allowExtraCast === true,
    segments,
    updatedAt: safeTimestamp(raw.updatedAt, '')
  }
}

async function saveInspiration(input) {
  if (!isRecord(input)) throw new Error('创作灵感草稿格式无效。')
  const priorText =
    typeof input.priorText === 'string' ? input.priorText : ''
  if (priorText.length > MAX_INSPIRATION_PRIOR_CHARS) {
    throw new Error(
      `前文概要过长（最多 ${MAX_INSPIRATION_PRIOR_CHARS.toLocaleString('en-US')} 个字符）。`
    )
  }
  const outline = typeof input.outline === 'string' ? input.outline : ''
  if (input.outline !== undefined && typeof input.outline !== 'string') {
    throw new Error('小说提纲格式无效。')
  }
  if (outline.length > MAX_INSPIRATION_OUTLINE_CHARS) {
    throw new Error(
      `小说提纲过长（最多 ${MAX_INSPIRATION_OUTLINE_CHARS.toLocaleString('en-US')} 个字符）。`
    )
  }
  if (input.castIds !== undefined && !Array.isArray(input.castIds)) {
    throw new Error('登场角色列表格式无效。')
  }
  if (
    input.allowExtraCast !== undefined &&
    typeof input.allowExtraCast !== 'boolean'
  ) {
    throw new Error('自动补充角色选项格式无效。')
  }
  if (input.segments !== undefined && !Array.isArray(input.segments)) {
    throw new Error('续写内容列表格式无效。')
  }
  const castIds = []
  for (const id of input.castIds || []) {
    const text = asText(id).trim()
    if (text && !castIds.includes(text)) castIds.push(text)
  }
  const segments = (input.segments || []).map((item) =>
    normalizeInspirationSegment(item, true)
  )
  const historyId =
    input.historyId === undefined
      ? ''
      : typeof input.historyId === 'string' &&
          (input.historyId === '' || THREAD_ID_RE.test(input.historyId))
        ? input.historyId
        : null
  if (historyId === null) {
    throw new Error('创作灵感的历史记录标识无效。')
  }
  const state = {
    version: INSPIRATION_VERSION,
    historyId,
    priorText,
    outline,
    castIds,
    allowExtraCast: input.allowExtraCast === true,
    segments,
    updatedAt: new Date().toISOString()
  }
  return serialize(async () => {
    await writeJsonFile(inspirationPath(), state)
    return state
  })
}

function normalizeThreadMessages(kind, messages, allowedAgentIds) {
  if (!Array.isArray(messages)) throw new Error('话题消息格式无效。')
  if (kind === 'inspiration') {
    return messages.map((item) => {
      const segment = normalizeInspirationSegment(item, true)
      if (!segment) throw new Error('创作灵感记录里包含无效的段落。')
      return segment
    })
  }
  const allowed = new Set(allowedAgentIds || [])
  return messages.map((item) => {
    const message =
      kind === 'duet' ? normalizeDuetMessage(item) : normalizeChatMessage(item)
    if (!message) throw new Error('话题记录里包含无效的消息。')
    if (kind === 'duet' && allowed.size && !allowed.has(message.agentId)) {
      throw new Error('对白中有不属于这场对谈的智能体。')
    }
    return message
  })
}

function singleThreadTitle(messages) {
  const first =
    messages.find((message) => message.role === 'user') || messages[0]
  return clipInlineText(first && first.content, AUTO_TITLE_CHARS) || '新话题'
}

function duetThreadTitle(agents, scenario) {
  const scene = clipInlineText(scenario, AUTO_TITLE_CHARS)
  if (scene) return scene
  const names = agents
    .map((agent) => cleanInlineText(agent.name))
    .filter(Boolean)
  return clipInlineText(names.join(' × '), AUTO_TITLE_CHARS) || '双人场次'
}

function threadPreview(messages) {
  const last = messages[messages.length - 1]
  return clipInlineText(last && last.content, MAX_THREAD_PREVIEW_CHARS)
}

function singleThreadEntry(id, agent, messages, now) {
  return {
    id,
    kind: 'single',
    title: singleThreadTitle(messages),
    agentId: agent.id,
    agent,
    preview: threadPreview(messages),
    messageCount: messages.length,
    createdAt: messages[0] ? messages[0].createdAt : now,
    updatedAt: messages[messages.length - 1]
      ? messages[messages.length - 1].createdAt
      : now
  }
}

function duetThreadEntry(id, agents, options, messages, now) {
  return {
    id,
    kind: 'duet',
    title: duetThreadTitle(agents, options.scenario),
    agents,
    scenario: options.scenario,
    durationMinutes: options.durationMinutes,
    intervalSeconds: options.intervalSeconds,
    status: options.status,
    finishReason: options.finishReason || null,
    endedAt: options.endedAt || null,
    error: options.error || '',
    preview: threadPreview(messages),
    messageCount: messages.length,
    createdAt: now,
    updatedAt: now
  }
}

function inspirationThreadTitle(priorText, messages) {
  const fromPrior = clipInlineText(
    typeof priorText === 'string' ? priorText.slice(0, 400) : '',
    AUTO_TITLE_CHARS
  )
  if (fromPrior) return fromPrior
  const first = messages.find((message) => message && message.content)
  return clipInlineText(first && first.content, AUTO_TITLE_CHARS) || '创作灵感'
}

function inspirationThreadPreview(priorText, messages) {
  if (messages.length) {
    return clipInlineText(
      messages[messages.length - 1].content,
      MAX_THREAD_PREVIEW_CHARS
    )
  }
  return clipInlineText(
    typeof priorText === 'string' ? priorText.slice(-400) : '',
    MAX_THREAD_PREVIEW_CHARS
  )
}

function normalizeThreadCasts(value) {
  const casts = []
  if (Array.isArray(value)) {
    for (const item of value) {
      const snapshot = normalizeAgentSnapshot(
        item,
        asText(item && item.id).trim()
      )
      if (snapshot.id) casts.push(snapshot)
    }
  }
  return casts
}

function inspirationThreadEntry(id, casts, priorText, messages, now) {
  return {
    id,
    kind: 'inspiration',
    title: inspirationThreadTitle(priorText, messages),
    casts,
    preview: inspirationThreadPreview(priorText, messages),
    messageCount: messages.length,
    createdAt: now,
    updatedAt: now
  }
}

function normalizeThreadEntry(value, now) {
  if (!isRecord(value)) return null
  const id = asText(value.id).trim()
  if (!THREAD_ID_RE.test(id)) return null
  const kind = value.kind
  if (kind !== 'single' && kind !== 'duet' && kind !== 'inspiration') return null

  const defaultTitle =
    kind === 'single'
      ? '新话题'
      : kind === 'duet'
        ? '双人场次'
        : '创作灵感'
  const base = {
    id,
    kind,
    title:
      clipInlineText(value.title, MAX_THREAD_TITLE_CHARS) || defaultTitle,
    preview: clipInlineText(value.preview, MAX_THREAD_PREVIEW_CHARS),
    messageCount:
      Number.isInteger(value.messageCount) && value.messageCount >= 0
        ? value.messageCount
        : 0,
    createdAt: safeTimestamp(value.createdAt, now),
    updatedAt: safeTimestamp(value.updatedAt, now)
  }

  if (kind === 'single') {
    const agentId = asText(value.agentId).trim()
    if (!agentId) return null
    return {
      ...base,
      agentId,
      agent: normalizeAgentSnapshot(value.agent, agentId)
    }
  }

  if (kind === 'inspiration') {
    return {
      ...base,
      casts: normalizeThreadCasts(value.casts)
    }
  }

  const agents = []
  if (Array.isArray(value.agents)) {
    for (const item of value.agents) {
      const snapshot = normalizeAgentSnapshot(
        item,
        asText(item && item.id).trim()
      )
      if (snapshot.id) agents.push(snapshot)
    }
  }
  return {
    ...base,
    agents,
    scenario: asText(value.scenario).slice(0, 200),
    durationMinutes: Number.isInteger(value.durationMinutes)
      ? value.durationMinutes
      : 5,
    intervalSeconds: Number.isInteger(value.intervalSeconds)
      ? value.intervalSeconds
      : 5,
    status: DUET_STATUSES.has(value.status) ? value.status : 'done',
    finishReason: DUET_FINISH_REASONS.has(value.finishReason)
      ? value.finishReason
      : null,
    endedAt:
      typeof value.endedAt === 'string' && value.endedAt
        ? safeTimestamp(value.endedAt, now)
        : null,
    error: asText(value.error).slice(0, 1000)
  }
}

async function readHistoryIndex(now = new Date().toISOString()) {
  const raw = await readJsonFile(historyIndexPath(), null)
  if (!isRecord(raw) || !Array.isArray(raw.threads)) return []
  const threads = []
  for (const item of raw.threads) {
    const entry = normalizeThreadEntry(item, now)
    if (entry) threads.push(entry)
  }
  return threads
}

async function writeHistoryIndex(threads) {
  await writeJsonFile(historyIndexPath(), {
    version: HISTORY_VERSION,
    threads
  })
}

async function writeThreadFile(id, kind, messages, extra) {
  const document = {
    version: HISTORY_VERSION,
    kind,
    messages
  }
  if (extra && typeof extra === 'object') Object.assign(document, extra)
  await writeJsonFile(historyThreadPath(id), document)
}

async function readLegacyChats() {
  const raw = await readJsonFile(chatsPath(), {})
  if (!isRecord(raw)) return {}
  const result = {}
  for (const [agentId, messages] of Object.entries(raw)) {
    if (!agentId || !Array.isArray(messages)) continue
    result[agentId] = messages
      .map(normalizeChatMessage)
      .filter(Boolean)
  }
  return result
}

async function initializeHistory() {
  const now = new Date().toISOString()
  const legacy = await readLegacyChats()
  const agents = await listAgents()
  const agentById = new Map(agents.map((agent) => [agent.id, agent]))
  const threads = []

  for (const [agentId, messages] of Object.entries(legacy)) {
    if (!messages.length) continue
    const id = 'thr-' + randomUUID()
    const agent = snapshotOfAgent(agentById.get(agentId), agentId)
    const entry = singleThreadEntry(id, agent, messages, now)
    await writeThreadFile(id, 'single', messages)
    threads.push(entry)
  }

  await writeHistoryIndex(threads)
}

let historyInitPromise = null

function ensureHistory() {
  if (!historyInitPromise) {
    historyInitPromise = (async () => {
      let exists = true
      try {
        await fs.access(historyIndexPath())
      } catch (error) {
        if (!error || error.code !== 'ENOENT') throw error
        exists = false
      }
      if (!exists) await serialize(initializeHistory)
    })().catch((error) => {
      historyInitPromise = null
      throw error
    })
  }
  return historyInitPromise
}

let historyRecoveryPromise = null

function recoverInterruptedDuetThreads() {
  if (!historyRecoveryPromise) {
    historyRecoveryPromise = serialize(async () => {
      const now = new Date().toISOString()
      const threads = await readHistoryIndex(now)
      let changed = false
      for (const thread of threads) {
        if (thread.kind === 'duet' && thread.status === 'running') {
          thread.status = 'done'
          thread.finishReason = 'interrupted'
          thread.endedAt = now
          changed = true
        }
      }
      if (changed) await writeHistoryIndex(threads)
    }).catch((error) => {
      historyRecoveryPromise = null
      throw error
    })
  }
  return historyRecoveryPromise
}

/**
 * 启动时第一次调用会把旧的 chats.json 迁移成话题记录，并把上次异常退出时
 * 仍标记为 running 的双人场次收尾为「已中断」。之后只读 index。
 */
async function listThreads() {
  await ensureHistory()
  await recoverInterruptedDuetThreads()
  const threads = await readHistoryIndex()
  return threads.sort((left, right) => {
    const leftTime = Date.parse(left.updatedAt) || 0
    const rightTime = Date.parse(right.updatedAt) || 0
    return rightTime - leftTime
  })
}

async function findThreadEntry(id) {
  const threads = await readHistoryIndex()
  return threads.find((thread) => thread.id === id) || null
}

async function getThread(id) {
  if (!THREAD_ID_RE.test(asText(id))) throw new Error('话题 id 无效。')
  await ensureHistory()
  const thread = await findThreadEntry(id)
  if (!thread) throw new Error('话题不存在，可能已被删除。')
  const document = await readJsonFile(historyThreadPath(id), null)
  if (
    !isRecord(document) ||
    document.kind !== thread.kind ||
    !Array.isArray(document.messages)
  ) {
    throw new Error('话题记录文件缺失或损坏。')
  }
  const messages = normalizeThreadMessages(thread.kind, document.messages)
  if (thread.kind === 'inspiration') {
    const priorText =
      typeof document.priorText === 'string'
        ? document.priorText.slice(0, MAX_INSPIRATION_PRIOR_CHARS)
        : ''
    const outline =
      typeof document.outline === 'string'
        ? document.outline.slice(0, MAX_INSPIRATION_OUTLINE_CHARS)
        : ''
    const castIds = []
    if (Array.isArray(document.castIds)) {
      for (const id of document.castIds) {
        const text = asText(id).trim()
        if (text && !castIds.includes(text)) castIds.push(text)
      }
    }
    return {
      thread,
      messages,
      priorText,
      outline,
      castIds,
      allowExtraCast: document.allowExtraCast === true
    }
  }
  return { thread, messages }
}

function validateThreadId(id) {
  if (!THREAD_ID_RE.test(asText(id))) throw new Error('话题 id 无效。')
}

async function resolveAgentSnapshots(agentIds) {
  const agents = await listAgents()
  const byId = new Map(agents.map((agent) => [agent.id, agent]))
  return agentIds.map((agentId) => snapshotOfAgent(byId.get(agentId), agentId))
}

function normalizeInspirationCastIds(value) {
  const castIds = []
  if (!Array.isArray(value)) return castIds
  for (const item of value) {
    const id = asText(item).trim()
    if (id && !castIds.includes(id)) castIds.push(id)
  }
  return castIds
}

function normalizeInspirationOutline(value, fallback) {
  const outline =
    value === undefined
      ? typeof fallback === 'string'
        ? fallback.slice(0, MAX_INSPIRATION_OUTLINE_CHARS)
        : ''
      : value
  if (typeof outline !== 'string') {
    throw new Error('小说提纲格式无效。')
  }
  if (outline.length > MAX_INSPIRATION_OUTLINE_CHARS) {
    throw new Error(
      `小说提纲过长（最多 ${MAX_INSPIRATION_OUTLINE_CHARS.toLocaleString('en-US')} 个字符）。`
    )
  }
  return outline
}

async function resolveInspirationCasts(castIds, previousCasts) {
  const agents = await listAgents()
  const byId = new Map(agents.map((agent) => [agent.id, agent]))
  const previous = new Map()
  for (const cast of previousCasts || []) {
    if (cast && cast.id) previous.set(cast.id, cast)
  }
  return castIds.map((agentId) => {
    const live = byId.get(agentId)
    if (live) return snapshotOfAgent(live, agentId)
    const old = previous.get(agentId)
    return old ? normalizeAgentSnapshot(old, agentId) : snapshotOfAgent(null, agentId)
  })
}

/**
 * 新建或更新一个话题/场次。调用方在第一次保存时使用渲染层生成的 id。
 * 对已有记录，传入 messages 与需要更新的场次状态即可。
 */
async function saveThread(id, payload) {
  validateThreadId(id)
  if (!isRecord(payload)) throw new Error('话题数据格式无效。')

  await ensureHistory()

  return serialize(async () => {
    const now = new Date().toISOString()
    const threads = await readHistoryIndex(now)
    const index = threads.findIndex((thread) => thread.id === id)
    const existing = index >= 0 ? threads[index] : null
    let entry
    let messages
    let documentExtra = null

    if (!existing) {
      const kind = payload.kind
      if (kind !== 'single' && kind !== 'duet' && kind !== 'inspiration') {
        throw new Error('话题类型无效。')
      }

      if (kind === 'single') {
        const agentId = asText(payload.agentId).trim()
        if (!agentId) throw new Error('缺少话题所属的智能体 id。')
        messages = normalizeThreadMessages('single', payload.messages)
        if (!messages.length) throw new Error('话题中还没有消息。')
        const [agent] = await resolveAgentSnapshots([agentId])
        entry = singleThreadEntry(id, agent, messages, now)
      } else if (kind === 'duet') {
        const agentIds = Array.isArray(payload.agentIds)
          ? payload.agentIds.map((item) => asText(item).trim()).filter(Boolean)
          : []
        if (agentIds.length !== 2 || agentIds[0] === agentIds[1]) {
          throw new Error('双人场次需要两个不同的智能体。')
        }
        messages = normalizeThreadMessages('duet', payload.messages, agentIds)
        const agents = await resolveAgentSnapshots(agentIds)
        const durationMinutes = Number(payload.durationMinutes)
        const intervalSeconds = Number(payload.intervalSeconds)
        if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 60) {
          throw new Error('对谈时长需要是 1–60 之间的整数分钟。')
        }
        if (!Number.isInteger(intervalSeconds) || intervalSeconds < 1 || intervalSeconds > 120) {
          throw new Error('发言间隔需要是 1–120 之间的整数秒。')
        }
        const status = DUET_STATUSES.has(payload.status)
          ? payload.status
          : 'running'
        entry = duetThreadEntry(
          id,
          agents,
          {
            scenario: boundedText(payload.scenario, '话题 / 场景', 200),
            durationMinutes,
            intervalSeconds,
            status
          },
          messages,
          now
        )
      } else {
        messages = normalizeThreadMessages('inspiration', payload.messages)
        const priorText =
          payload.priorText === undefined ? '' : payload.priorText
        if (typeof priorText !== 'string') {
          throw new Error('前文概要格式无效。')
        }
        if (priorText.length > MAX_INSPIRATION_PRIOR_CHARS) {
          throw new Error(
            `前文概要过长（最多 ${MAX_INSPIRATION_PRIOR_CHARS.toLocaleString('en-US')} 个字符）。`
          )
        }
        const outline = normalizeInspirationOutline(payload.outline)
        const castIds = normalizeInspirationCastIds(payload.castIds)
        if (
          payload.allowExtraCast !== undefined &&
          typeof payload.allowExtraCast !== 'boolean'
        ) {
          throw new Error('自动补充角色选项格式无效。')
        }
        const allowExtraCast = payload.allowExtraCast === true
        const casts = await resolveInspirationCasts(castIds, [])
        entry = inspirationThreadEntry(id, casts, priorText, messages, now)
        documentExtra = { priorText, outline, castIds, allowExtraCast }
      }
    } else {
      if (payload.kind && payload.kind !== existing.kind) {
        throw new Error('话题类型不能修改。')
      }
      if (existing.kind === 'inspiration') {
        messages = normalizeThreadMessages('inspiration', payload.messages)
        const needsOld =
          payload.priorText === undefined ||
          payload.outline === undefined ||
          payload.castIds === undefined ||
          payload.allowExtraCast === undefined
        const oldDocument = needsOld
          ? await readJsonFile(historyThreadPath(id), null)
          : null
        const priorText =
          payload.priorText === undefined
            ? oldDocument && typeof oldDocument.priorText === 'string'
              ? oldDocument.priorText.slice(0, MAX_INSPIRATION_PRIOR_CHARS)
              : ''
            : payload.priorText
        if (typeof priorText !== 'string') {
          throw new Error('前文概要格式无效。')
        }
        if (priorText.length > MAX_INSPIRATION_PRIOR_CHARS) {
          throw new Error(
            `前文概要过长（最多 ${MAX_INSPIRATION_PRIOR_CHARS.toLocaleString('en-US')} 个字符）。`
          )
        }
        const outline = normalizeInspirationOutline(
          payload.outline,
          oldDocument && oldDocument.outline
        )
        if (payload.castIds !== undefined && !Array.isArray(payload.castIds)) {
          throw new Error('登场角色列表格式无效。')
        }
        const castIds =
          payload.castIds === undefined
            ? oldDocument && Array.isArray(oldDocument.castIds)
              ? normalizeInspirationCastIds(oldDocument.castIds)
              : []
            : normalizeInspirationCastIds(payload.castIds)
        if (
          payload.allowExtraCast !== undefined &&
          typeof payload.allowExtraCast !== 'boolean'
        ) {
          throw new Error('自动补充角色选项格式无效。')
        }
        const allowExtraCast =
          payload.allowExtraCast === undefined
            ? oldDocument && oldDocument.allowExtraCast === true
            : payload.allowExtraCast
        const casts = await resolveInspirationCasts(castIds, existing.casts)
        entry = {
          ...existing,
          title: inspirationThreadTitle(priorText, messages),
          casts,
          preview: inspirationThreadPreview(priorText, messages),
          messageCount: messages.length,
          updatedAt: now
        }
        documentExtra = { priorText, outline, castIds, allowExtraCast }
      } else {
        messages = normalizeThreadMessages(
          existing.kind,
          payload.messages,
          existing.kind === 'duet'
            ? existing.agents.map((agent) => agent.id)
            : undefined
        )
        entry = {
          ...existing,
          preview: threadPreview(messages),
          messageCount: messages.length,
          updatedAt: messages.length
            ? messages[messages.length - 1].createdAt
            : existing.updatedAt
        }

        if (existing.kind === 'duet') {
          if (payload.status !== undefined) {
            if (!DUET_STATUSES.has(payload.status)) {
              throw new Error('场次状态无效。')
            }
            entry.status = payload.status
          }
          if (payload.finishReason !== undefined) {
            if (
              payload.finishReason !== null &&
              !DUET_FINISH_REASONS.has(payload.finishReason)
            ) {
              throw new Error('场次结束原因无效。')
            }
            entry.finishReason = payload.finishReason
          }
          if (payload.endedAt !== undefined) {
            entry.endedAt = payload.endedAt
              ? safeTimestamp(payload.endedAt, now)
              : null
          }
          if (payload.error !== undefined) {
            entry.error = asText(payload.error).slice(0, 1000)
          }
          if (payload.status === 'done' && !entry.endedAt) entry.endedAt = now
          if (!messages.length && entry.endedAt) entry.updatedAt = entry.endedAt
        }
      }
    }

    await writeThreadFile(id, entry.kind, messages, documentExtra)
    if (index >= 0) threads[index] = entry
    else threads.push(entry)
    await writeHistoryIndex(threads)
    return entry
  })
}

async function renameThread(id, title) {
  validateThreadId(id)
  const nextTitle = boundedText(title, '话题标题', MAX_THREAD_TITLE_CHARS, true)
  await ensureHistory()
  return serialize(async () => {
    const threads = await readHistoryIndex()
    const entry = threads.find((thread) => thread.id === id)
    if (!entry) throw new Error('话题不存在，可能已被删除。')
    entry.title = nextTitle
    await writeHistoryIndex(threads)
    return entry
  })
}

/**
 * 用模型总结的标题替换首条消息回退标题。
 * 如果用户已经手动改名、话题类型不是单人，或话题在调用期间被删除，则不覆盖。
 */
async function autoTitleThread(id, title) {
  validateThreadId(id)
  const nextTitle = clipInlineText(title, AUTO_TITLE_CHARS)
  await ensureHistory()
  return serialize(async () => {
    const threads = await readHistoryIndex()
    const entry = threads.find((thread) => thread.id === id)
    if (!entry || entry.kind !== 'single') return entry || null
    const document = await readJsonFile(historyThreadPath(id), null)
    if (
      !isRecord(document) ||
      document.kind !== 'single' ||
      !Array.isArray(document.messages)
    ) {
      return entry
    }
    const messages = normalizeThreadMessages('single', document.messages)
    if (
      entry.title !== singleThreadTitle(messages) ||
      messages.length < 2 ||
      !messages.some((message) => message.role === 'assistant') ||
      !nextTitle ||
      nextTitle === entry.title
    ) {
      return entry
    }
    entry.title = nextTitle
    await writeHistoryIndex(threads)
    return entry
  })
}

async function deleteThread(id) {
  validateThreadId(id)
  await ensureHistory()
  return serialize(async () => {
    const threads = await readHistoryIndex()
    const index = threads.findIndex((thread) => thread.id === id)
    if (index < 0) return false
    threads.splice(index, 1)
    await writeHistoryIndex(threads)
    await fs.rm(historyThreadPath(id), { force: true }).catch(() => undefined)
    return true
  })
}

/* ------------------------------------------------------------------ */
/* JSON 导入 / 导出                                                    */
/* ------------------------------------------------------------------ */

function portableAgent(agent) {
  return {
    name: agent.name,
    avatarDataUrl: agent.avatarDataUrl,
    avatarEmoji: agent.avatarEmoji,
    avatarColor: agent.avatarColor,
    personality: agent.personality,
    chatLog: agent.chatLog,
    ownerAlias: agent.ownerAlias
  }
}

/** 生成由软件导出的智能体文件内容（主进程负责写盘）。 */
async function exportAgentDocument(id) {
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('缺少要导出的智能体。')
  }
  const agents = await listAgents()
  const agent = agents.find((item) => item.id === id)
  if (!agent) throw new Error('要导出的智能体不存在，可能已被删除。')

  return {
    format: AGENT_FORMAT,
    version: AGENT_FORMAT_VERSION,
    generator: 'Echo智能体',
    exportedAt: new Date().toISOString(),
    agent: portableAgent(agent)
  }
}

/**
 * 导入软件导出的 JSON 文件内容。
 * 导入总是创建新的智能体（新的 id 与时间），不会覆盖已有智能体。
 */
async function importAgentText(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('文件内容为空。')
  }

  let document
  try {
    document = JSON.parse(text)
  } catch {
    throw new Error('这不是有效的 JSON 文件，请选择由「Echo智能体」导出的智能体文件。')
  }

  if (!isRecord(document) || document.format !== AGENT_FORMAT) {
    throw new Error('这不是「Echo智能体」导出的智能体文件（缺少正确的 format 标识）。')
  }
  if (document.version !== AGENT_FORMAT_VERSION) {
    throw new Error(
      `不支持的智能体文件版本（当前为 v${AGENT_FORMAT_VERSION}），文件可能来自不同版本的应用。`
    )
  }
  if (!isRecord(document.agent)) {
    throw new Error('智能体文件缺少 agent 数据。')
  }

  const source = document.agent
  const chatLog = typeof source.chatLog === 'string' ? source.chatLog : ''
  const ownerAlias = typeof source.ownerAlias === 'string' ? source.ownerAlias : ''

  return saveAgent({
    name: source.name,
    avatarDataUrl: source.avatarDataUrl == null ? null : source.avatarDataUrl,
    avatarEmoji: typeof source.avatarEmoji === 'string' ? source.avatarEmoji : '',
    avatarColor:
      typeof source.avatarColor === 'string' && source.avatarColor
        ? source.avatarColor
        : DEFAULT_AVATAR_COLOR,
    personality: source.personality,
    chatLog,
    ownerAlias
  })
}

/* ------------------------------------------------------------------ */
/* 设置与 API Key                                                      */
/* ------------------------------------------------------------------ */

function normalizeStoredSettings(value) {
  if (!isRecord(value)) {
    return {
      baseUrl: DEFAULT_BASE_URL,
      model: DEFAULT_MODEL,
      theme: DEFAULT_THEME,
      themeExplicit: false
    }
  }

  let baseUrl = DEFAULT_BASE_URL
  let model = DEFAULT_MODEL
  try {
    baseUrl = normalizeApiBaseUrl(value.baseUrl || DEFAULT_BASE_URL)
  } catch {
    baseUrl = DEFAULT_BASE_URL
  }
  try {
    model = normalizeModelName(value.model || DEFAULT_MODEL)
  } catch {
    model = DEFAULT_MODEL
  }
  const themeExplicit = value.themeExplicit === true
  const storedTheme = normalizeTheme(value.theme)
  // 旧版本会把默认值 system 一并写入；没有显式选择标记时迁移到新的默认外观。
  const theme =
    storedTheme === 'system' && !themeExplicit ? DEFAULT_THEME : storedTheme
  return { baseUrl, model, theme, themeExplicit }
}

async function readStoredSettings() {
  const raw = await readJsonFile(settingsPath(), null)
  return normalizeStoredSettings(raw)
}

async function readSecrets() {
  const raw = await readJsonFile(secretsPath(), {})
  if (!isRecord(raw) || !isRecord(raw.apiKey)) return {}
  const record = raw.apiKey
  if (
    (record.scheme !== 'safeStorage' && record.scheme !== 'plain') ||
    typeof record.value !== 'string'
  ) {
    return {}
  }
  return { apiKey: { scheme: record.scheme, value: record.value } }
}

/**
 * 在 Linux 上，safeStorage 可能退化为 basic_text（硬编码密钥），
 * 这种情况不算真正的系统级加密，按明文处理并如实告知用户。
 */
function canUseSafeStorage() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return false
    if (process.platform !== 'linux') return true
    const backend = safeStorage.getSelectedStorageBackend
      ? safeStorage.getSelectedStorageBackend()
      : undefined
    return backend !== 'basic_text'
  } catch {
    return false
  }
}

function encryptApiKey(key) {
  if (canUseSafeStorage()) {
    return {
      scheme: 'safeStorage',
      value: safeStorage.encryptString(key).toString('base64')
    }
  }
  // 兜底方案只做 Base64 编码，不是加密。界面与 README 会明确提示。
  return {
    scheme: 'plain',
    value: Buffer.from(key, 'utf8').toString('base64')
  }
}

async function getApiKey() {
  const secrets = await readSecrets()
  const record = secrets.apiKey
  if (!record) return null

  try {
    if (record.scheme === 'safeStorage') {
      return safeStorage.decryptString(Buffer.from(record.value, 'base64')) || null
    }
    return Buffer.from(record.value, 'base64').toString('utf8') || null
  } catch (error) {
    console.error('[store] API Key 解密失败，请在设置中重新填写。', error)
    return null
  }
}

async function getStoredSettings() {
  return readStoredSettings()
}

function keyStorageOf(secrets) {
  if (!secrets.apiKey) return 'none'
  return secrets.apiKey.scheme === 'safeStorage' ? 'encrypted' : 'plaintext'
}

function viewOf(stored, secrets) {
  return {
    baseUrl: stored.baseUrl,
    model: stored.model,
    theme: normalizeTheme(stored.theme),
    hasApiKey: Boolean(secrets.apiKey),
    apiKeyStorage: keyStorageOf(secrets),
    dataDir: dataDir(),
    version: app.getVersion()
  }
}

async function getSettingsView() {
  const [stored, secrets] = await Promise.all([
    readStoredSettings(),
    readSecrets()
  ])
  return viewOf(stored, secrets)
}

async function saveSettings(input) {
  if (!isRecord(input)) throw new Error('设置数据格式无效。')

  return serialize(async () => {
    const existing = await readStoredSettings()
    const stored = {
      baseUrl: normalizeApiBaseUrl(input.baseUrl),
      model: normalizeModelName(input.model),
      theme:
        input.theme !== undefined
          ? normalizeTheme(input.theme)
          : existing.theme,
      themeExplicit:
        input.theme !== undefined
          ? true
          : Boolean(existing.themeExplicit)
    }
    const secrets = await readSecrets()
    let secretsChanged = false

    if (input.clearApiKey) {
      if (secrets.apiKey) {
        delete secrets.apiKey
        secretsChanged = true
      }
    } else if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
      const key = input.apiKey.trim()
      if (key.length > 500) throw new Error('API Key 过长，请检查是否复制完整。')
      if (/\s/.test(key)) throw new Error('API Key 不应包含空格或换行。')
      secrets.apiKey = encryptApiKey(key)
      secretsChanged = true
    }

    if (secretsChanged) {
      await writeJsonFile(secretsPath(), secrets)
    }
    await writeJsonFile(settingsPath(), stored)
    return viewOf(stored, secrets)
  })
}

async function saveTheme(theme) {
  if (!THEME_VALUES.has(theme)) throw new Error('外观模式无效。')
  return serialize(async () => {
    const stored = await readStoredSettings()
    stored.theme = theme
    stored.themeExplicit = true
    await writeJsonFile(settingsPath(), stored)
    return theme
  })
}

module.exports = {
  MAX_AGENT_FILE_BYTES,
  listAgents,
  saveAgent,
  deleteAgent,
  listThreads,
  getThread,
  saveThread,
  renameThread,
  autoTitleThread,
  singleThreadFallbackTitle: singleThreadTitle,
  deleteThread,
  getInspiration,
  saveInspiration,
  exportAgentDocument,
  importAgentText,
  getApiKey,
  getStoredSettings,
  getSettingsView,
  saveSettings,
  saveTheme
}
