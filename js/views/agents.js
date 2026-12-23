(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})
  Echo.views = Echo.views || {}

  const EMOJI_CHOICES = [
    '🙂',
    '😎',
    '🌙',
    '🦊',
    '🐳',
    '🌿',
    '☕',
    '🎧',
    '🪐',
    '🍓',
    '🐈',
    '👻'
  ]
  const COLOR_CHOICES = [
    '#C8553D',
    '#D98E4A',
    '#426B5E',
    '#3D6B99',
    '#7B5EA7',
    '#A64B6B',
    '#55606E',
    '#8C7A5B'
  ]

  Echo.views.agents = function (ctx) {
    const element = document.createElement('div')
    element.className = 'page page--agents'
    element.innerHTML =
      '<header class="page-head page-head--compact">' +
      '  <div>' +
      '    <p class="eyebrow">AGENT LIBRARY · 你的角色库</p>' +
      '    <h1>智能体库</h1>' +
      '    <p class="page-desc">在这里添加、编辑、删除、导入和导出智能体。</p>' +
      '  </div>' +
      '  <div class="page-actions">' +
      '    <button class="btn btn-ghost btn-small" type="button" id="new-agent-btn">' +
      Echo.icon('plus', 15) +
      '<span>新建智能体</span></button>' +
      '    <button class="btn btn-ghost btn-small" type="button" id="import-agent-btn">' +
      Echo.icon('import', 15) +
      '<span>导入 JSON</span></button>' +
      '  </div>' +
      '</header>' +
      '<div id="agent-grid"></div>'

    const grid = element.querySelector('#agent-grid')
    const importButton = element.querySelector('#import-agent-btn')
    const newButton = element.querySelector('#new-agent-btn')

    let agents = ctx.agents.slice()
    let activeEditor = null

    function showAlert(message, kind) {
      if (!message) return
      void Echo.notice(message, kind || 'error')
    }

    function renderGrid() {
      element.classList.toggle('page--empty', !agents.length)
      if (!agents.length) {
        grid.innerHTML =
          '<div class="empty-state card">' +
          '<div class="empty-state__mark" aria-hidden="true">' +
          Echo.icon('sparkles', 26) +
          '</div>' +
          '<p class="eyebrow">NO AGENTS YET</p>' +
          '<h2>还差一个「你」</h2>' +
          '<p>创建第一个智能体：给它一个名字、一张头像，再贴上你平时说话的样子。它不会替你预测未来，但会认真学会你的语气。</p>' +
          '<div class="empty-state__actions">' +
          '<button class="btn btn-primary" type="button" data-action="new">' +
          Echo.icon('plus') +
          '新建智能体</button>' +
          '<button class="btn btn-ghost" type="button" data-action="import">' +
          Echo.icon('import') +
          '导入 JSON</button>' +
          '</div>' +
          '</div>'
        return
      }

      const cards = agents
        .map((agent) => {
          const id = Echo.escapeHtml(agent.id)
          const name = Echo.escapeHtml(agent.name)
          const personality = Echo.escapeHtml(
            Echo.truncate(agent.personality, 120)
          )
          const alias = agent.ownerAlias
            ? '<span>语料身份：' +
              Echo.escapeHtml(agent.ownerAlias) +
              '</span>'
            : ''
          return (
            '<article class="agent-card card">' +
            '<div class="agent-card__top">' +
            Echo.avatarMarkup(agent, 'lg') +
            '<div class="agent-card__title">' +
            '<h3>' +
            name +
            '</h3>' +
            '</div>' +
            '</div>' +
            '<p class="agent-card__personality">' +
            personality +
            '</p>' +
            (alias
              ? '<div class="agent-card__meta">' + alias + '</div>'
              : '') +
            '<div class="agent-card__actions">' +
            '<button class="btn btn-ghost btn-small" type="button" data-action="edit" data-id="' +
            id +
            '">' +
            Echo.icon('edit', 15) +
            '编辑</button>' +
            '<button class="btn btn-ghost btn-small" type="button" data-action="export" data-id="' +
            id +
            '">' +
            Echo.icon('export', 15) +
            '导出</button>' +
            '<button class="icon-btn icon-btn--danger agent-card__delete" type="button" data-action="delete" data-id="' +
            id +
            '" aria-label="删除智能体 ' +
            name +
            '">' +
            Echo.icon('trash', 16) +
            '</button>' +
            '</div>' +
            '</article>'
          )
        })
        .join('')

      grid.innerHTML = '<div class="agent-grid">' + cards + '</div>'
    }

    function setAgents(next) {
      agents = next.slice()
      ctx.setAgents(next.slice())
    }

    async function handleImport() {
      showAlert('')
      importButton.disabled = true
      try {
        const result = await window.echo.agents.importFile()
        if (!result || result.canceled) return
        if (!result.ok) {
          showAlert(result.error || '导入失败，请确认文件来自「Echo智能体」的导出功能。')
          return
        }
        setAgents(agents.concat([result.agent]))
        renderGrid()
        Echo.toast('已导入「' + result.agent.name + '」', 'success')
      } catch (error) {
        showAlert(Echo.errorMessage(error))
      } finally {
        importButton.disabled = false
      }
    }

    async function handleExport(agent, trigger) {
      showAlert('')
      const confirmed = await Echo.confirm(
        '导出「' +
          agent.name +
          '」？\n\n导出的 JSON 会包含这个智能体的身份与人物设定和聊天语料，请只保存到安全的位置。'
      )
      if (!confirmed) return

      if (trigger) trigger.disabled = true
      try {
        const result = await window.echo.agents.exportFile(agent.id)
        if (!result || result.canceled) return
        if (!result.ok) {
          showAlert(result.error || '导出失败，请稍后再试。')
          return
        }
        Echo.toast('智能体已导出为 JSON 文件', 'success')
      } catch (error) {
        showAlert(Echo.errorMessage(error))
      } finally {
        if (trigger && trigger.isConnected) trigger.disabled = false
      }
    }

    async function handleDelete(agent, trigger) {
      showAlert('')
      const confirmed = await Echo.confirm(
        '删除智能体「' +
          agent.name +
          '」？\n\n此操作不可恢复。已有的话题和双人场次会保留为只读历史，可在单人对话中逐个删除。'
      )
      if (!confirmed) return

      if (trigger) trigger.disabled = true
      try {
        const removed = await window.echo.agents.remove(agent.id)
        if (!removed) {
          showAlert('这个智能体已经不存在了，刷新后再试。')
          return
        }
        setAgents(agents.filter((item) => item.id !== agent.id))
        renderGrid()
        Echo.toast('已删除「' + agent.name + '」，历史记录已保留', 'success')
      } catch (error) {
        showAlert(Echo.errorMessage(error))
      } finally {
        if (trigger && trigger.isConnected) trigger.disabled = false
      }
    }

    grid.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]')
      if (!target) return
      const action = target.getAttribute('data-action')

      if (action === 'new') {
        openEditor(null)
        return
      }
      if (action === 'import') {
        void handleImport()
        return
      }

      const agent = agents.find(
        (item) => item.id === target.getAttribute('data-id')
      )
      if (!agent) return

      if (action === 'edit') openEditor(agent)
      if (action === 'export') void handleExport(agent, target)
      if (action === 'delete') void handleDelete(agent, target)
    })

    newButton.addEventListener('click', () => openEditor(null))
    importButton.addEventListener('click', () => void handleImport())

    /* ---------------------------------------------------------------- */
    /* 智能体编辑器（原生 DOM 弹窗）                                      */
    /* ---------------------------------------------------------------- */

    function openEditor(agent) {
      if (activeEditor) activeEditor.close(true)

      const modalRoot = document.getElementById('modal-root')
      if (!modalRoot) return

      const isNew = !agent
      const initial = {
        name: agent ? agent.name : '',
        ownerAlias: agent ? agent.ownerAlias : '',
        personality: agent ? agent.personality : '',
        chatLog: agent ? agent.chatLog : '',
        avatarDataUrl: agent ? agent.avatarDataUrl : null,
        avatarEmoji: agent ? agent.avatarEmoji || '' : '🙂',
        avatarColor: agent ? agent.avatarColor : '#C8553D'
      }

      let avatarDataUrl = initial.avatarDataUrl
      let avatarEmoji = initial.avatarEmoji
      let avatarColor = initial.avatarColor
      let saving = false
      let avatarBusy = false
      let closed = false
      let closePromptPending = false

      const previousFocus = document.activeElement
      const appShell = document.querySelector('.app-shell')
      const previousShellInert = appShell ? appShell.inert : false
      const emojiChoices = EMOJI_CHOICES.slice()
      if (avatarEmoji && !emojiChoices.includes(avatarEmoji)) {
        emojiChoices.unshift(avatarEmoji)
      }
      const colorChoices = COLOR_CHOICES.slice()
      if (
        /^#[0-9a-fA-F]{6}$/.test(avatarColor) &&
        !colorChoices.includes(avatarColor.toUpperCase()) &&
        !colorChoices.includes(avatarColor)
      ) {
        colorChoices.unshift(avatarColor)
      }

      const overlay = document.createElement('div')
      overlay.className = 'modal-backdrop'
      overlay.innerHTML =
        '<section class="modal agent-editor" role="dialog" aria-modal="true" aria-labelledby="agent-editor-title">' +
        '  <header class="modal-head">' +
        '    <div>' +
        '      <p class="eyebrow">AGENT STUDIO</p>' +
        '      <h2 id="agent-editor-title">' +
        (isNew ? '创建智能体' : '编辑智能体') +
        '</h2>' +
        '    </div>' +
        '    <button class="icon-btn" type="button" id="editor-close" aria-label="关闭">' +
        Echo.icon('close') +
        '</button>' +
        '  </header>' +
        '  <div class="modal-body">' +
        '    <section class="editor-avatar">' +
        '      <div class="editor-avatar__preview" id="editor-avatar-preview"></div>' +
        '      <div class="editor-avatar__controls">' +
        '        <span class="field-label">头像与底色</span>' +
        '        <div class="emoji-row" id="editor-emojis">' +
        '<button class="emoji-option" type="button" data-emoji="" aria-label="使用名字首字"><span class="emoji-option__text">首字</span></button>' +
        emojiChoices
          .map(
            (emoji) =>
              '<button class="emoji-option" type="button" data-emoji="' +
              Echo.escapeHtml(emoji) +
              '" aria-label="头像表情 ' +
              Echo.escapeHtml(emoji) +
              '"><span aria-hidden="true">' +
              Echo.escapeHtml(emoji) +
              '</span></button>'
          )
          .join('') +
        '</div>' +
        '        <div class="swatch-row" id="editor-colors">' +
        colorChoices
          .map(
            (color) =>
              '<button class="swatch" type="button" data-color="' +
              Echo.escapeHtml(color) +
              '" style="background:' +
              Echo.escapeHtml(color) +
              '" aria-label="头像底色 ' +
              Echo.escapeHtml(color) +
              '"></button>'
          )
          .join('') +
        '          <label class="color-picker-label">自定义 <input type="color" id="editor-color" value="' +
        Echo.escapeHtml(/^#[0-9a-fA-F]{6}$/.test(avatarColor) ? avatarColor : '#C8553D') +
        '"></label>' +
        '        </div>' +
        '        <div class="avatar-upload">' +
        '          <button class="btn btn-soft btn-small" type="button" id="editor-upload">' +
        Echo.icon('upload', 15) +
        '上传图片</button>' +
        '          <button class="btn btn-ghost btn-small" type="button" id="editor-remove-image" hidden>移除图片</button>' +
        '          <input type="file" id="editor-file" accept="image/png,image/jpeg,image/webp" hidden>' +
        '          <span class="hint" id="editor-avatar-hint">建议上传正方形图片，会自动裁切并压缩。</span>' +
        '        </div>' +
        '      </div>' +
        '    </section>' +
        '    <div class="form-grid">' +
        '      <label class="field">' +
        '        <span class="field-label">名称 <em>必填</em></span>' +
        '        <input id="editor-name" type="text" maxlength="40" autocomplete="off" placeholder="例如：周一不想上班的我" value="' +
        Echo.escapeHtml(initial.name) +
        '">' +
        '        <span class="field-error" id="editor-name-error" hidden></span>' +
        '      </label>' +
        '      <label class="field">' +
        '        <span class="field-label">语料中的你（可选）</span>' +
        '        <input id="editor-owner" type="text" maxlength="60" autocomplete="off" placeholder="例如：我 / 微信昵称" value="' +
        Echo.escapeHtml(initial.ownerAlias) +
        '">' +
        '      </label>' +
        '    </div>' +
        '    <p class="hint form-hint">按「说话人：内容」分行粘贴完整聊天记录时，会结合「语料中的你」只提取本人发言给模型（不填时尝试识别「我」）；只粘贴本人消息时可以留空。</p>' +
        '    <label class="field">' +
        '      <span class="field-label">身份与人物设定 <em>必填</em></span>' +
        '      <textarea id="editor-personality" rows="3" maxlength="4000" placeholder="例如：27 岁，在杭州做产品设计；是对方认识多年的朋友。">' +
        Echo.escapeHtml(initial.personality) +
        '</textarea>' +
        '      <span class="field-error" id="editor-personality-error" hidden></span>' +
        '    </label>' +
        '    <div class="field">' +
        '      <div class="field__head">' +
        '        <span class="field-label">聊天语录 / 聊天记录 <em>必填</em></span>' +
        '        <button class="text-btn" type="button" id="editor-sample">填入示例语料</button>' +
        '      </div>' +
        '      <textarea id="editor-chatlog" class="chatlog-input" rows="3" maxlength="200000" placeholder="把你说过的话粘贴到这里。可以只贴本人消息，也可以贴完整聊天记录（每行「说话人：内容」，并填写上面的「语料中的你」）。">' +
        Echo.escapeHtml(initial.chatLog) +
        '</textarea>' +
        '      <span class="field-error" id="editor-chatlog-error" hidden></span>' +
        '    </div>' +
        '    <p class="hint">聊天记录会保存在本机，并在对话时直接作为提示词的一部分发送给 DeepSeek API。请只粘贴你愿意交给它的内容。</p>' +
        '  </div>' +
        '  <footer class="modal-foot">' +
        '    <div class="modal-foot__actions">' +
        '      <button class="btn btn-primary" type="button" id="editor-save">' +
        (isNew ? '创建智能体' : '保存修改') +
        '</button>' +
        '    </div>' +
        '  </footer>' +
        '</section>'
      modalRoot.appendChild(overlay)
      if (appShell) appShell.inert = true

      const refs = {
        close: overlay.querySelector('#editor-close'),
        preview: overlay.querySelector('#editor-avatar-preview'),
        emojiRow: overlay.querySelector('#editor-emojis'),
        colorRow: overlay.querySelector('#editor-colors'),
        colorInput: overlay.querySelector('#editor-color'),
        uploadButton: overlay.querySelector('#editor-upload'),
        removeImageButton: overlay.querySelector('#editor-remove-image'),
        fileInput: overlay.querySelector('#editor-file'),
        avatarHint: overlay.querySelector('#editor-avatar-hint'),
        name: overlay.querySelector('#editor-name'),
        owner: overlay.querySelector('#editor-owner'),
        personality: overlay.querySelector('#editor-personality'),
        chatLog: overlay.querySelector('#editor-chatlog'),
        sampleButton: overlay.querySelector('#editor-sample'),
        saveButton: overlay.querySelector('#editor-save')
      }

      function currentSnapshot() {
        return JSON.stringify({
          name: refs.name.value,
          ownerAlias: refs.owner.value,
          personality: refs.personality.value,
          chatLog: refs.chatLog.value,
          avatarDataUrl,
          avatarEmoji,
          avatarColor
        })
      }
      const initialSnapshot = currentSnapshot()


      function updatePreview() {
        refs.preview.innerHTML = Echo.avatarMarkup(
          {
            name: refs.name.value,
            avatarDataUrl,
            avatarEmoji,
            avatarColor
          },
          'xl'
        )
      }

      function refreshEmojiSelection() {
        refs.emojiRow.querySelectorAll('[data-emoji]').forEach((button) => {
          button.classList.toggle(
            'is-selected',
            button.getAttribute('data-emoji') === avatarEmoji
          )
          button.setAttribute(
            'aria-pressed',
            button.getAttribute('data-emoji') === avatarEmoji ? 'true' : 'false'
          )
        })
      }

      function refreshColorSelection() {
        refs.colorRow.querySelectorAll('[data-color]').forEach((button) => {
          button.classList.toggle(
            'is-selected',
            button
              .getAttribute('data-color')
              .toLowerCase() === avatarColor.toLowerCase()
          )
        })
        if (/^#[0-9a-fA-F]{6}$/.test(avatarColor)) {
          refs.colorInput.value = avatarColor
        }
      }

      function refreshBusyState() {
        refs.saveButton.disabled = saving || avatarBusy
        refs.uploadButton.disabled = saving || avatarBusy
        refs.sampleButton.disabled = saving || avatarBusy
      }

      async function handleAvatarFile(file) {
        if (!file) return
        avatarBusy = true
        refreshBusyState()
        refs.avatarHint.className = 'hint'
        refs.avatarHint.textContent = '正在处理图片…'
        try {
          const dataUrl = await Echo.fileToAvatarDataUrl(file)
          avatarDataUrl = dataUrl
          refs.removeImageButton.hidden = false
          refs.avatarHint.textContent = '图片已处理，保存后生效。'
          updatePreview()
        } catch (error) {
          refs.avatarHint.className = 'hint'
          refs.avatarHint.textContent = '未使用这张图片，当前头像保持不变。'
          void Echo.notice(Echo.errorMessage(error), 'error')
        } finally {
          avatarBusy = false
          refreshBusyState()
          refs.fileInput.value = ''
        }
      }

      async function saveAgent() {
        if (saving) return

        const name = refs.name.value.trim()
        const personality = refs.personality.value.trim()
        const chatLog = refs.chatLog.value.trim()
        const ownerAlias = refs.owner.value.trim()

        Echo.setFieldInvalid(refs.name, '')
        Echo.setFieldInvalid(refs.personality, '')
        Echo.setFieldInvalid(refs.chatLog, '')
        let firstInvalid = null
        if (!name) {
          Echo.setFieldInvalid(refs.name, '请先给智能体起一个名字。')
          firstInvalid = refs.name
        }
        if (!personality) {
          Echo.setFieldInvalid(refs.personality, '请填写身份与人物设定。')
          if (!firstInvalid) firstInvalid = refs.personality
        }
        if (!chatLog) {
          Echo.setFieldInvalid(
            refs.chatLog,
            '请粘贴至少一段聊天记录，让智能体学会你的说话方式。'
          )
          if (!firstInvalid) firstInvalid = refs.chatLog
        }
        if (firstInvalid) {
          firstInvalid.focus()
          return
        }
        saving = true
        refreshBusyState()
        refs.saveButton.textContent = '保存中…'
        refs.close.disabled = true

        try {
          const saved = await window.echo.agents.save({
            id: agent ? agent.id : undefined,
            name,
            avatarDataUrl,
            avatarEmoji,
            avatarColor,
            personality,
            chatLog,
            ownerAlias
          })
          const next = agent
            ? agents.map((item) => (item.id === saved.id ? saved : item))
            : agents.concat([saved])
          setAgents(next)
          renderGrid()
          closeEditor(true)
          Echo.toast(isNew ? '智能体已创建' : '修改已保存', 'success')
        } catch (error) {
          saving = false
          refreshBusyState()
          refs.saveButton.textContent = isNew ? '创建智能体' : '保存修改'
          refs.close.disabled = false
          void Echo.notice(Echo.errorMessage(error), 'error')
        }
      }

      async function closeEditor(force) {
        if (closed) return
        if (saving && !force) return
        if (!force && currentSnapshot() !== initialSnapshot) {
          if (closePromptPending) return
          closePromptPending = true
          let confirmed = false
          try {
            confirmed = await Echo.confirm('当前编辑内容尚未保存，确定关闭吗？')
          } finally {
            closePromptPending = false
          }
          if (!confirmed) return
          if (closed) return
          if (saving && !force) return
        }

        closed = true
        document.removeEventListener('keydown', onKeyDown)
        overlay.remove()
        if (appShell) appShell.inert = previousShellInert
        if (activeEditor && activeEditor.overlay === overlay) {
          activeEditor = null
        }
        if (previousFocus && previousFocus.isConnected) {
          try {
            previousFocus.focus()
          } catch {
            // 忽略恢复焦点失败。
          }
        }
      }

      function onKeyDown(event) {
        if (event.key === 'Escape') {
          // 确认框自己处理 Esc；不要让它顺带触发编辑器的未保存确认。
          if (
            document.querySelector(
              'dialog.confirm-dialog[open], dialog.notice-dialog[open]'
            )
          )
            return
          event.preventDefault()
          void closeEditor(false)
        }
      }

      overlay.addEventListener('mousedown', (event) => {
        if (event.target === overlay) void closeEditor(false)
      })
      document.addEventListener('keydown', onKeyDown)

      refs.close.addEventListener('click', () => void closeEditor(false))
      refs.saveButton.addEventListener('click', () => void saveAgent())

      refs.emojiRow.addEventListener('click', (event) => {
        const button = event.target.closest('[data-emoji]')
        if (!button) return
        avatarEmoji = button.getAttribute('data-emoji') || ''
        if (avatarDataUrl) {
          avatarDataUrl = null
          refs.removeImageButton.hidden = true
          refs.avatarHint.className = 'hint'
          refs.avatarHint.textContent = '已切换为表情 / 名字首字头像。'
        }
        refreshEmojiSelection()
        updatePreview()
      })

      refs.colorRow.addEventListener('click', (event) => {
        const button = event.target.closest('[data-color]')
        if (!button) return
        avatarColor = button.getAttribute('data-color') || '#C8553D'
        if (avatarDataUrl) {
          avatarDataUrl = null
          refs.removeImageButton.hidden = true
          refs.avatarHint.className = 'hint'
          refs.avatarHint.textContent = '已切换为表情 / 名字首字头像。'
        }
        refreshColorSelection()
        updatePreview()
      })

      refs.colorInput.addEventListener('input', () => {
        avatarColor = refs.colorInput.value
        if (avatarDataUrl) {
          avatarDataUrl = null
          refs.removeImageButton.hidden = true
          refs.avatarHint.className = 'hint'
          refs.avatarHint.textContent = '已切换为表情 / 名字首字头像。'
        }
        refreshColorSelection()
        updatePreview()
      })

      refs.name.addEventListener('input', updatePreview)
      refs.name.addEventListener('input', () =>
        Echo.setFieldInvalid(refs.name, '')
      )
      refs.personality.addEventListener('input', () =>
        Echo.setFieldInvalid(refs.personality, '')
      )
      refs.chatLog.addEventListener('input', () =>
        Echo.setFieldInvalid(refs.chatLog, '')
      )

      refs.uploadButton.addEventListener('click', () => refs.fileInput.click())
      refs.fileInput.addEventListener('change', () => {
        void handleAvatarFile(refs.fileInput.files && refs.fileInput.files[0])
      })
      refs.removeImageButton.addEventListener('click', () => {
        avatarDataUrl = null
        refs.removeImageButton.hidden = true
        refs.avatarHint.className = 'hint'
        refs.avatarHint.textContent = '已移除图片，将使用表情 / 名字首字作为头像。'
        updatePreview()
      })

      refs.sampleButton.addEventListener('click', async () => {
        if (
          refs.chatLog.value.trim() &&
          !(await Echo.confirm('要用示例语料替换当前输入吗？'))
        ) {
          return
        }
        refs.chatLog.value = Echo.prompts.SAMPLE_CHAT_LOG
        Echo.setFieldInvalid(refs.chatLog, '')
        if (!refs.owner.value.trim()) refs.owner.value = '我'
        refs.chatLog.focus()
      })

      activeEditor = {
        overlay,
        close: closeEditor
      }

      refreshEmojiSelection()
      refreshColorSelection()
      refs.removeImageButton.hidden = !avatarDataUrl
      if (avatarDataUrl) {
        refs.avatarHint.textContent = '已上传图片，保存后生效。'
      }
      updatePreview()
      refreshBusyState()
      // 保留弹窗顶部（头像预览）可见；不让聚焦把滚动容器拉到下方。
      refs.name.focus({ preventScroll: true })
    }

    renderGrid()
    if (ctx.consumeOpenAgentEditor && ctx.consumeOpenAgentEditor()) {
      openEditor(null)
    }

    return {
      element,
      destroy() {
        if (activeEditor) activeEditor.close(true)
      }
    }
  }
})()
