(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})

  const ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }

  /** 所有拼接进 innerHTML 的动态内容都必须经过它。 */
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(
      /[&<>"']/g,
      (character) => ESCAPE_MAP[character]
    )
  }

  function createId(prefix) {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID()
    }
    return (
      (prefix || 'id') +
      '-' +
      Date.now().toString(36) +
      '-' +
      Math.random().toString(36).slice(2, 10)
    )
  }

  function formatTime(isoString) {
    const date = new Date(isoString)
    if (Number.isNaN(date.getTime())) return ''
    return date.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  /** 毫秒 -> mm:ss（向上取整，避免最后半秒显示 00:00 却仍在说话）。 */
  function formatClock(milliseconds) {
    const totalSeconds = Math.max(0, Math.ceil(Number(milliseconds) / 1000))
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return (
      String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0')
    )
  }

  function truncate(text, maxLength) {
    const value = String(text == null ? '' : text)
    if (value.length <= maxLength) return value
    return value.slice(0, Math.max(0, maxLength - 1)) + '…'
  }

  function errorMessage(error) {
    const raw =
      error && typeof error.message === 'string'
        ? error.message
        : String(error == null ? '操作失败，请重试。' : error)
    return raw
      .replace(/^Error invoking remote method '[^']+':\s*/, '')
      .replace(/^(?:Error|ApiError):\s*/, '')
  }

  let confirmQueue = Promise.resolve()
  let confirmSequence = 0

  function openConfirmDialog(message) {
    return new Promise((resolve) => {
      if (typeof document === 'undefined' || !document.body) {
        resolve(false)
        return
      }

      const text = String(message == null ? '' : message)
      const sequence = ++confirmSequence
      const titleId = 'echo-confirm-title-' + sequence
      const messageId = 'echo-confirm-message-' + sequence
      const dialog = document.createElement('dialog')
      dialog.className = 'confirm-dialog'
      dialog.setAttribute('aria-modal', 'true')
      dialog.setAttribute('aria-labelledby', titleId)
      dialog.setAttribute('aria-describedby', messageId)
      dialog.innerHTML =
        '<section class="modal confirm-card">' +
        '  <header class="modal-head confirm-head">' +
        '    <div>' +
        '      <p class="eyebrow">CONFIRM</p>' +
        '      <h2 id="' + titleId + '">请确认</h2>' +
        '    </div>' +
        '  </header>' +
        '  <div class="modal-body confirm-body">' +
        '    <p class="confirm-message" id="' + messageId + '"></p>' +
        '  </div>' +
        '  <footer class="modal-foot">' +
        '    <div class="modal-foot__actions">' +
        '      <button class="btn btn-ghost" type="button" data-confirm-cancel>取消</button>' +
        '      <button class="btn btn-primary" type="button" data-confirm-ok>确定</button>' +
        '    </div>' +
        '  </footer>' +
        '</section>'
      // 确认框空间小，消息里的空行收紧成一个换行，避免句子之间出现大段空白。
      dialog.querySelector('.confirm-message').textContent = text
        .replace(/\n{2,}/g, '\n')
        .trim()
      document.body.appendChild(dialog)

      let settled = false
      function finish(result) {
        if (settled) return
        settled = true
        dialog.removeEventListener('cancel', onCancel)
        dialog.removeEventListener('click', onBackdropClick)
        dialog.removeEventListener('keydown', stopEscapeBubble)
        if (dialog.open) dialog.close()
        dialog.remove()
        resolve(result)
      }
      function onCancel(event) {
        event.preventDefault()
        finish(false)
      }
      function onBackdropClick(event) {
        if (event.target === dialog) finish(false)
      }
      function stopEscapeBubble(event) {
        if (event.key === 'Escape') event.stopPropagation()
      }

      dialog.addEventListener('cancel', onCancel)
      dialog.addEventListener('click', onBackdropClick)
      dialog.addEventListener('keydown', stopEscapeBubble)
      dialog
        .querySelector('[data-confirm-cancel]')
        .addEventListener('click', () => finish(false))
      dialog
        .querySelector('[data-confirm-ok]')
        .addEventListener('click', () => finish(true))

      try {
        dialog.showModal()
      } catch (error) {
        console.error('[echo] 确认框打开失败：', error)
        finish(false)
        return
      }
      dialog.querySelector('[data-confirm-ok]').focus()
    })
  }

  /**
   * 应用内确认框。返回 Promise<boolean>，等待用户选择；绝不使用系统原生对话框。
   * 连续请求按顺序排队，避免同时叠出多个模态层。
   */
  function confirmDialog(message) {
    if (typeof document === 'undefined' || !document.body) {
      return Promise.resolve(false)
    }
    const run = () => openConfirmDialog(message)
    const result = confirmQueue.then(run, run)
    confirmQueue = result.catch(() => false)
    return result
  }

  function safeColor(value) {
    return /^#[0-9a-fA-F]{6}$/.test(String(value || ''))
      ? value
      : '#C8553D'
  }

  function headingCharacter(name) {
    const characters = Array.from(String(name || '').trim())
    return characters.length ? characters[0] : '?'
  }

  /**
   * 生成头像 HTML。
   * 支持完整 agent，也支持编辑器里的临时对象（name + avatar 字段）。
   */
  function avatarMarkup(agent, size) {
    const sizeClass = ['xs', 'sm', 'md', 'lg', 'xl'].includes(size)
      ? size
      : 'md'
    const target = agent || {}
    const image =
      typeof target.avatarDataUrl === 'string' &&
      /^data:image\/(?:png|jpeg|webp);base64,/.test(target.avatarDataUrl)
        ? target.avatarDataUrl
        : ''

    if (image) {
      return (
        '<span class="avatar avatar--' +
        sizeClass +
        ' avatar--image" aria-hidden="true"><img src="' +
        escapeHtml(image) +
        '" alt="" draggable="false" /></span>'
      )
    }

    const emoji = String(target.avatarEmoji || '').trim()
    const content = emoji || headingCharacter(target.name)
    return (
      '<span class="avatar avatar--' +
      sizeClass +
      '" style="background:' +
      safeColor(target.avatarColor) +
      '" aria-hidden="true"><span class="avatar__glyph">' +
      escapeHtml(content) +
      '</span></span>'
    )
  }

  function toast(message, kind) {
    const root = document.getElementById('toast-root')
    if (!root) return
    const node = document.createElement('div')
    node.className = 'toast toast--' + (kind || 'info')
    node.textContent = String(message || '')
    root.appendChild(node)
    window.setTimeout(() => {
      node.classList.add('toast--leaving')
      window.setTimeout(() => node.remove(), 220)
    }, 3600)
  }

  function fillIcons(root) {
    const scope = root || document
    scope.querySelectorAll('[data-icon]').forEach((element) => {
      element.innerHTML = Echo.icon(element.getAttribute('data-icon'))
    })
  }

  function attachAutoResize(textarea) {
    const resize = () => {
      // 视图工厂创建元素时它还在文档外，此时 scrollHeight 是 0；
      // 如果过早写入 height，会把输入框压到 min-height 并出现内部滚动条。
      if (!textarea.isConnected) return
      textarea.style.height = 'auto'
      textarea.style.height = Math.min(160, textarea.scrollHeight) + 'px'
    }
    textarea.addEventListener('input', resize)
    // 挂载后再补一次尺寸；已经挂载（或之后才获得焦点）的情况也能重新校准。
    textarea.addEventListener('focus', resize)
    queueMicrotask(resize)
    return resize
  }

  /**
   * 把用户选择的头像文件裁成正方形并压缩为 WebP data URL。
   * 主进程只接受 png / jpeg / webp data URL，且限制总长度。
   */
  function fileToAvatarDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('没有选择图片。'))
        return
      }
      if (!/^image\/(?:png|jpeg|webp)$/.test(file.type)) {
        reject(new Error('请选择 PNG、JPEG 或 WebP 格式的图片。'))
        return
      }
      if (file.size > 6 * 1024 * 1024) {
        reject(new Error('图片文件太大了（最大 6 MB），请换一张。'))
        return
      }

      const objectUrl = URL.createObjectURL(file)
      const image = new Image()

      image.onload = () => {
        URL.revokeObjectURL(objectUrl)
        const width = image.naturalWidth
        const height = image.naturalHeight
        const side = Math.min(width, height)
        if (!side) {
          reject(new Error('图片尺寸无效，请换一张图片。'))
          return
        }

        const canvas = document.createElement('canvas')
        const outputSize = 512
        canvas.width = outputSize
        canvas.height = outputSize
        const context = canvas.getContext('2d')
        if (!context) {
          reject(new Error('当前环境无法处理图片，请换一张图片。'))
          return
        }

        context.drawImage(
          image,
          (width - side) / 2,
          (height - side) / 2,
          side,
          side,
          0,
          0,
          outputSize,
          outputSize
        )

        let dataUrl = ''
        try {
          dataUrl = canvas.toDataURL('image/webp', 0.88)
        } catch {
          reject(new Error('图片压缩失败，请换一张图片。'))
          return
        }

        if (
          !/^data:image\/(?:png|jpeg|webp);base64,/.test(dataUrl) ||
          dataUrl.length > 2_000_000
        ) {
          reject(new Error('图片压缩后仍然过大，请换一张更简单的图片。'))
          return
        }
        resolve(dataUrl)
      }

      image.onerror = () => {
        URL.revokeObjectURL(objectUrl)
        reject(new Error('图片读取失败，请换一张图片。'))
      }
      image.src = objectUrl
    })
  }

  Object.assign(Echo, {
    escapeHtml,
    createId,
    formatTime,
    formatClock,
    truncate,
    errorMessage,
    confirm: confirmDialog,
    avatarMarkup,
    toast,
    fillIcons,
    attachAutoResize,
    fileToAvatarDataUrl
  })
})()
