(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})
  Echo.views = Echo.views || {}

  const LAST_AGENT_KEY = 'echo.lastAgentId'
  const LAST_THREAD_PREFIX = 'echo.lastThread.'
  const NEW_TOPIC_MARKER = '__new__'
  const SUGGESTIONS = [
    '今天有点累，陪我聊两句。',
    '用你平时的语气，吐槽一下周一。',
    '最近有什么让你开心的小事？'
  ]

  function pageHead() {
    return (
      '<header class="page-head page-head--compact">' +
      '  <div>' +
      '    <p class="eyebrow">DIALOGUE · 单人对话</p>' +
      '    <h1>和 TA 聊聊</h1>' +
      '    <p class="page-desc">选一个智能体，像平时聊天一样开口。每个话题都分别保存在本机。</p>' +
      '  </div>' +
      '</header>'
    )
  }

  function emptyAgentsPage() {
    return (
      '<div class="empty-state card">' +
      '<div class="empty-state__mark" aria-hidden="true">' +
      Echo.icon('agents', 26) +
      '</div>' +
      '<p class="eyebrow">NO ONE TO TALK TO YET</p>' +
      '<h2>先创造一个「你」</h2>' +
      '<p>还没有智能体。去智能体库新建一个，把你说过的话喂给 AI，再回来开始聊天。</p>' +
      '<div class="empty-state__actions">' +
      '<button class="btn btn-primary" type="button" id="chat-empty-create">' +
      Echo.icon('plus') +
      '去智能体库</button>' +
      '</div>' +
      '</div>'
    )
  }

  function typingDots() {
    return (
      '<span class="typing-dots" aria-label="正在输入">' +
      '<i></i><i></i><i></i>' +
      '</span>'
    )
  }

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key) || ''
    } catch {
      return ''
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // localStorage 被禁用时仅失去“记住上次选择”的便利。
    }
  }

  function formatTopicTime(value) {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''
    const now = new Date()
    if (date.toDateString() === now.toDateString()) {
      return date.toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit'
      })
    }
    if (date.getFullYear() === now.getFullYear()) {
      return date.toLocaleDateString('zh-CN', {
        month: '2-digit',
        day: '2-digit'
      })
    }
    return date.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    })
  }

  Echo.views.chat = function (ctx) {
    const element = document.createElement('div')
    element.className = 'page page--chat'

    const activeAgents = ctx.agents.slice()
    let threads = []
    let agents = []
    let selectedId = ''
    let selectedThreadId = null
    let selectedMessages = []
    let loadingThreadId = ''
    let streaming = null
    let renamingThreadId = ''
    let loadToken = 0
    let destroyed = false

    function refreshThreads() {
      threads = Echo.historyStore
        .list()
        .filter((thread) => thread.kind === 'single')
      const activeIds = new Set(activeAgents.map((agent) => agent.id))
      const next = activeAgents.map((agent) => ({ ...agent, deleted: false }))
      const seen = new Set(activeIds)
      for (const thread of threads) {
        if (seen.has(thread.agentId)) continue
        if (!thread.agent || !thread.agent.id) continue
        seen.add(thread.agentId)
        next.push({ ...thread.agent, deleted: true })
      }
      agents = next
    }

    refreshThreads()

    function bindEmptyCreate(button) {
      if (!button) return
      button.addEventListener('click', () => {
        if (typeof ctx.openAgentCreator === 'function') {
          ctx.openAgentCreator()
        } else {
          ctx.navigate('agents')
        }
      })
    }

    if (!agents.length) {
      element.classList.add('page--empty')
      element.innerHTML = pageHead() + emptyAgentsPage()
      bindEmptyCreate(element.querySelector('#chat-empty-create'))
      return { element }
    }

    element.classList.add('page--stage')
    element.innerHTML =
      pageHead() +
      '<div class="chat-layout panel">' +
      '  <aside class="agent-rail">' +
      '    <div class="panel-head">' +
      '      <div>' +
      '        <p class="eyebrow">CHOOSE</p>' +
      '        <h2>对话对象</h2>' +
      '      </div>' +
      '      <span class="count-pill" id="chat-agent-count"></span>' +
      '    </div>' +
      '    <div class="agent-list" id="chat-agent-list"></div>' +
      '  </aside>' +
      '  <aside class="topic-rail">' +
      '    <div class="panel-head">' +
      '      <div>' +
      '        <p class="eyebrow">TOPICS</p>' +
      '        <h2>话题</h2>' +
      '      </div>' +
      '      <span class="count-pill" id="chat-topic-count"></span>' +
      '    </div>' +
      '    <button class="btn btn-primary btn-block new-topic-btn" id="chat-new-topic" type="button" aria-label="新话题">' +
      Echo.icon('plus', 15) +
      '<span>新话题</span></button>' +
      '    <div class="topic-list" id="chat-topic-list"></div>' +
      '  </aside>' +
      '  <section class="chat-panel">' +
      '    <header class="chat-head" id="chat-head"></header>' +
      '    <div class="chat-banners" id="chat-banners"></div>' +
      '    <div class="chat-scroll" id="chat-scroll"></div>' +
      '    <div class="composer-wrap">' +
      '      <form class="composer-form" id="chat-form">' +
      '        <div class="composer-box">' +
      '          <textarea id="chat-input" rows="1" autocomplete="off" placeholder="和 TA 说点什么…"></textarea>' +
      '          <button class="send-button" id="chat-send" type="submit" aria-label="发送">' +
      Echo.icon('send', 20) +
      '          </button>' +
      '        </div>' +
      '        <div class="composer-meta">' +
      '          <span class="hint" id="chat-hint">Enter 发送 · Shift + Enter 换行</span>' +
      '        </div>' +
      '      </form>' +
      '    </div>' +
      '  </section>' +
      '</div>'

    const agentList = element.querySelector('#chat-agent-list')
    const agentCount = element.querySelector('#chat-agent-count')
    const topicList = element.querySelector('#chat-topic-list')
    const topicCount = element.querySelector('#chat-topic-count')
    const newTopicButton = element.querySelector('#chat-new-topic')
    const head = element.querySelector('#chat-head')
    const banners = element.querySelector('#chat-banners')
    const scrollBox = element.querySelector('#chat-scroll')
    const form = element.querySelector('#chat-form')
    const input = element.querySelector('#chat-input')
    const sendButton = element.querySelector('#chat-send')
    const hint = element.querySelector('#chat-hint')
    const composerBox = element.querySelector('.composer-box')
    const autoResize = Echo.attachAutoResize(input)

    const rememberedAgent = readStorage(LAST_AGENT_KEY)
    selectedId = agents.some((agent) => agent.id === rememberedAgent)
      ? rememberedAgent
      : agents[0].id

    function selectedAgent() {
      return agents.find((agent) => agent.id === selectedId) || null
    }

    function selectedThread() {
      return threads.find((thread) => thread.id === selectedThreadId) || null
    }

    function isDeletedAgent() {
      const agent = selectedAgent()
      return !agent || Boolean(agent.deleted)
    }

    function topicsFor(agentId) {
      return threads
        .filter((thread) => thread.agentId === agentId)
        .slice()
        .sort((left, right) => {
          const leftTime = Date.parse(left.updatedAt) || 0
          const rightTime = Date.parse(right.updatedAt) || 0
          return rightTime - leftTime
        })
    }

    function rememberAgent(id) {
      writeStorage(LAST_AGENT_KEY, id)
    }

    function rememberThread(agentId, threadId) {
      writeStorage(LAST_THREAD_PREFIX + agentId, threadId)
    }

    function markNewTopic(agentId) {
      writeStorage(LAST_THREAD_PREFIX + agentId, NEW_TOPIC_MARKER)
    }

    function pickThreadForAgent(agentId) {
      const list = topicsFor(agentId)
      const remembered = readStorage(LAST_THREAD_PREFIX + agentId)
      if (remembered === NEW_TOPIC_MARKER) return null
      if (remembered && list.some((thread) => thread.id === remembered)) {
        return remembered
      }
      return list[0] ? list[0].id : null
    }

    function focusInputSoon() {
      const focus = () => {
        if (
          destroyed ||
          !input.isConnected ||
          input.disabled ||
          loadingThreadId ||
          renamingThreadId
        ) {
          return
        }
        input.focus()
      }
      focus()
      window.setTimeout(focus, 0)
      window.requestAnimationFrame(focus)
    }

    function scrollToBottom() {
      scrollBox.scrollTop = scrollBox.scrollHeight
    }

    /* --------------------------- 左侧栏 --------------------------- */

    function isDeletedAgentId(agentId) {
      const agent = agents.find((item) => item.id === agentId)
      return !agent || Boolean(agent.deleted)
    }

    function topicListMarkup(agentId) {
      const list = topicsFor(agentId)
      const actionsDisabled = Boolean(streaming || loadingThreadId)
      const isDraft = agentId === selectedId && selectedThreadId === null
      const rows = []

      if (isDraft) {
        rows.push(
          '<div class="topic-pick is-active topic-pick--draft" aria-current="true">' +
            '<div class="topic-pick__draft">' +
            '<strong class="topic-pick__title">新话题</strong>' +
            '<span class="topic-pick__meta"><span class="topic-pick__preview">发送第一条消息后自动保存</span></span>' +
            '</div>' +
            '</div>'
        )
      }

      for (const thread of list) {
        const active = thread.id === selectedThreadId
        if (thread.id === renamingThreadId) {
          rows.push(
            '<div class="topic-pick is-renaming' +
              (active ? ' is-active' : '') +
              '">' +
              '<input class="topic-rename" type="text" maxlength="60" data-topic-rename="' +
              Echo.escapeHtml(thread.id) +
              '" value="' +
              Echo.escapeHtml(thread.title) +
              '" aria-label="话题标题">' +
              '</div>'
          )
          continue
        }

        const preview = thread.preview || '暂无消息'
        rows.push(
          '<div class="topic-pick' +
            (active ? ' is-active' : '') +
            '" data-topic-id="' +
            Echo.escapeHtml(thread.id) +
            '">' +
            '<button class="topic-pick__main" type="button" data-topic-open="' +
            Echo.escapeHtml(thread.id) +
            '">' +
            '<strong class="topic-pick__title">' +
            Echo.escapeHtml(thread.title) +
            '</strong>' +
            '<span class="topic-pick__meta"><span class="topic-pick__preview">' +
            Echo.escapeHtml(preview) +
            '</span><time>' +
            Echo.escapeHtml(formatTopicTime(thread.updatedAt)) +
            '</time></span>' +
            '</button>' +
            '<span class="topic-pick__actions">' +
            '<button class="icon-btn topic-action" type="button" data-topic-action="rename" data-topic-id="' +
            Echo.escapeHtml(thread.id) +
            '" aria-label="重命名话题"' +
            (actionsDisabled ? ' disabled' : '') +
            '>' +
            Echo.icon('edit', 14) +
            '</button>' +
            '<button class="icon-btn topic-action" type="button" data-topic-action="delete" data-topic-id="' +
            Echo.escapeHtml(thread.id) +
            '" aria-label="删除话题"' +
            (actionsDisabled ? ' disabled' : '') +
            '>' +
            Echo.icon('trash', 14) +
            '</button>' +
            '</span>' +
            '</div>'
        )
      }

      if (!rows.length) {
        rows.push(
          '<p class="topic-empty">' +
            (isDeletedAgentId(agentId)
              ? '这个智能体已删除，暂无历史话题。'
              : '还没有保存的话题。发送第一条消息后会自动保存在这里。') +
            '</p>'
        )
      }

      return rows.join('')
    }

    function renderAgentList() {
      agentCount.textContent = String(agents.length)
      const locked = Boolean(streaming || loadingThreadId)
      agentList.innerHTML = agents
        .map((agent) => {
          const active = agent.id === selectedId
          const count = topicsFor(agent.id).length
          return (
            '<button class="agent-pick' +
            (active ? ' is-active' : '') +
            '" type="button" data-agent-id="' +
            Echo.escapeHtml(agent.id) +
            '" aria-pressed="' +
            (active ? 'true' : 'false') +
            '"' +
            (locked ? ' disabled' : '') +
            '>' +
            Echo.avatarMarkup(agent, 'xs') +
            '<span class="agent-pick__body"><strong>' +
            Echo.escapeHtml(agent.name) +
            '</strong><span class="agent-pick__meta">' +
            count +
            ' 个话题' +
            (agent.deleted ? ' · 已删除' : '') +
            '</span></span>' +
            '</button>'
          )
        })
        .join('')
    }

    function renderTopicList() {
      if (!selectedId) {
        topicCount.textContent = '0'
        topicList.innerHTML = ''
        return
      }
      if (
        renamingThreadId &&
        !threads.some(
          (thread) =>
            thread.id === renamingThreadId && thread.agentId === selectedId
        )
      ) {
        renamingThreadId = ''
      }
      topicCount.textContent = String(topicsFor(selectedId).length)
      topicList.innerHTML = topicListMarkup(selectedId)
      if (renamingThreadId) {
        const renameInput = topicList.querySelector(
          'input[data-topic-rename="' + renamingThreadId + '"]'
        )
        if (renameInput) attachRenameEvents(renameInput, renamingThreadId)
      }
    }

    function attachRenameEvents(renameInput, threadId) {
      let finished = false
      const finish = (commit) => {
        if (finished) return
        finished = true
        const nextTitle = renameInput.value.trim()
        const thread = threads.find((item) => item.id === threadId)
        if (!commit || !nextTitle || !thread || nextTitle === thread.title) {
          renamingThreadId = ''
          renderTopicList()
          focusInputSoon()
          return
        }
        renamingThreadId = ''
        renderTopicList()
        Echo.historyStore
          .renameThread(threadId, nextTitle)
          .then(() => {
            if (destroyed) return
            refreshThreads()
            renderAll()
            focusInputSoon()
          })
          .catch((error) => {
            if (destroyed) return
            showChatError('重命名话题失败：' + Echo.errorMessage(error))
          })
      }
      renameInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          finish(true)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          finish(false)
        }
      })
      renameInput.addEventListener('blur', () => finish(true))
      renameInput.focus()
      renameInput.select()
    }

    function startRename(threadId) {
      if (streaming || loadingThreadId) return
      renamingThreadId = threadId
      renderTopicList()
    }

    /* --------------------------- 对话区 --------------------------- */

    function renderHead() {
      const agent = selectedAgent()
      if (!agent) {
        head.innerHTML = ''
        return
      }
      const thread = selectedThread()
      head.innerHTML =
        '<div class="chat-head__person">' +
        Echo.avatarMarkup(agent, 'md') +
        '<div class="chat-head__text">' +
        '<h2>' +
        Echo.escapeHtml(agent.name) +
        '</h2>' +
        '<div class="chat-head__meta">' +
        '<span class="chat-head__topic">' +
        Echo.escapeHtml(thread ? thread.title : '新话题') +
        '</span>' +
        (agent.ownerAlias
          ? '<span>语料身份：' +
            Echo.escapeHtml(agent.ownerAlias) +
            '</span>'
          : '') +
        (agent.deleted ? '<span>已删除 · 只读</span>' : '') +
        '</div>' +
        '</div>' +
        '</div>'
    }

    function renderBanners() {
      const agent = selectedAgent()
      if (agent && agent.deleted) {
        banners.hidden = false
        banners.innerHTML =
          '<div class="inline-banner inline-banner--info">' +
          Echo.icon('info', 17) +
          '<span>这个智能体已被删除，历史话题只能查看，不能继续发送消息或新建话题。</span>' +
          '</div>'
        return
      }
      if (ctx.settings.hasApiKey) {
        banners.innerHTML = ''
        banners.hidden = true
        return
      }
      banners.hidden = false
      banners.innerHTML =
        '<div class="inline-banner inline-banner--warn">' +
        Echo.icon('key', 17) +
        '<span>还没有配置 DeepSeek API Key，配置后才能和 TA 对话。</span>' +
        '<button class="text-btn" type="button" data-action="go-settings">去设置</button>' +
        '</div>'
    }

    function showChatError(message) {
      if (destroyed) return
      void Echo.notice(message, 'error')
    }

    function updateSendButton() {
      const isStreaming = Boolean(streaming)
      const stopping = Boolean(streaming && streaming.stopping)
      const canSend =
        Boolean(ctx.settings.hasApiKey) &&
        Boolean(selectedAgent()) &&
        !isDeletedAgent() &&
        !loadingThreadId &&
        Boolean(input.value.trim())
      sendButton.type = isStreaming ? 'button' : 'submit'
      sendButton.disabled = isStreaming ? stopping : !canSend
      sendButton.classList.toggle('is-stop', isStreaming)
      sendButton.setAttribute('aria-label', isStreaming ? '停止生成' : '发送')
      sendButton.innerHTML = Echo.icon(isStreaming ? 'stopSolid' : 'send', 20)
    }

    function syncControls() {
      const agent = selectedAgent()
      const deleted = isDeletedAgent()
      const hasKey = Boolean(ctx.settings.hasApiKey)
      const loading = Boolean(loadingThreadId)

      input.disabled = !agent || deleted || !hasKey || loading
      if (!agent) input.placeholder = '请先选择对话对象'
      else if (deleted) input.placeholder = '该智能体已删除，只能查看历史话题'
      else if (!hasKey) input.placeholder = '请先在设置中配置 API Key'
      else if (loading) input.placeholder = '正在打开话题…'
      else input.placeholder = '和「' + agent.name + '」说点什么…'

      updateSendButton()
      hint.textContent = streaming
        ? streaming.stopping
          ? '正在停止…'
          : '正在生成… 点击右侧按钮停止'
        : 'Enter 发送 · Shift + Enter 换行'

      const locked = Boolean(streaming) || loading
      agentList.querySelectorAll('.agent-pick').forEach((button) => {
        button.disabled = locked
      })
      newTopicButton.disabled = locked || deleted
      const topicTarget = deleted
        ? '当前智能体已删除，不能新建话题'
        : '为当前智能体新建话题'
      newTopicButton.setAttribute('aria-label', topicTarget)
      topicList.querySelectorAll('[data-topic-action]').forEach((button) => {
        button.disabled = locked
      })
    }

    function renderMessages() {
      const agent = selectedAgent()
      if (!agent) {
        scrollBox.innerHTML = ''
        return
      }
      if (loadingThreadId && loadingThreadId === selectedThreadId) {
        scrollBox.innerHTML =
          '<div class="chat-loading">' +
          '<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
          '<p>正在打开话题…</p>' +
          '</div>'
        return
      }

      const showStreaming = Boolean(
        streaming && streaming.threadId === selectedThreadId
      )

      if (!selectedMessages.length && !showStreaming) {
        scrollBox.innerHTML =
          '<div class="chat-empty">' +
          '<div class="chat-empty__avatar">' +
          Echo.avatarMarkup(agent, 'xl') +
          '</div>' +
          '<p class="eyebrow">SAY HELLO</p>' +
          '<h2>和「' +
          Echo.escapeHtml(agent.name) +
          '」说点什么</h2>' +
          '<div class="suggestions">' +
          SUGGESTIONS.map(
            (suggestion) =>
              '<button class="suggestion" type="button" data-suggestion="' +
              Echo.escapeHtml(suggestion) +
              '"' +
              (ctx.settings.hasApiKey && !agent.deleted ? '' : ' disabled') +
              '>' +
              Echo.escapeHtml(suggestion) +
              '</button>'
          ).join('') +
          '</div>' +
          '</div>'
        return
      }

      const messagesHtml = selectedMessages
        .map((message) => {
          if (message.role === 'user') {
            return (
              '<div class="msg msg--user">' +
              '<div class="msg__body">' +
              '<div class="msg__meta"><time>' +
              Echo.formatTime(message.createdAt) +
              '</time><span>你</span></div>' +
              '<div class="bubble">' +
              Echo.escapeHtml(message.content) +
              '</div>' +
              '</div>' +
              '<span class="avatar avatar--sm avatar--me" aria-hidden="true">你</span>' +
              '</div>'
            )
          }
          return (
            '<div class="msg msg--assistant">' +
            Echo.avatarMarkup(agent, 'sm') +
            '<div class="msg__body">' +
            '<div class="msg__meta"><span>' +
            Echo.escapeHtml(agent.name) +
            '</span><time>' +
            Echo.formatTime(message.createdAt) +
            '</time></div>' +
            '<div class="bubble">' +
            Echo.escapeHtml(Echo.normalizeAssistantText(message.content)) +
            '</div>' +
            '</div>' +
            '</div>'
          )
        })
        .join('')

      const streamingText = showStreaming && streaming.reveal
        ? streaming.reveal.getText()
        : ''
      const streamingHtml = showStreaming
        ? '<div class="msg msg--assistant msg--streaming">' +
          Echo.avatarMarkup(agent, 'sm') +
          '<div class="msg__body">' +
          '<div class="msg__meta"><span>' +
          Echo.escapeHtml(agent.name) +
          '</span><em class="typing-label">正在输入…</em></div>' +
          '<div class="bubble bubble--stream" data-streaming-bubble>' +
          (streamingText
            ? Echo.escapeHtml(streamingText)
            : typingDots()) +
          '</div>' +
          '</div>' +
          '</div>'
        : ''

      scrollBox.innerHTML = messagesHtml + streamingHtml
      scrollToBottom()
    }

    function renderAll() {
      renderAgentList()
      renderTopicList()
      renderHead()
      renderBanners()
      renderMessages()
      syncControls()
    }

    function updateStreamingBubble() {
      if (!streaming) return
      const bubble = scrollBox.querySelector('[data-streaming-bubble]')
      if (!bubble) {
        renderMessages()
        return
      }
      const text = streaming.reveal ? streaming.reveal.getText() : ''
      if (text) {
        bubble.textContent = text
      } else {
        bubble.innerHTML = typingDots()
      }
      scrollToBottom()
    }

    function afterStreamEnds() {
      renderMessages()
      syncControls()
    }

    /* --------------------------- 历史与发送 --------------------------- */

    function appendMessage(message) {
      selectedMessages = selectedMessages.concat([message])
    }

    function persistCurrentThread(agentId, threadId, snapshot) {
      const promise = Echo.historyStore.saveThread(threadId, {
        kind: 'single',
        agentId,
        messages: snapshot
      })
      promise
        .then(() => {
          if (destroyed) return
          refreshThreads()
          if (selectedId === agentId && selectedThreadId === threadId) {
            rememberThread(agentId, threadId)
          }
          renderAll()
        })
        .catch((error) => {
          if (destroyed) return
          showChatError('话题保存失败：' + Echo.errorMessage(error))
        })
      return promise
    }

    function requestAutoTitle(threadId, savePromise) {
      Promise.resolve(savePromise)
        .then(() => Echo.historyStore.autoTitleThread(threadId))
        .then((thread) => {
          if (destroyed || !thread) return
          refreshThreads()
          // 只刷新会显示标题的区域，避免标题到达时把聊天区强行滚到底部。
          renderTopicList()
          renderHead()
          syncControls()
        })
        .catch(() => undefined)
    }

    function loadThread(threadId) {
      const cached = Echo.historyStore.peekThread(threadId)
      selectedThreadId = threadId
      const token = ++loadToken
      if (cached) {
        selectedMessages = cached
        loadingThreadId = ''
        renderAll()
        scrollToBottom()
        if (!isDeletedAgent() && ctx.settings.hasApiKey) focusInputSoon()
        return
      }

      selectedMessages = []
      loadingThreadId = threadId
      renderAll()

      Echo.historyStore
        .getThread(threadId)
        .then((loaded) => {
          if (destroyed || token !== loadToken || selectedThreadId !== threadId) {
            return
          }
          selectedMessages = loaded
          loadingThreadId = ''
          refreshThreads()
          renderAll()
          scrollToBottom()
          if (!isDeletedAgent() && ctx.settings.hasApiKey) focusInputSoon()
        })
        .catch((error) => {
          if (destroyed || token !== loadToken || selectedThreadId !== threadId) {
            return
          }
          loadingThreadId = ''
          renderAll()
          showChatError('打开话题失败：' + Echo.errorMessage(error))
        })
    }

    function activateConversation(agentId, preferredThreadId) {
      selectedId = agentId
      const threadId =
        preferredThreadId !== undefined
          ? preferredThreadId
          : pickThreadForAgent(agentId)
      if (threadId) {
        rememberThread(agentId, threadId)
        loadThread(threadId)
        return
      }
      loadToken += 1
      selectedThreadId = null
      selectedMessages = []
      loadingThreadId = ''
      renderAll()
      if (!isDeletedAgent() && ctx.settings.hasApiKey) focusInputSoon()
    }

    function startNewTopic() {
      if (streaming || loadingThreadId || isDeletedAgent() || !selectedId) return
      loadToken += 1
      selectedThreadId = null
      selectedMessages = []
      loadingThreadId = ''
      input.value = ''
      autoResize()
      markNewTopic(selectedId)
      renderAll()
      focusInputSoon()
    }

    function prefetchAgentThread(agentId) {
      if (destroyed || streaming || loadingThreadId || agentId === selectedId) {
        return
      }
      const threadId = pickThreadForAgent(agentId)
      if (!threadId || Echo.historyStore.peekThread(threadId)) return
      Echo.historyStore.getThread(threadId).catch(() => undefined)
    }

    function prefetchTopicThread(threadId) {
      if (destroyed || streaming || loadingThreadId || threadId === selectedThreadId) {
        return
      }
      if (Echo.historyStore.peekThread(threadId)) return
      Echo.historyStore.getThread(threadId).catch(() => undefined)
    }

    function switchAgent(agentId) {
      if (streaming || loadingThreadId || agentId === selectedId) return
      if (!agents.some((agent) => agent.id === agentId)) return
      selectedId = agentId
      rememberAgent(agentId)
      input.value = ''
      autoResize()
      activateConversation(agentId)
    }

    function openTopic(threadId) {
      if (streaming || loadingThreadId) return
      const thread = threads.find((item) => item.id === threadId)
      if (!thread) return

      if (thread.agentId !== selectedId) {
        selectedId = thread.agentId
        rememberAgent(selectedId)
      }
      if (threadId === selectedThreadId && !loadingThreadId) {
        focusInputSoon()
        return
      }
      input.value = ''
      autoResize()
      rememberThread(selectedId, threadId)
      loadThread(threadId)
    }

    async function deleteTopic(threadId) {
      if (streaming || loadingThreadId) return
      const thread = threads.find((item) => item.id === threadId)
      if (!thread) return
      const confirmed = await Echo.confirm(
        '删除话题「' + thread.title + '」？\n\n这会删除本机保存的这段聊天记录，无法恢复。'
      )
      if (!confirmed) return

      try {
        const removed = await Echo.historyStore.removeThread(threadId)
        if (!removed) {
          showChatError('这个话题已经不存在了。')
          return
        }
        const wasSelected = selectedThreadId === threadId
        const previousAgentId = selectedId
        refreshThreads()
        if (!agents.length) {
          renderNoAgents()
          return
        }
        if (!agents.some((agent) => agent.id === selectedId)) {
          selectedId = agents[0].id
        }
        if (
          wasSelected ||
          previousAgentId !== selectedId ||
          loadingThreadId
        ) {
          activateConversation(selectedId)
          return
        }
        renderAll()
      } catch (error) {
        showChatError('删除话题失败：' + Echo.errorMessage(error))
      }
    }

    function renderNoAgents() {
      element.classList.add('page--empty')
      element.innerHTML = pageHead() + emptyAgentsPage()
      bindEmptyCreate(element.querySelector('#chat-empty-create'))
    }

    function sendMessage() {
      if (streaming || loadingThreadId) return
      if (!ctx.settings.hasApiKey) {
        showChatError('还没有配置 DeepSeek API Key，请先到设置中填写。')
        return
      }
      if (isDeletedAgent()) return

      const content = input.value.trim()
      if (!content) return
      const agent = selectedAgent()
      if (!agent) return

      const isNewTopic = !selectedThreadId
      if (!selectedThreadId) {
        selectedThreadId = Echo.createId('thr')
        rememberThread(selectedId, selectedThreadId)
      }
      const threadId = selectedThreadId
      const userMessage = {
        id: Echo.createId('msg'),
        role: 'user',
        content,
        createdAt: new Date().toISOString()
      }
      appendMessage(userMessage)
      persistCurrentThread(agent.id, threadId, selectedMessages.slice())
      const history = selectedMessages.slice()
      input.value = ''
      autoResize()

      const local = {
        requestId: '',
        agentId: agent.id,
        threadId,
        text: '',
        stopping: false,
        networkDone: false,
        autoTitle: isNewTopic,
        autoTitleScheduled: false,
        reveal: null
      }
      local.reveal = Echo.createTextReveal({
        onUpdate() {
          if (streaming === local) updateStreamingBubble()
        }
      })
      streaming = local
      renderAll()
      focusInputSoon()

      try {
        const messages = Echo.prompts.buildHumanMessages(agent, history)
        local.requestId = window.echo.ai.start(
          {
            messages,
            maxTokens: 700,
            temperature: 1.0,
            timeoutMs: 120000
          },
          {
            onDelta(delta) {
              if (streaming !== local) return
              local.text += delta
              local.reveal.setTarget(Echo.normalizeAssistantReply(local.text))
            },
            onDone() {
              if (streaming !== local) return
              local.networkDone = true
              local.reveal.setTarget(Echo.normalizeAssistantReply(local.text))
              void local.reveal.wait().then(() => {
                if (streaming !== local) return
                const reply = Echo.normalizeAssistantReply(local.text)
                streaming = null
                if (reply) {
                  appendMessage({
                    id: Echo.createId('msg'),
                    role: 'assistant',
                    content: reply,
                    createdAt: new Date().toISOString()
                  })
                  const saved = persistCurrentThread(
                    agent.id,
                    threadId,
                    selectedMessages.slice()
                  )
                  if (local.autoTitle && !local.autoTitleScheduled) {
                    local.autoTitleScheduled = true
                    requestAutoTitle(threadId, saved)
                  }
                } else {
                  showChatError('TA 这次没有说出话来，再试一次？')
                }
                afterStreamEnds()
              })
            },
            onError(error) {
              if (streaming !== local) return
              if (local.reveal) local.reveal.cancel()
              const partial = Echo.normalizeAssistantReply(local.text)
              streaming = null
              if (partial) {
                appendMessage({
                  id: Echo.createId('msg'),
                  role: 'assistant',
                  content: partial,
                  createdAt: new Date().toISOString()
                })
                const saved = persistCurrentThread(
                  agent.id,
                  threadId,
                  selectedMessages.slice()
                )
                if (local.autoTitle && !local.autoTitleScheduled) {
                  local.autoTitleScheduled = true
                  requestAutoTitle(threadId, saved)
                }
              }
              if (error.code === 'ABORTED') {
                // 用户主动停止：保留已经生成的部分，不报错。
              } else if (error.code === 'TIMEOUT') {
                showChatError('这次回复超时了，可以再试一次。')
              } else {
                showChatError(error.message || '生成失败，请稍后重试。')
              }
              afterStreamEnds()
            }
          }
        )
        if (local.requestId && (local.stopping || streaming !== local)) {
          window.echo.ai.abort(local.requestId)
        }
      } catch (error) {
        streaming = null
        showChatError(Echo.errorMessage(error))
        afterStreamEnds()
      }
    }

    function stopGeneration() {
      if (!streaming) return
      streaming.stopping = true
      syncControls()
      if (streaming.networkDone) {
        if (streaming.reveal) streaming.reveal.finish()
      } else if (streaming.requestId) {
        window.echo.ai.abort(streaming.requestId)
      }
      focusInputSoon()
    }

    /* --------------------------- 事件 --------------------------- */

    agentList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-agent-id]')
      if (!button) return
      switchAgent(button.getAttribute('data-agent-id'))
    })

    let hoveredAgentId = ''
    agentList.addEventListener('pointerover', (event) => {
      const button = event.target.closest('[data-agent-id]')
      if (!button) return
      const agentId = button.getAttribute('data-agent-id')
      if (agentId === hoveredAgentId) return
      hoveredAgentId = agentId
      prefetchAgentThread(agentId)
    })
    agentList.addEventListener('pointerleave', () => {
      hoveredAgentId = ''
    })
    agentList.addEventListener('focusin', (event) => {
      const button = event.target.closest('[data-agent-id]')
      if (button) prefetchAgentThread(button.getAttribute('data-agent-id'))
    })

    let hoveredTopicId = ''
    topicList.addEventListener('pointerover', (event) => {
      const button = event.target.closest('[data-topic-open]')
      if (!button) return
      const threadId = button.getAttribute('data-topic-open')
      if (threadId === hoveredTopicId) return
      hoveredTopicId = threadId
      prefetchTopicThread(threadId)
    })
    topicList.addEventListener('pointerleave', () => {
      hoveredTopicId = ''
    })
    topicList.addEventListener('focusin', (event) => {
      const button = event.target.closest('[data-topic-open]')
      if (button) prefetchTopicThread(button.getAttribute('data-topic-open'))
    })

    topicList.addEventListener('click', (event) => {
      const actionButton = event.target.closest('[data-topic-action]')
      if (actionButton) {
        const action = actionButton.getAttribute('data-topic-action')
        const threadId = actionButton.getAttribute('data-topic-id')
        if (action === 'rename') startRename(threadId)
        if (action === 'delete') void deleteTopic(threadId)
        return
      }
      const openButton = event.target.closest('[data-topic-open]')
      if (openButton) openTopic(openButton.getAttribute('data-topic-open'))
    })

    newTopicButton.addEventListener('click', startNewTopic)

    banners.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="go-settings"]')) {
        ctx.navigate('settings')
      }
    })

    scrollBox.addEventListener('click', (event) => {
      const suggestion = event.target.closest('[data-suggestion]')
      if (!suggestion) return
      input.value = suggestion.getAttribute('data-suggestion') || ''
      autoResize()
      updateSendButton()
      focusInputSoon()
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      if (!streaming) sendMessage()
    })

    sendButton.addEventListener('click', (event) => {
      if (!streaming) return
      event.preventDefault()
      stopGeneration()
    })

    input.addEventListener('input', updateSendButton)
    input.addEventListener('keydown', (event) => {
      if (
        event.key === 'Enter' &&
        !event.shiftKey &&
        !event.isComposing &&
        event.keyCode !== 229
      ) {
        event.preventDefault()
        if (!sendButton.disabled && !streaming) sendMessage()
      }
    })

    composerBox.addEventListener('mousedown', (event) => {
      if (event.target === composerBox) {
        event.preventDefault()
        input.focus()
      }
    })

    rememberAgent(selectedId)
    renderAll()

    const initialThreadId = pickThreadForAgent(selectedId)
    if (initialThreadId) {
      rememberThread(selectedId, initialThreadId)
      loadThread(initialThreadId)
    } else {
      if (!isDeletedAgent() && ctx.settings.hasApiKey) focusInputSoon()
    }

    return {
      element,
      mounted() {
        // 页面工厂执行时聊天区还没插入文档，提前 scrollTop 无效；挂载后再定位到最新一条。
        scrollToBottom()
        window.requestAnimationFrame(scrollToBottom)
      },
      async beforeLeave() {
        if (!streaming) return true
        return Echo.confirm(
          'TA 还在回复中。离开会停止这次生成，确定离开吗？'
        )
      },
      destroy() {
        destroyed = true
        loadToken += 1
        const active = streaming
        streaming = null
        if (active && active.reveal) active.reveal.cancel()
        if (active && active.requestId) {
          window.echo.ai.abort(active.requestId)
        }
      }
    }
  }
})()
