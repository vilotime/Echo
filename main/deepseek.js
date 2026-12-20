'use strict'

class ApiError extends Error {
  constructor(message, statusCode) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
  }
}

function messageOf(error) {
  return error && typeof error.message === 'string' && error.message
    ? error.message
    : '未知错误'
}

function extractErrorDetail(text) {
  const trimmed = String(text || '').trim()
  if (!trimmed) return ''
  try {
    const data = JSON.parse(trimmed)
    const message =
      (data && data.error && data.error.message) || (data && data.message) || ''
    if (typeof message === 'string' && message) return message.slice(0, 300)
  } catch {
    // 不是 JSON，直接使用截断后的文本。
  }
  return trimmed.slice(0, 300)
}

function friendlyHttpError(status, detail) {
  if (status === 401) return 'API Key 无效或已过期（401），请到设置中检查。'
  if (status === 402) return 'DeepSeek 账户余额不足（402），请前往平台充值。'
  if (status === 403) return '当前 API Key 无权访问该接口（403）。'
  if (status === 429) return '请求过于频繁或已达到速率限制（429），请稍后再试。'
  if (status === 400 || status === 422) {
    return `请求参数有误（${status}）${detail ? '：' + detail : ''}`
  }
  if (status >= 500) {
    return `DeepSeek 服务暂时不可用（${status}），请稍后重试。`
  }
  return `DeepSeek API 返回错误（${status}）${detail ? '：' + detail : ''}`
}

async function readErrorDetail(response) {
  try {
    return extractErrorDetail(await response.text())
  } catch {
    return ''
  }
}

function throwIfAborted(signal) {
  if (signal && signal.aborted) {
    const error = new Error('The operation was aborted.')
    error.name = 'AbortError'
    throw error
  }
}

/**
 * 测试 API Key 与地址是否可用。永不抛异常，统一返回结果对象。
 */
async function testConnection(apiKey, baseUrl) {
  const startedAt = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)

  try {
    const response = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json'
      },
      signal: controller.signal
    })

    if (!response.ok) {
      const detail = await readErrorDetail(response)
      return { ok: false, error: friendlyHttpError(response.status, detail) }
    }

    let modelCount = 0
    try {
      const data = await response.json()
      if (data && Array.isArray(data.data)) modelCount = data.data.length
    } catch {
      // 有些代理不返回标准模型列表，只要状态码成功即可。
    }

    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
      modelCount
    }
  } catch (error) {
    if (controller.signal.aborted) {
      return { ok: false, error: '连接超时（15 秒），请检查网络或 API 地址。' }
    }
    return {
      ok: false,
      error: `无法连接 API：${messageOf(error)}。请检查网络与 API 地址。`
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 发起一次流式 Chat Completions 请求。
 * 成功后返回 finish_reason；错误以异常抛出，由 IPC 层统一转换为 stream error 事件。
 */
async function streamChatCompletion({
  apiKey,
  baseUrl,
  model,
  messages,
  maxTokens,
  temperature,
  signal,
  onDelta
}) {
  throwIfAborted(signal)

  const body = {
    model,
    messages,
    stream: true,
    max_tokens: maxTokens
  }
  // deepseek-reasoner 不接受/忽略 temperature，避免部分兼容代理因此报错。
  if (!/reasoner/i.test(model) && typeof temperature === 'number') {
    body.temperature = temperature
  }

  let response
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream'
      },
      body: JSON.stringify(body),
      signal
    })
  } catch (error) {
    if (signal && signal.aborted) throw error
    throw new ApiError(`无法连接 DeepSeek API，请检查网络连接或 API 地址。`)
  }

  if (!response.ok) {
    const detail = await readErrorDetail(response)
    throw new ApiError(friendlyHttpError(response.status, detail), response.status)
  }

  if (!response.body) {
    throw new ApiError('DeepSeek 返回了空响应，请稍后重试。', 502)
  }

  const contentType = String(response.headers.get('content-type') || '')

  // 某些兼容代理在 stream=true 时仍返回普通 JSON，做一个兜底。
  if (contentType.includes('application/json')) {
    let data
    try {
      data = await response.json()
    } catch {
      throw new ApiError('API 返回了无法解析的 JSON 响应。', 502)
    }
    if (data && data.error && data.error.message) {
      throw new ApiError(`DeepSeek 流式响应错误：${data.error.message}`, 502)
    }
    const choice = data && Array.isArray(data.choices) ? data.choices[0] : null
    const content = choice && choice.message && choice.message.content
    if (typeof content === 'string' && content) onDelta(content)
    return (choice && choice.finish_reason) || null
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finishReason = null

  function processLine(rawLine) {
    const line = rawLine.replace(/\r$/, '').trim()
    if (!line || line.startsWith(':') || !line.startsWith('data:')) return

    const payload = line.slice(5).trim()
    if (!payload || payload === '[DONE]') return

    let event
    try {
      event = JSON.parse(payload)
    } catch {
      // 个别代理会发送心跳或非 JSON 行，忽略即可。
      return
    }

    if (event && event.error && event.error.message) {
      throw new ApiError(`DeepSeek 流式响应错误：${event.error.message}`, 502)
    }

    const choice = event && Array.isArray(event.choices) ? event.choices[0] : null
    if (!choice) return
    if (choice.finish_reason) finishReason = choice.finish_reason
    const delta =
      choice.delta && typeof choice.delta.content === 'string'
        ? choice.delta.content
        : ''
    if (delta) onDelta(delta)
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      let newlineIndex = buffer.indexOf('\n')
      while (newlineIndex !== -1) {
        const line = buffer.slice(0, newlineIndex)
        buffer = buffer.slice(newlineIndex + 1)
        processLine(line)
        newlineIndex = buffer.indexOf('\n')
      }
    }

    buffer += decoder.decode()
    if (buffer.trim()) processLine(buffer)
    return finishReason
  } catch (error) {
    await reader.cancel().catch(() => undefined)
    throw error
  } finally {
    reader.releaseLock()
  }
}

module.exports = {
  ApiError,
  messageOf,
  friendlyHttpError,
  testConnection,
  streamChatCompletion
}
