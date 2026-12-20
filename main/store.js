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
  await fs.mkdir(dataDir(), { recursive: true })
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
    const personality = boundedText(input.personality, '身份与角色', 4000, true)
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

    // 删除智能体时一并删除它的真人对话记录。
    const chats = await getAllChats()
    if (Object.prototype.hasOwnProperty.call(chats, id)) {
      delete chats[id]
      await writeJsonFile(chatsPath(), chats)
    }
    return true
  })
}

/* ------------------------------------------------------------------ */
/* 单人对话记录（不限制条数，落盘到 userData/chats.json）              */
/* ------------------------------------------------------------------ */

function normalizeChatMessage(value) {
  if (!isRecord(value)) return null
  if (value.role !== 'user' && value.role !== 'assistant') return null
  if (typeof value.content !== 'string' || !value.content.trim()) return null
  return {
    id:
      typeof value.id === 'string' && value.id.trim()
        ? value.id
        : randomUUID(),
    role: value.role,
    content: value.content,
    createdAt:
      typeof value.createdAt === 'string' && value.createdAt
        ? value.createdAt
        : new Date().toISOString()
  }
}

async function getAllChats() {
  const raw = await readJsonFile(chatsPath(), {})
  if (!isRecord(raw)) return {}
  const result = {}
  for (const [agentId, messages] of Object.entries(raw)) {
    if (!agentId || !Array.isArray(messages)) continue
    result[agentId] = messages.map(normalizeChatMessage).filter(Boolean)
  }
  return result
}

/**
 * 保存某个智能体的完整单人对话。
 * 不截断条数，避免用户的历史记录被应用层丢失。
 */
async function saveAgentChats(agentId, messages) {
  if (typeof agentId !== 'string' || !agentId.trim()) {
    throw new Error('缺少对白所属的智能体 id。')
  }
  if (!Array.isArray(messages)) {
    throw new Error('对话记录格式无效。')
  }

  const normalized = messages.map(normalizeChatMessage)
  if (normalized.some((message) => !message)) {
    throw new Error('对话记录里包含无效的消息。')
  }

  return serialize(async () => {
    const chats = await getAllChats()
    chats[agentId] = normalized
    await writeJsonFile(chatsPath(), chats)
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
    return { baseUrl: DEFAULT_BASE_URL, model: DEFAULT_MODEL }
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
  return { baseUrl, model }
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
    const stored = {
      baseUrl: normalizeApiBaseUrl(input.baseUrl),
      model: normalizeModelName(input.model)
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

module.exports = {
  MAX_AGENT_FILE_BYTES,
  listAgents,
  saveAgent,
  deleteAgent,
  getAllChats,
  saveAgentChats,
  exportAgentDocument,
  importAgentText,
  getApiKey,
  getStoredSettings,
  getSettingsView,
  saveSettings
}
