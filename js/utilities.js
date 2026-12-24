(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})

  const STREAM_REVEAL_INTERVAL_MS = 24
  const HAN_CHAR_RE = /\p{Script=Han}/u
  const CONTENT_CHAR_RE = /[\p{L}\p{N}\p{Extended_Pictographic}]/u
  const HORIZONTAL_SPACE_RE = /[ \t\u3000]/
  const QUOTE_OPENERS = new Set(['“', '「', '『', '（', '(', '【', '['])
  const QUOTE_CLOSERS = new Set(['”', '」', '』', '）', ')', '】', ']'])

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

  /**
   * 把段落内的换行、空行和多余空白折叠为空格，供旧消息显示和旁白/普通文本使用。
   * 新生成的智能体回复还会先经过 limitAssistantToOneSentence 强制单句；用户自己输入的
   * 消息（包括 Shift+Enter 换行）不经过这里。
   */
  function normalizeAssistantText(value) {
    return String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]*\n\s*/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim()
  }

  /**
   * 强制新生成的智能体回复只保留第一句：
   * - 句末中文标点、换行、中文汉字之间的空格都会结束第一句；
   * - 中文句号不作为最终句号保留；问号 / 感叹号原样保留；
   * - 引号 / 括号内部不作为句子边界；
   * - 历史消息不经过这里，只有新生成的回复使用它。
   */
  function limitAssistantToOneSentence(value) {
    const raw = String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .trim()
    if (!raw) return ''

    const chars = Array.from(raw)
    let quoteDepth = 0
    let hasContent = false
    let boundary = -1
    let includeBoundary = false

    for (let index = 0; index < chars.length; index += 1) {
      const char = chars[index]
      if (QUOTE_OPENERS.has(char)) {
        quoteDepth += 1
        continue
      }
      if (QUOTE_CLOSERS.has(char)) {
        if (quoteDepth > 0) quoteDepth -= 1
        continue
      }

      if (quoteDepth === 0) {
        if (char === '\n' && hasContent) {
          boundary = index
          break
        }
        if (char === '。' && hasContent) {
          boundary = index
          break
        }
        if ((char === '！' || char === '？') && hasContent) {
          boundary = index
          includeBoundary = true
          break
        }
        if (HORIZONTAL_SPACE_RE.test(char)) {
          let end = index + 1
          while (end < chars.length && HORIZONTAL_SPACE_RE.test(chars[end])) {
            end += 1
          }
          if (
            hasContent &&
            HAN_CHAR_RE.test(chars[index - 1] || '') &&
            HAN_CHAR_RE.test(chars[end] || '')
          ) {
            boundary = index
            break
          }
          index = end - 1
          continue
        }
      }

      if (CONTENT_CHAR_RE.test(char)) hasContent = true
    }

    let result =
      boundary === -1
        ? raw
        : chars
            .slice(0, includeBoundary ? boundary + 1 : boundary)
            .join('')
            .trim()

    if (result.endsWith('。')) {
      const withoutPeriod = result.slice(0, -1).trimEnd()
      if (CONTENT_CHAR_RE.test(withoutPeriod)) result = withoutPeriod
    }
    return result || raw
  }

  /**
   * 新生成智能体回复的统一入口：先强制只保留第一句，再处理空白。
   */
  function normalizeAssistantReply(value) {
    return normalizeAssistantText(limitAssistantToOneSentence(value))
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

  let dialogQueue = Promise.resolve()
  let dialogSequence = 0

  function fillDialogMessage(container, message) {
    const text = String(message == null ? '' : message)
    const paragraphs = text.replace(/\r\n?/g, '\n').trim().split(/\n{2,}/)
    for (const raw of paragraphs) {
      const content = raw.replace(/^\n+|\n+$/g, '')
      if (!content) continue
      const paragraph = document.createElement('p')
      paragraph.className = 'confirm-paragraph'
      paragraph.textContent = content
      container.appendChild(paragraph)
    }
  }

  function openConfirmDialog(message) {
    return new Promise((resolve) => {
      if (typeof document === 'undefined' || !document.body) {
        resolve(false)
        return
      }

      const sequence = ++dialogSequence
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
        '    <div class="confirm-message" id="' + messageId + '"></div>' +
        '  </div>' +
        '  <footer class="modal-foot">' +
        '    <div class="modal-foot__actions">' +
        '      <button class="btn btn-ghost" type="button" data-confirm-cancel>取消</button>' +
        '      <button class="btn btn-primary" type="button" data-confirm-ok>确定</button>' +
        '    </div>' +
        '  </footer>' +
        '</section>'
      fillDialogMessage(dialog.querySelector('.confirm-message'), message)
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
    const result = dialogQueue.then(run, run)
    dialogQueue = result.catch(() => false)
    return result
  }

  function openNoticeDialog(message, kind) {
    return new Promise((resolve) => {
      if (typeof document === 'undefined' || !document.body) {
        resolve()
        return
      }

      const tone =
        kind === 'success' || kind === 'error' ? kind : 'info'
      const title =
        tone === 'success' ? '操作成功' : tone === 'error' ? '操作失败' : '提示'
      const eyebrow =
        tone === 'success' ? 'SUCCESS' : tone === 'error' ? 'ERROR' : 'NOTICE'
      const sequence = ++dialogSequence
      const titleId = 'echo-notice-title-' + sequence
      const messageId = 'echo-notice-message-' + sequence
      const dialog = document.createElement('dialog')
      dialog.className = 'notice-dialog'
      dialog.setAttribute('aria-modal', 'true')
      dialog.setAttribute('aria-labelledby', titleId)
      dialog.setAttribute('aria-describedby', messageId)
      dialog.innerHTML =
        '<section class="modal confirm-card notice-card notice-card--' +
        tone +
        '">' +
        '  <header class="modal-head confirm-head">' +
        '    <div>' +
        '      <p class="eyebrow">' +
        eyebrow +
        '</p>' +
        '      <h2 id="' +
        titleId +
        '">' +
        title +
        '</h2>' +
        '    </div>' +
        '  </header>' +
        '  <div class="modal-body confirm-body">' +
        '    <div class="confirm-message" id="' +
        messageId +
        '"></div>' +
        '  </div>' +
        '  <footer class="modal-foot">' +
        '    <div class="modal-foot__actions">' +
        '      <button class="btn btn-primary" type="button" data-notice-ok>知道了</button>' +
        '    </div>' +
        '  </footer>' +
        '</section>'
      fillDialogMessage(dialog.querySelector('.confirm-message'), message)
      document.body.appendChild(dialog)

      let settled = false
      function finish() {
        if (settled) return
        settled = true
        dialog.removeEventListener('cancel', onCancel)
        dialog.removeEventListener('click', onBackdropClick)
        dialog.removeEventListener('keydown', stopEscapeBubble)
        if (dialog.open) dialog.close()
        dialog.remove()
        resolve()
      }
      function onCancel(event) {
        event.preventDefault()
        finish()
      }
      function onBackdropClick(event) {
        if (event.target === dialog) finish()
      }
      function stopEscapeBubble(event) {
        if (event.key === 'Escape') event.stopPropagation()
      }

      dialog.addEventListener('cancel', onCancel)
      dialog.addEventListener('click', onBackdropClick)
      dialog.addEventListener('keydown', stopEscapeBubble)
      dialog
        .querySelector('[data-notice-ok]')
        .addEventListener('click', finish)

      try {
        dialog.showModal()
      } catch (error) {
        console.error('[echo] 结果提示框打开失败：', error)
        finish()
        return
      }
      dialog.querySelector('[data-notice-ok]').focus()
    })
  }

  /**
   * 先显示处理中、完成后原地切成成功/失败状态的提示框。
   * 用于 API 连接测试等需要等待结果的操作，避免“正在测试”后再叠一层结果弹窗。
   */
  function openPendingNotice(initialMessage, options) {
    if (typeof document === 'undefined' || !document.body) {
      return { finish() {}, canceled: false }
    }
    const cancelCallback =
      options && typeof options.onCancel === 'function'
        ? options.onCancel
        : null
    const sequence = ++dialogSequence
    const titleId = 'echo-notice-title-' + sequence
    const messageId = 'echo-notice-message-' + sequence
    const dialog = document.createElement('dialog')
    dialog.className = 'notice-dialog'
    dialog.setAttribute('aria-modal', 'true')
    dialog.setAttribute('aria-labelledby', titleId)
    dialog.setAttribute('aria-describedby', messageId)
    dialog.innerHTML =
      '<section class="modal confirm-card notice-card notice-card--pending">' +
      '  <header class="modal-head confirm-head">' +
      '    <div>' +
      '      <p class="eyebrow">PLEASE WAIT</p>' +
      '      <h2 id="' +
      titleId +
      '">请稍候</h2>' +
      '    </div>' +
      '  </header>' +
      '  <div class="modal-body confirm-body">' +
      '    <div class="confirm-message" id="' +
      messageId +
      '"></div>' +
      '  </div>' +
      '  <footer class="modal-foot">' +
      '    <div class="modal-foot__actions">' +
      '      <button class="btn btn-ghost" type="button" data-notice-cancel>取消</button>' +
      '      <button class="btn btn-primary" type="button" data-notice-ok hidden disabled>知道了</button>' +
      '    </div>' +
      '  </footer>' +
      '</section>'
    const card = dialog.querySelector('.notice-card')
    const eyebrow = card.querySelector('.eyebrow')
    const titleEl = card.querySelector('h2')
    const messageEl = dialog.querySelector('.confirm-message')
    const button = dialog.querySelector('[data-notice-ok]')
    const cancelButton = dialog.querySelector('[data-notice-cancel]')
    fillDialogMessage(messageEl, initialMessage)
    document.body.appendChild(dialog)

    const view = {
      ready: false,
      closed: false,
      canceled: false,
      finish(message, kind) {
        if (view.closed || !dialog.isConnected) return
        const tone =
          kind === 'success' || kind === 'error' ? kind : 'info'
        view.ready = true
        card.classList.remove(
          'notice-card--pending',
          'notice-card--success',
          'notice-card--error',
          'notice-card--info'
        )
        card.classList.add('notice-card--' + tone)
        eyebrow.textContent =
          tone === 'success'
            ? 'SUCCESS'
            : tone === 'error'
              ? 'ERROR'
              : 'NOTICE'
        titleEl.textContent =
          tone === 'success'
            ? '操作成功'
            : tone === 'error'
              ? '操作失败'
              : '提示'
        messageEl.innerHTML = ''
        fillDialogMessage(messageEl, message)
        cancelButton.hidden = true
        button.hidden = false
        button.disabled = false
        button.focus()
      }
    }

    function close() {
      if (view.closed) return
      view.closed = true
      dialog.removeEventListener('cancel', onCancel)
      dialog.removeEventListener('click', onBackdropClick)
      dialog.removeEventListener('keydown', stopEscapeBubble)
      if (dialog.open) dialog.close()
      dialog.remove()
    }
    function onCancel(event) {
      event.preventDefault()
      if (view.ready) close()
    }
    function onBackdropClick(event) {
      if (view.ready && event.target === dialog) close()
    }
    function stopEscapeBubble(event) {
      if (event.key === 'Escape') event.stopPropagation()
      if (event.key === 'Escape' && !view.ready) event.preventDefault()
    }

    dialog.addEventListener('cancel', onCancel)
    dialog.addEventListener('click', onBackdropClick)
    dialog.addEventListener('keydown', stopEscapeBubble)
    button.addEventListener('click', () => {
      if (view.ready) close()
    })
    cancelButton.addEventListener('click', () => {
      if (view.ready || view.closed) return
      view.canceled = true
      close()
      if (cancelCallback) cancelCallback()
    })

    try {
      dialog.showModal()
    } catch (error) {
      console.error('[echo] 处理中提示框打开失败：', error)
      close()
    }
    cancelButton.focus()
    return view
  }

  /**
   * 应用内结果提示框（成功 / 失败）。确认、结果提示共用队列，避免叠加模态层。
   */
  function noticeDialog(message, kind) {
    if (typeof document === 'undefined' || !document.body) {
      return Promise.resolve()
    }
    const run = () => openNoticeDialog(message, kind)
    const result = dialogQueue.then(run, run)
    dialogQueue = result.catch(() => undefined)
    return result
  }

  function safeColor(value) {
    return /^#[0-9a-fA-F]{6}$/.test(String(value || ''))
      ? value
      : '#C8553D'
  }

  /** 表单校验：直接在对应字段上标记错误，不用弹窗。 */
  function setFieldInvalid(control, message) {
    if (!control || typeof control.closest !== 'function') return
    const field = control.closest('.field')
    if (!field) return
    const invalid = Boolean(message)
    field.classList.toggle('is-invalid', invalid)
    if (invalid) control.setAttribute('aria-invalid', 'true')
    else control.removeAttribute('aria-invalid')
    const hint = field.querySelector('.field-error')
    if (hint) {
      hint.textContent = message || ''
      hint.hidden = !invalid
    }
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

  // 滚动条空闲时完全隐藏；滚动时短暂显示，鼠标移到滑杆上时也可以看到并拖动。
  ;(function installAutoHideScrollbars() {
    if (typeof document === 'undefined') return
    const timers = new WeakMap()
    function reveal(target) {
      if (!(target instanceof Element)) return
      target.classList.add('is-scrolling')
      const previous = timers.get(target)
      if (previous) window.clearTimeout(previous)
      timers.set(
        target,
        window.setTimeout(() => {
          target.classList.remove('is-scrolling')
          timers.delete(target)
        }, 900)
      )
    }
    document.addEventListener(
      'scroll',
      (event) => {
        const target = event.target
        if (target instanceof Element) reveal(target)
        else if (document.scrollingElement) reveal(document.scrollingElement)
      },
      true
    )
  })()

  /**
   * 生成期间通过容器上的 .is-scroll-locked 锁定用户滚动。
   * 只拦截用户输入；程序化的 scrollTop 自动跟随不受影响。
   */
  function attachScrollLock(container) {
    if (!container) return
    const locked = () => container.classList.contains('is-scroll-locked')
    const blockPointerScroll = (event) => {
      if (locked()) event.preventDefault()
    }
    const scrollKeys = new Set([
      'ArrowUp',
      'ArrowDown',
      'PageUp',
      'PageDown',
      'Home',
      'End',
      ' '
    ])
    container.addEventListener('wheel', blockPointerScroll, { passive: false })
    container.addEventListener('touchmove', blockPointerScroll, {
      passive: false
    })
    container.addEventListener('keydown', (event) => {
      if (locked() && scrollKeys.has(event.key)) event.preventDefault()
    })
    container.addEventListener('scroll', () => {
      if (!locked()) return
      if (
        container.scrollTop + container.clientHeight <
        container.scrollHeight - 1
      ) {
        container.scrollTop = container.scrollHeight
      }
    })
  }

  /**
   * 按 STREAM_REVEAL_INTERVAL_MS 逐字显示一段会持续增长的文本。
   * 输入法式的流式文本每次先整体规范化，再通过 setTarget 传入；显示结果通过
   * onUpdate 回调，调用方可以用 wait() 等它追上最新目标。
   */
  function createTextReveal(options) {
    const settings = options || {}
    const interval =
      Number(settings.interval) > 0
        ? Number(settings.interval)
        : STREAM_REVEAL_INTERVAL_MS
    const onUpdate =
      typeof settings.onUpdate === 'function' ? settings.onUpdate : () => {}
    let targetChars = []
    let shownChars = []
    let timer = 0
    let cancelled = false
    let waiters = []

    const getText = () => shownChars.join('')

    const settle = () => {
      if (shownChars.length < targetChars.length) return
      const resolvers = waiters.splice(0)
      for (const resolve of resolvers) resolve()
    }

    const schedule = () => {
      if (cancelled || timer) return
      if (shownChars.length >= targetChars.length) {
        settle()
        return
      }
      timer = window.setTimeout(() => {
        timer = 0
        if (cancelled) return
        if (shownChars.length < targetChars.length) {
          shownChars.push(targetChars[shownChars.length])
          onUpdate(getText())
        }
        if (shownChars.length < targetChars.length) schedule()
        else settle()
      }, interval)
    }

    const setTarget = (value) => {
      if (cancelled) return
      const next = Array.from(String(value == null ? '' : value))
      let common = 0
      while (
        common < shownChars.length &&
        common < next.length &&
        shownChars[common] === next[common]
      ) {
        common += 1
      }
      if (common < shownChars.length) {
        shownChars = next.slice(0, common)
        onUpdate(getText())
      }
      targetChars = next
      if (shownChars.length > targetChars.length) {
        shownChars = targetChars.slice()
        onUpdate(getText())
      }
      if (shownChars.length < targetChars.length) schedule()
      else settle()
    }

    const wait = () =>
      new Promise((resolve) => {
        if (cancelled || shownChars.length >= targetChars.length) {
          resolve()
        } else {
          waiters.push(resolve)
        }
      })

    const finish = () => {
      if (cancelled) return
      if (timer) {
        window.clearTimeout(timer)
        timer = 0
      }
      if (shownChars.length < targetChars.length) {
        shownChars = targetChars.slice()
        onUpdate(getText())
      }
      settle()
    }

    const cancel = () => {
      if (cancelled) return
      cancelled = true
      if (timer) {
        window.clearTimeout(timer)
        timer = 0
      }
      const resolvers = waiters.splice(0)
      for (const resolve of resolvers) resolve()
    }

    return { getText, setTarget, wait, finish, cancel }
  }

  Object.assign(Echo, {
    STREAM_REVEAL_INTERVAL_MS,
    escapeHtml,
    createId,
    formatTime,
    formatClock,
    truncate,
    normalizeAssistantText,
    limitAssistantToOneSentence,
    normalizeAssistantReply,
    errorMessage,
    confirm: confirmDialog,
    notice: noticeDialog,
    pendingNotice: openPendingNotice,
    setFieldInvalid,
    avatarMarkup,
    toast,
    fillIcons,
    attachAutoResize,
    attachScrollLock,
    createTextReveal,
    fileToAvatarDataUrl
  })
})()
