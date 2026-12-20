'use strict'

const DEFAULT_BASE_URL = 'https://api.deepseek.com'
const DEFAULT_MODEL = 'deepseek-chat'

/**
 * 规范化用户填写的 API 地址：
 * - 未写协议时默认补 https://
 * - 去掉末尾斜杠
 * - 如果粘贴了完整的 /chat/completions 或 /models 地址，自动退回 base URL
 * - 保留 /v1 等路径前缀，兼容 OpenAI 风格的代理
 */
function normalizeApiBaseUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('请填写 API 地址。')
  }

  let raw = value.trim()
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(raw)) {
    raw = `https://${raw}`
  }

  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error('API 地址格式无效，请填写类似 https://api.deepseek.com 的地址。')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('API 地址只支持 http:// 或 https://。')
  }
  if (url.username || url.password) {
    throw new Error('API 地址中不要包含用户名或密码。')
  }

  let pathname = url.pathname.replace(/\/+$/, '')
  if (pathname.endsWith('/chat/completions')) {
    pathname = pathname.slice(0, -'/chat/completions'.length)
  }
  if (pathname.endsWith('/models')) {
    pathname = pathname.slice(0, -'/models'.length)
  }
  pathname = pathname.replace(/\/+$/, '')

  return `${url.protocol}//${url.host}${pathname}`
}

function normalizeModelName(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('请填写模型名称。')
  }
  const model = value.trim()
  if (model.length > 80) {
    throw new Error('模型名称过长（最多 80 个字符）。')
  }
  if (!/^[A-Za-z0-9._:/-]+$/.test(model)) {
    throw new Error('模型名称只能包含字母、数字、点、下划线、冒号、斜杠和连字符。')
  }
  return model
}

module.exports = {
  DEFAULT_BASE_URL,
  DEFAULT_MODEL,
  normalizeApiBaseUrl,
  normalizeModelName
}
