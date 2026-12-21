(function () {
  'use strict'

  const STORAGE_KEY = 'echo.theme'
  const VALID = new Set(['system', 'light', 'dark'])
  const media = window.matchMedia('(prefers-color-scheme: dark)')

  function normalize(value) {
    return VALID.has(value) ? value : 'system'
  }

  function readStored() {
    try {
      return normalize(window.localStorage.getItem(STORAGE_KEY))
    } catch {
      return 'system'
    }
  }

  let preference = readStored()
  let resolved = 'light'

  function resolve() {
    if (preference === 'light' || preference === 'dark') return preference
    return media.matches ? 'dark' : 'light'
  }

  function applyBase() {
    resolved = resolve()
    document.documentElement.dataset.theme = resolved
  }

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, preference)
    } catch {
      // 存储不可用时仍然应用外观，但重启后回到默认设置。
    }
  }

  function apply(value, options) {
    preference = normalize(value)
    applyBase()
    if (!options || options.persist !== false) persist()
    return resolved
  }

  function sync(event) {
    if (!event || preference !== 'system') return
    applyBase()
  }

  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', sync)
  } else if (typeof media.addListener === 'function') {
    media.addListener(sync)
  }

  // 在样式表加载前写入 data-theme，避免深色系统启动时闪一下浅色页面。
  applyBase()

  window.EchoTheme = {
    apply,
    get: () => preference,
    resolved: () => resolved
  }
})()
