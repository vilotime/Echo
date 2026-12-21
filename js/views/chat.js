(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})
  Echo.views = Echo.views || {}

  const LAST_AGENT_KEY = 'echo.lastAgentId'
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
      '    <p class="page-desc">选一个智能体，像平时聊天一样开口。TA 会用你教给它的语气回应。</p>' +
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

  Echo.views.chat = function (ctx) {
    const element = document.createElement('div')
    element.className = 'page page--chat'

    const agents = ctx.agents.slice()
    if (!agents.length) {
      element.innerHTML = pageHead() + emptyAgentsPage()
      const createButton = element.querySelector('#chat-empty-create')
      createButton.addEventListener('click', () => {
        if (typeof ctx.openAgentCreator === 'function') {
          ctx.openAgentCreator()
        } else {
          ctx.navigate('agents')
        }
      })
      return { element }
    }

    element.classList.add('page--stage')
    element.innerHTML =
      pageHead() +
      '<div class="chat-layout">' +
      '  <aside class="agent-rail panel">' +
      '    <div class="panel-head">' +
      '      <div>' +
      '        <p class="eyebrow">CHOOSE</p>' +
      '        <h2>对话对象</h2>' +
      '      </div>' +
      '      <span class="count-pill" id="chat-agent-count"></span>' +
      '    </div>' +
      '    <div class="agent-list" id="chat-agent-list"></div>' +
      '  </aside>' +
      '  <section class="chat-panel panel">' +
      '    <header class="chat-head" id="chat-head"></header>' +
      '    <div class="chat-banners" id="chat-banners"></div>' +
      '    <div class="chat-scroll" id="chat-scroll"></div>' +
      '    <div class="composer-wrap">' +
      '      <div class="inline-error composer-error" id="chat-error" hidden></div>' +
      '      <form class="composer-form" id="chat-form">' +
      '        <div class="composer-box">' +
      '          <textarea id="chat-input" rows="1" autocomplete="off" placeholder="和 TA 说点什么…"></textarea>' +
      '          <button class="send-button" id="chat-send" type="submit" aria-label="发送" title="发送">' +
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
    const head = element.querySelector('#chat-head')
    const banners = element.querySelector('#chat-banners')
    const scrollBox = element.querySelector('#chat-scroll')
    const errorBox = element.querySelector('#chat-error')
    const form = element.querySelector('#chat-form')
    const input = element.querySelector('#chat-input')
    const sendButton = element.querySelector('#chat-send')
    const hint = element.querySelector('#chat-hint')
    const composerBox = element.querySelector('.composer-box')
    const autoResize = Echo.attachAutoResize(input)

    function focusInputSoon() {
      const focus = () => {
        if (!input.isConnected || input.disabled) return
        input.focus()
      }
      focus()
      window.setTimeout(focus, 0)
      window.requestAnimationFrame(focus)
    }

    let chats = Echo.chatStore.load()
    let selectedId = agents[0].id
    try {
      const remembered = window.localStorage.getItem(LAST_AGENT_KEY)
      if (remembered && agents.some((agent) => agent.id === remembered)) {
        selectedId = remembered
      }
    } catch {
      // localStorage 被禁用时忽略，退回第一个智能体。
    }

    let streaming = null
    let chatError = ''

    function rememberAgent(id) {
      try {
        window.localStorage.setItem(LAST_AGENT_KEY, id)
      } catch {
        // 忽略存储失败。
      }
    }

    function selectedAgent() {
      return agents.find((agent) => agent.id === selectedId) || agents[0]
    }

    function messagesOf(agentId) {
      return chats[agentId] || []
    }

    function persistAgent(agentId) {
      Echo.chatStore.saveAgent(agentId, messagesOf(agentId)).catch((error) => {
        chatError = '对话记录保存到本机失败：' + Echo.errorMessage(error)
        renderError()
      })
    }

    function appendMessage(agentId, message) {
      const next = messagesOf(agentId).concat([message])
      chats[agentId] = next
      persistAgent(agentId)
    }

    function scrollToBottom() {
      scrollBox.scrollTop = scrollBox.scrollHeight
    }

    function renderAgentList() {
      agentCount.textContent = String(agents.length)
      agentList.innerHTML = agents
        .map((agent) => {
          const active = agent.id === selectedId
          return (
            '<button class="agent-pick' +
            (active ? ' is-active' : '') +
            '" type="button" data-agent-id="' +
            Echo.escapeHtml(agent.id) +
            '" aria-pressed="' +
            (active ? 'true' : 'false') +
            '">' +
            Echo.avatarMarkup(agent, 'sm') +
            '<span class="agent-pick__body"><strong>' +
            Echo.escapeHtml(agent.name) +
            '</strong></span>' +
            '<span class="agent-pick__mark" aria-hidden="true">' +
            (active ? Echo.icon('chat', 15) : '') +
            '</span>' +
            '</button>'
          )
        })
        .join('')
    }

    function renderHead() {
      const agent = selectedAgent()
      const currentMessages = messagesOf(selectedId)
      head.innerHTML =
        '<div class="chat-head__person">' +
        Echo.avatarMarkup(agent, 'md') +
        '<div class="chat-head__text">' +
        '<h2>' +
        Echo.escapeHtml(agent.name) +
        '</h2>' +
        (agent.ownerAlias
          ? '<div class="chat-head__meta"><span>语料身份：' +
            Echo.escapeHtml(agent.ownerAlias) +
            '</span></div>'
          : '') +
        '</div>' +
        '</div>' +
        '<button class="btn btn-ghost btn-small" type="button" data-action="clear-chat">' +
        Echo.icon('refresh', 15) +
        '新对话</button>'
      if (!currentMessages.length && !streaming) {
        const button = head.querySelector('[data-action="clear-chat"]')
        if (button) button.disabled = true
      }
    }

    function renderBanners() {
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

    function renderError() {
      if (!chatError) {
        errorBox.hidden = true
        errorBox.innerHTML = ''
        return
      }
      errorBox.hidden = false
      errorBox.innerHTML =
        '<span>' +
        Echo.escapeHtml(chatError) +
        '</span>' +
        '<button class="text-btn" type="button" data-clear-error>知道了</button>'
    }

    function updateSendButton() {
      const isStreaming = Boolean(streaming)
      const stopping = Boolean(streaming && streaming.stopping)
      const canSend = Boolean(ctx.settings.hasApiKey) && Boolean(input.value.trim())
      sendButton.type = isStreaming ? 'button' : 'submit'
      sendButton.disabled = isStreaming ? stopping : !canSend
      sendButton.classList.toggle('is-stop', isStreaming)
      sendButton.setAttribute('aria-label', isStreaming ? '停止生成' : '发送')
      sendButton.title = isStreaming ? '停止生成' : '发送'
      sendButton.innerHTML = Echo.icon(isStreaming ? 'stopSolid' : 'send', 20)
    }

    function syncControls() {
      const agent = selectedAgent()
      const hasKey = Boolean(ctx.settings.hasApiKey)
      input.disabled = !hasKey
      input.placeholder = hasKey
        ? '和「' + agent.name + '」说点什么…'
        : '请先在设置中配置 API Key'
      updateSendButton()
      hint.textContent = streaming
        ? streaming.stopping
          ? '正在停止…'
          : '正在生成… 点击右侧按钮停止'
        : 'Enter 发送 · Shift + Enter 换行'
      agentList.querySelectorAll('.agent-pick').forEach((button) => {
        button.disabled = Boolean(streaming)
      })
      const clearButton = head.querySelector('[data-action="clear-chat"]')
      if (clearButton) {
        clearButton.disabled =
          Boolean(streaming) || messagesOf(selectedId).length === 0
      }
      renderError()
    }

    function renderMessages() {
      const agent = selectedAgent()
      const currentMessages = messagesOf(selectedId)
      const showStreaming = Boolean(
        streaming && streaming.agentId === selectedId
      )

      if (!currentMessages.length && !showStreaming) {
        scrollBox.innerHTML =
          '<div class="chat-empty">' +
          '<div class="chat-empty__avatar">' +
          Echo.avatarMarkup(agent, 'xl') +
          '</div>' +
          '<p class="eyebrow">SAY HELLO</p>' +
          '<h2>和「' +
          Echo.escapeHtml(agent.name) +
          '」说点什么</h2>' +
          '<p>TA 会用你教给它的语气回应。对话只保存在本机。</p>' +
          '<div class="suggestions">' +
          SUGGESTIONS.map(
            (suggestion) =>
              '<button class="suggestion" type="button" data-suggestion="' +
              Echo.escapeHtml(suggestion) +
              '"' +
              (ctx.settings.hasApiKey ? '' : ' disabled') +
              '>' +
              Echo.escapeHtml(suggestion) +
              '</button>'
          ).join('') +
          '</div>' +
          '</div>'
        return
      }

      const messagesHtml = currentMessages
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
            Echo.escapeHtml(message.content) +
            '</div>' +
            '</div>' +
            '</div>'
          )
        })
        .join('')

      const streamingHtml = showStreaming
        ? '<div class="msg msg--assistant msg--streaming">' +
          Echo.avatarMarkup(agent, 'sm') +
          '<div class="msg__body">' +
          '<div class="msg__meta"><span>' +
          Echo.escapeHtml(agent.name) +
          '</span><em class="typing-label">正在输入…</em></div>' +
          '<div class="bubble bubble--stream" data-streaming-bubble>' +
          (streaming.text
            ? Echo.escapeHtml(streaming.text)
            : typingDots()) +
          '</div>' +
          '</div>' +
          '</div>'
        : ''

      scrollBox.innerHTML = messagesHtml + streamingHtml
      scrollToBottom()
    }

    function updateStreamingBubble() {
      if (!streaming) return
      const bubble = scrollBox.querySelector('[data-streaming-bubble]')
      if (!bubble) {
        renderMessages()
        return
      }
      if (streaming.text) {
        bubble.textContent = streaming.text
      } else {
        bubble.innerHTML = typingDots()
      }
      scrollToBottom()
    }

    function afterStreamEnds() {
      renderMessages()
      syncControls()
    }

    function sendMessage() {
      if (streaming) return
      if (!ctx.settings.hasApiKey) {
        chatError = '还没有配置 DeepSeek API Key，请先到设置中填写。'
        renderError()
        return
      }

      const content = input.value.trim()
      if (!content) return
      const agent = selectedAgent()
      if (!agent) return

      chatError = ''
      renderError()
      const userMessage = {
        id: Echo.createId('msg'),
        role: 'user',
        content,
        createdAt: new Date().toISOString()
      }
      appendMessage(agent.id, userMessage)
      const history = messagesOf(agent.id)
      input.value = ''
      autoResize()

      const local = {
        requestId: '',
        agentId: agent.id,
        text: '',
        stopping: false
      }
      streaming = local
      renderMessages()
      syncControls()
      // 点击发送按钮后焦点会留在按钮上；控制在输入框上，方便继续输入。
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
              updateStreamingBubble()
            },
            onDone() {
              if (streaming !== local) return
              const reply = local.text.trim()
              streaming = null
              if (reply) {
                appendMessage(agent.id, {
                  id: Echo.createId('msg'),
                  role: 'assistant',
                  content: reply,
                  createdAt: new Date().toISOString()
                })
              } else {
                chatError = 'TA 这次没有说出话来，再试一次？'
              }
              afterStreamEnds()
            },
            onError(error) {
              if (streaming !== local) return
              const partial = local.text.trim()
              streaming = null
              if (partial) {
                appendMessage(agent.id, {
                  id: Echo.createId('msg'),
                  role: 'assistant',
                  content: partial,
                  createdAt: new Date().toISOString()
                })
              }
              if (error.code === 'ABORTED') {
                // 用户主动停止：保留已经生成的部分，不报错。
              } else if (error.code === 'TIMEOUT') {
                chatError = '这次回复超时了，可以再试一次。'
              } else {
                chatError = error.message || '生成失败，请稍后重试。'
              }
              afterStreamEnds()
            }
          }
        )
        // 用户可能在 requestId 返回前就点了停止；此时补发 abort，避免请求继续跑。
        if (local.requestId && (local.stopping || streaming !== local)) {
          window.echo.ai.abort(local.requestId)
        }
      } catch (error) {
        streaming = null
        chatError = Echo.errorMessage(error)
        afterStreamEnds()
      }
    }

    function stopGeneration() {
      if (!streaming) return
      streaming.stopping = true
      syncControls()
      if (streaming.requestId) {
        window.echo.ai.abort(streaming.requestId)
      }
      focusInputSoon()
    }

    function clearConversation() {
      if (streaming) return
      const agent = selectedAgent()
      if (!messagesOf(selectedId).length) return
      if (
        !Echo.confirm(
          '清空和「' +
            agent.name +
            '」的当前对话？这会删除本机保存的这段聊天记录。'
        )
      ) {
        return
      }
      chats[selectedId] = []
      persistAgent(selectedId)
      chatError = ''
      renderMessages()
      syncControls()
      // 原生 confirm 关闭后 Chromium 可能把焦点还给「新对话」按钮；
      // 同步和延迟各聚焦一次，确保新对话后可以直接继续输入。
      focusInputSoon()
    }

    function switchAgent(id) {
      if (streaming || id === selectedId) return
      if (!agents.some((agent) => agent.id === id)) return
      selectedId = id
      rememberAgent(id)
      chatError = ''
      input.value = ''
      autoResize()
      renderAgentList()
      renderHead()
      renderMessages()
      syncControls()
      focusInputSoon()
    }

    agentList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-agent-id]')
      if (!button) return
      switchAgent(button.getAttribute('data-agent-id'))
    })

    head.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="clear-chat"]')) clearConversation()
    })

    banners.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="go-settings"]')) {
        ctx.navigate('settings')
      }
    })

    errorBox.addEventListener('click', (event) => {
      if (event.target.closest('[data-clear-error]')) {
        chatError = ''
        renderError()
        focusInputSoon()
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

    // 点击输入框外围的留白也把焦点交给 textarea。
    composerBox.addEventListener('mousedown', (event) => {
      if (event.target === composerBox) {
        event.preventDefault()
        input.focus()
      }
    })

    renderAgentList()
    renderHead()
    renderBanners()
    renderMessages()
    syncControls()

    if (ctx.settings.hasApiKey) {
      // 此时视图可能还没被 app.js 插入文档；延迟聚焦，挂载后再真正获得焦点。
      focusInputSoon()
    }

    return {
      element,
      mounted() {
        // 页面工厂执行时聊天区还没插入文档，提前 scrollTop 无效；挂载后再定位到最新一条。
        scrollToBottom()
        window.requestAnimationFrame(scrollToBottom)
      },
      beforeLeave() {
        if (!streaming) return true
        return Echo.confirm(
          'TA 还在回复中。离开会停止这次生成，确定离开吗？'
        )
      },
      destroy() {
        const active = streaming
        streaming = null
        if (active && active.requestId) {
          window.echo.ai.abort(active.requestId)
        }
      }
    }
  }
})()
