'use strict'

const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const store = require('./store')
const deepseek = require('./deepseek')
const { normalizeApiBaseUrl } = require('./api-url')

/**
 * IPC 通道名。必须与 preload.js 中的 CHANNELS 保持一致。
 * 因为 preload 运行在 sandbox 中，不能 require 本地共享模块。
 */
const CHANNELS = {
  agentsList: 'echo:agents:list',
  agentsSave: 'echo:agents:save',
  agentsDelete: 'echo:agents:delete',
  agentsExport: 'echo:agents:export',
  agentsImport: 'echo:agents:import',
  historyList: 'echo:history:list',
  historyGet: 'echo:history:get',
  historySave: 'echo:history:save',
  historyRename: 'echo:history:rename',
  historyDelete: 'echo:history:delete',
  settingsGet: 'echo:settings:get',
  settingsSave: 'echo:settings:save',
  settingsTest: 'echo:settings:test',
  aiStart: 'echo:ai:start',
  aiAbort: 'echo:ai:abort',
  aiEvent: 'echo:ai:event',
  appOpenDataDir: 'echo:app:open-data-dir',
  dialogConfirm: 'echo:dialog:confirm'
}

/** requestId -> { controller, timedOut } */
const activeRequests = new Map()

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function sendToRenderer(sender, payload) {
  if (!sender || sender.isDestroyed()) return
  sender.send(CHANNELS.aiEvent, payload)
}

function sendStreamError(sender, requestId, code, message) {
  sendToRenderer(sender, {
    requestId,
    type: 'error',
    error: { code, message }
  })
}

function ownerWindowOf(event) {
  return BrowserWindow.fromWebContents(event.sender) || undefined
}

function handleConfirmDialog(event, message) {
  const options = {
    type: 'question',
    title: 'Echo-hint',
    message: String(message == null ? '' : message).slice(0, 8000),
    buttons: ['确定', '取消'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  }
  const owner = ownerWindowOf(event)
  try {
    const response = owner
      ? dialog.showMessageBoxSync(owner, options)
      : dialog.showMessageBoxSync(options)
    event.returnValue = response === 0
  } catch {
    event.returnValue = false
  }
}

function sanitizeFilename(name) {
  const cleaned = String(name || 'agent')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
  return cleaned || 'agent'
}

/* ------------------------------------------------------------------ */
/* JSON 导入 / 导出                                                    */
/* ------------------------------------------------------------------ */

async function handleExport(event, id) {
  try {
    if (typeof id !== 'string') throw new Error('缺少要导出的智能体。')
    const document = await store.exportAgentDocument(id)

    const suggested = `echo-agent-${sanitizeFilename(document.agent.name)}.json`
    let defaultPath = suggested
    try {
      defaultPath = path.join(app.getPath('documents'), suggested)
    } catch {
      // 某些受限平台没有 documents 目录，退回仅文件名。
    }

    const options = {
      title: '导出智能体',
      defaultPath,
      filters: [{ name: 'Echo智能体 JSON', extensions: ['json'] }],
      properties: ['createDirectory', 'showOverwriteConfirmation']
    }
    const owner = ownerWindowOf(event)
    const result = owner
      ? await dialog.showSaveDialog(owner, options)
      : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return { ok: false, canceled: true }

    let filePath = result.filePath
    if (!/\.json$/i.test(filePath)) filePath += '.json'
    await fs.writeFile(filePath, JSON.stringify(document, null, 2) + '\n', 'utf8')
    return { ok: true, filePath }
  } catch (error) {
    return { ok: false, error: deepseek.messageOf(error) }
  }
}

async function handleImport(event) {
  try {
    const options = {
      title: '导入智能体 JSON',
      filters: [{ name: 'Echo智能体 JSON', extensions: ['json'] }],
      properties: ['openFile']
    }
    const owner = ownerWindowOf(event)
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || !result.filePaths.length) {
      return { ok: false, canceled: true }
    }

    const filePath = result.filePaths[0]
    const stat = await fs.stat(filePath)
    if (stat.size > store.MAX_AGENT_FILE_BYTES) {
      return {
        ok: false,
        error: '文件过大（最大 8 MB），请确认选择了正确的智能体导出文件。'
      }
    }

    const text = (await fs.readFile(filePath, 'utf8')).replace(/^\uFEFF/, '')
    const agent = await store.importAgentText(text)
    return { ok: true, agent, filePath }
  } catch (error) {
    return { ok: false, error: deepseek.messageOf(error) }
  }
}

/* ------------------------------------------------------------------ */
/* 设置                                                                */
/* ------------------------------------------------------------------ */

async function handleSettingsTest(_event, input) {
  try {
    const safeInput = isRecord(input) ? input : {}
    const stored = await store.getStoredSettings()
    const baseUrl = normalizeApiBaseUrl(
      typeof safeInput.baseUrl === 'string' && safeInput.baseUrl.trim()
        ? safeInput.baseUrl
        : stored.baseUrl
    )

    let apiKey =
      typeof safeInput.apiKey === 'string' ? safeInput.apiKey.trim() : ''
    if (!apiKey) apiKey = (await store.getApiKey()) || ''
    if (!apiKey) return { ok: false, error: '尚未填写或保存 API Key。' }

    return await deepseek.testConnection(apiKey, baseUrl)
  } catch (error) {
    return { ok: false, error: deepseek.messageOf(error) }
  }
}

/* ------------------------------------------------------------------ */
/* DeepSeek 流式补全                                                   */
/* ------------------------------------------------------------------ */

function clampNumber(value, fallback, min, max) {
  const numeric =
    typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.min(max, Math.max(min, numeric))
}

function validateAiRequest(request) {
  if (!isRecord(request)) return { error: '请求格式无效。' }

  const requestId = request.requestId
  if (
    typeof requestId !== 'string' ||
    !/^[A-Za-z0-9_-]{8,100}$/.test(requestId)
  ) {
    return { error: '请求标识无效。' }
  }

  if (
    !Array.isArray(request.messages) ||
    request.messages.length === 0 ||
    request.messages.length > 120
  ) {
    return { error: '消息列表为空或过长。' }
  }

  const messages = []
  let totalChars = 0
  for (const item of request.messages) {
    if (!isRecord(item)) return { error: '消息格式无效。' }
    if (item.role !== 'system' && item.role !== 'user' && item.role !== 'assistant') {
      return { error: '消息角色无效。' }
    }
    if (typeof item.content !== 'string' || !item.content.trim()) {
      return { error: '消息内容不能为空。' }
    }
    if (item.content.length > 50_000) {
      return { error: '单条消息过长（最多 50000 个字符）。' }
    }
    totalChars += item.content.length
    messages.push({ role: item.role, content: item.content })
  }
  if (totalChars > 80_000) {
    return { error: '本次请求内容过长，请开启新对话或缩短语料。' }
  }

  return {
    value: {
      requestId,
      messages,
      maxTokens: Math.round(clampNumber(request.maxTokens, 512, 64, 2048)),
      temperature: clampNumber(request.temperature, 1, 0, 2),
      timeoutMs: Math.round(clampNumber(request.timeoutMs, 120_000, 1000, 300_000))
    }
  }
}

function handleAiStart(event, rawRequest) {
  const parsed = validateAiRequest(rawRequest)
  if (parsed.error) return { accepted: false, error: parsed.error }

  const request = parsed.value
  if (activeRequests.has(request.requestId)) {
    return { accepted: false, error: '重复的请求标识，请重试。' }
  }

  const entry = { controller: new AbortController(), timedOut: false }
  activeRequests.set(request.requestId, entry)
  // 注意：不 await，立即返回 accepted，之后所有结果通过 ai:event 推送。
  void runAiRequest(event.sender, request, entry)
  return { accepted: true }
}

async function runAiRequest(sender, request, entry) {
  const { requestId, messages, maxTokens, temperature, timeoutMs } = request
  let timeoutTimer = null
  const onDestroyed = () => entry.controller.abort()
  sender.once('destroyed', onDestroyed)

  try {
    const [apiKey, settings] = await Promise.all([
      store.getApiKey(),
      store.getStoredSettings()
    ])
    if (!apiKey) {
      sendStreamError(
        sender,
        requestId,
        'NO_API_KEY',
        '尚未配置 DeepSeek API Key，请先到设置中填写。'
      )
      return
    }

    timeoutTimer = setTimeout(() => {
      entry.timedOut = true
      entry.controller.abort()
    }, timeoutMs)

    const finishReason = await deepseek.streamChatCompletion({
      apiKey,
      baseUrl: settings.baseUrl,
      model: settings.model,
      messages,
      maxTokens,
      temperature,
      signal: entry.controller.signal,
      onDelta: (delta) => {
        sendToRenderer(sender, { requestId, type: 'delta', delta })
      }
    })

    sendToRenderer(sender, { requestId, type: 'done', finishReason })
  } catch (error) {
    if (entry.controller.signal.aborted) {
      if (entry.timedOut) {
        sendStreamError(sender, requestId, 'TIMEOUT', '这次回复超时了，请稍后重试。')
      } else {
        sendStreamError(sender, requestId, 'ABORTED', '已停止生成。')
      }
    } else {
      sendStreamError(sender, requestId, 'API_ERROR', deepseek.messageOf(error))
    }
  } finally {
    if (timeoutTimer) clearTimeout(timeoutTimer)
    sender.removeListener('destroyed', onDestroyed)
    activeRequests.delete(requestId)
  }
}

function handleAiAbort(_event, requestId) {
  if (typeof requestId !== 'string') return false
  const entry = activeRequests.get(requestId)
  if (!entry) return false
  entry.controller.abort()
  return true
}

/* ------------------------------------------------------------------ */
/* 注册                                                                */
/* ------------------------------------------------------------------ */

function registerIpcHandlers() {
  ipcMain.on(CHANNELS.dialogConfirm, handleConfirmDialog)

  ipcMain.handle(CHANNELS.agentsList, () => store.listAgents())
  ipcMain.handle(CHANNELS.agentsSave, (_event, input) => store.saveAgent(input))
  ipcMain.handle(CHANNELS.agentsDelete, (_event, id) => store.deleteAgent(id))
  ipcMain.handle(CHANNELS.agentsExport, handleExport)
  ipcMain.handle(CHANNELS.agentsImport, handleImport)

  ipcMain.handle(CHANNELS.historyList, () => store.listThreads())
  ipcMain.handle(CHANNELS.historyGet, (_event, id) => store.getThread(id))
  ipcMain.handle(CHANNELS.historySave, (_event, id, payload) =>
    store.saveThread(id, payload)
  )
  ipcMain.handle(CHANNELS.historyRename, (_event, id, title) =>
    store.renameThread(id, title)
  )
  ipcMain.handle(CHANNELS.historyDelete, (_event, id) =>
    store.deleteThread(id)
  )

  ipcMain.handle(CHANNELS.settingsGet, () => store.getSettingsView())
  ipcMain.handle(CHANNELS.settingsSave, (_event, input) =>
    store.saveSettings(input)
  )
  ipcMain.handle(CHANNELS.settingsTest, handleSettingsTest)

  ipcMain.handle(CHANNELS.aiStart, handleAiStart)
  ipcMain.handle(CHANNELS.aiAbort, handleAiAbort)

  ipcMain.handle(CHANNELS.appOpenDataDir, async () => {
    const error = await shell.openPath(app.getPath('userData'))
    return error ? { ok: false, error } : { ok: true }
  })
}

module.exports = { registerIpcHandlers }
