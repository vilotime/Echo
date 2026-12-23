'use strict'

const { contextBridge, ipcRenderer } = require('electron')

/**
 * 必须与 main/ipc.js 中的 CHANNELS 一致。
 * preload 运行在 sandbox 中，这里不 require 任何本地文件。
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
  historyAutoTitle: 'echo:history:auto-title',
  historyDelete: 'echo:history:delete',
  settingsGet: 'echo:settings:get',
  settingsSave: 'echo:settings:save',
  settingsTheme: 'echo:settings:theme',
  settingsTest: 'echo:settings:test',
  inspirationGet: 'echo:inspiration:get',
  inspirationSave: 'echo:inspiration:save',
  inspirationExportMarkdown: 'echo:inspiration:export-markdown',
  duetExportMarkdown: 'echo:duet:export-markdown',
  aiStart: 'echo:ai:start',
  aiAbort: 'echo:ai:abort',
  aiEvent: 'echo:ai:event',
  appOpenDataDir: 'echo:app:open-data-dir'
}

/** requestId -> handlers */
const activeRequests = new Map()

function makeRequestId() {
  return (
    'req-' +
    Date.now().toString(36) +
    '-' +
    Math.random().toString(36).slice(2, 10) +
    Math.random().toString(36).slice(2, 6)
  )
}

function stripInvokePrefix(message) {
  return String(message || '').replace(
    /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/,
    ''
  )
}

function errorMessageOf(error) {
  if (error && typeof error.message === 'string') {
    return stripInvokePrefix(error.message)
  }
  return String(error || '未知错误')
}

function callSafely(callback, value) {
  try {
    callback(value)
  } catch (error) {
    console.error('[echo] 流式回调抛出异常：', error)
  }
}

function failRequest(requestId, error) {
  const handlers = activeRequests.get(requestId)
  if (!handlers) return
  activeRequests.delete(requestId)
  if (typeof handlers.onError === 'function') {
    callSafely(handlers.onError, error)
  }
}

ipcRenderer.on(CHANNELS.aiEvent, (_event, streamEvent) => {
  if (!streamEvent || typeof streamEvent.requestId !== 'string') return
  const handlers = activeRequests.get(streamEvent.requestId)
  if (!handlers) return

  if (streamEvent.type === 'delta') {
    if (typeof handlers.onDelta === 'function') {
      callSafely(handlers.onDelta, streamEvent.delta || '')
    }
    return
  }

  if (streamEvent.type === 'done') {
    activeRequests.delete(streamEvent.requestId)
    if (typeof handlers.onDone === 'function') {
      callSafely(handlers.onDone, { finishReason: streamEvent.finishReason || null })
    }
    return
  }

  if (streamEvent.type === 'error') {
    failRequest(
      streamEvent.requestId,
      streamEvent.error || { code: 'API_ERROR', message: '生成失败，请重试。' }
    )
  }
})

const api = {
  agents: {
    list: () => ipcRenderer.invoke(CHANNELS.agentsList),
    save: (input) => ipcRenderer.invoke(CHANNELS.agentsSave, input),
    remove: (id) => ipcRenderer.invoke(CHANNELS.agentsDelete, id),
    exportFile: (id) => ipcRenderer.invoke(CHANNELS.agentsExport, id),
    importFile: () => ipcRenderer.invoke(CHANNELS.agentsImport)
  },
  history: {
    list: () => ipcRenderer.invoke(CHANNELS.historyList),
    get: (id) => ipcRenderer.invoke(CHANNELS.historyGet, id),
    save: (id, payload) => ipcRenderer.invoke(CHANNELS.historySave, id, payload),
    rename: (id, title) => ipcRenderer.invoke(CHANNELS.historyRename, id, title),
    autoTitle: (id) => ipcRenderer.invoke(CHANNELS.historyAutoTitle, id),
    remove: (id) => ipcRenderer.invoke(CHANNELS.historyDelete, id)
  },
  settings: {
    get: () => ipcRenderer.invoke(CHANNELS.settingsGet),
    save: (input) => ipcRenderer.invoke(CHANNELS.settingsSave, input),
    theme: (theme) => ipcRenderer.invoke(CHANNELS.settingsTheme, theme),
    test: (input) => ipcRenderer.invoke(CHANNELS.settingsTest, input)
  },
  duet: {
    exportMarkdown: (input) =>
      ipcRenderer.invoke(CHANNELS.duetExportMarkdown, input)
  },
  inspiration: {
    get: () => ipcRenderer.invoke(CHANNELS.inspirationGet),
    save: (input) => ipcRenderer.invoke(CHANNELS.inspirationSave, input),
    exportMarkdown: (input) =>
      ipcRenderer.invoke(CHANNELS.inspirationExportMarkdown, input)
  },
  ai: {
    /**
     * 发起一次流式补全，返回 requestId。
     * 回调通过全局 ai:event 事件分发，避免每个请求重复注册 IPC 监听。
     */
    start(payload, handlers) {
      if (!handlers || typeof handlers.onDelta !== 'function') {
        throw new Error('缺少流式回调。')
      }

      const requestId = makeRequestId()
      activeRequests.set(requestId, handlers)

      ipcRenderer
        .invoke(CHANNELS.aiStart, Object.assign({}, payload, { requestId }))
        .then((result) => {
          if (!result || !result.accepted) {
            failRequest(requestId, {
              code: 'REJECTED',
              message: (result && result.error) || '请求未被接受，请重试。'
            })
          }
        })
        .catch((error) => {
          failRequest(requestId, {
            code: 'IPC_ERROR',
            message: errorMessageOf(error)
          })
        })

      return requestId
    },
    abort(requestId) {
      ipcRenderer.invoke(CHANNELS.aiAbort, requestId).catch(() => undefined)
    }
  },
  app: {
    openDataDir: () => ipcRenderer.invoke(CHANNELS.appOpenDataDir)
  }
}

contextBridge.exposeInMainWorld('echo', api)
