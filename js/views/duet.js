(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})
  Echo.views = Echo.views || {}

  const MAX_TURNS = 80

  function pageHead() {
    return (
      '<header class="page-head page-head--compact">' +
      '  <div>' +
      '    <p class="eyebrow">TWO OF YOU · 双人剧场</p>' +
      '    <h1>看两个自己对话</h1>' +
      '    <p class="page-desc">选择两位智能体，设好时长和发言间隔，然后退后一步，看他们即兴对谈。</p>' +
      '  </div>' +
      '</header>'
    )
  }

  function emptyAgentsPage() {
    return (
      '<div class="empty-state card">' +
      '<div class="empty-state__mark" aria-hidden="true">' +
      Echo.icon('duet', 26) +
      '</div>' +
      '<p class="eyebrow">THE STAGE IS EMPTY</p>' +
      '<h2>需要先有两位演员</h2>' +
      '<p>双人剧场至少需要两个智能体。先去智能体库创建角色，再回来安排一场对谈。</p>' +
      '<div class="empty-state__actions">' +
      '<button class="btn btn-primary" type="button" id="duet-empty-create">' +
      Echo.icon('plus') +
      '去智能体库</button>' +
      '</div>' +
      '</div>'
    )
  }

  function dots() {
    return (
      '<span class="typing-dots" aria-label="正在输入">' +
      '<i></i><i></i><i></i>' +
      '</span>'
    )
  }

  Echo.views.duet = function (ctx) {
    const element = document.createElement('div')
    element.className = 'page page--duet'
    const allAgents = ctx.agents.slice()

    if (!allAgents.length) {
      element.innerHTML = pageHead() + emptyAgentsPage()
      const createButton = element.querySelector('#duet-empty-create')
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
      '<div class="duet-layout">' +
      '  <aside class="duet-console panel">' +
      '    <div class="console-head">' +
      '      <p class="eyebrow">DIRECTOR</p>' +
      '      <h2>导演台</h2>' +
      '    </div>' +
      '    <div class="console-section">' +
      '      <label class="field-label" for="duet-a">智能体 A</label>' +
      '      <div class="cast-pick">' +
      '        <span class="cast-tag cast-tag--a">A</span>' +
      '        <span class="cast-pick__select">' +
      '          <select id="duet-a"></select>' +
      '          <span class="select-wrap__chevron" aria-hidden="true">' + Echo.icon('chevronDown', 16) + '</span>' +
      '        </span>' +
      '      </div>' +
      '      <div class="swap-row">' +
      '        <label class="field-label" for="duet-b">智能体 B</label>' +
      '        <button class="swap-btn" type="button" id="duet-swap" title="交换 A / B" aria-label="交换两位智能体">' +
      Echo.icon('swap', 16) +
      '        </button>' +
      '      </div>' +
      '      <div class="cast-pick">' +
      '        <span class="cast-tag cast-tag--b">B</span>' +
      '        <span class="cast-pick__select">' +
      '          <select id="duet-b"></select>' +
      '          <span class="select-wrap__chevron" aria-hidden="true">' + Echo.icon('chevronDown', 16) + '</span>' +
      '        </span>' +
      '      </div>' +
      '    </div>' +
      '    <label class="field">' +
      '      <span class="field-label">话题 / 场景（可选）</span>' +
      '      <textarea id="duet-topic" rows="2" maxlength="200" placeholder="例如：周五傍晚，一家快打烊的咖啡馆。"></textarea>' +
      '    </label>' +
      '    <div class="timing-grid">' +
      '      <label class="field">' +
      '        <span class="field-label">对谈时长</span>' +
      '        <span class="input-unit"><input id="duet-duration" type="number" min="1" max="60" step="1" value="5" inputmode="numeric"><span>分钟</span></span>' +
      '      </label>' +
      '      <label class="field">' +
      '        <span class="field-label">发言间隔</span>' +
      '        <span class="input-unit"><input id="duet-interval" type="number" min="1" max="120" step="1" value="5" inputmode="numeric"><span>秒</span></span>' +
      '      </label>' +
      '    </div>' +
      '    <p class="hint">倒计时结束会自动停；每句说完后停顿指定秒数，再轮到下一位。单场最多 ' +
      MAX_TURNS +
      ' 轮。</p>' +
      '    <div class="console-alert" id="duet-console-alert" hidden></div>' +
      '    <div class="console-actions">' +
      '      <button class="btn btn-primary btn-block" type="button" id="duet-start">' +
      Echo.icon('play', 16) +
      '<span>开始对谈</span></button>' +
      '      <button class="btn btn-danger-ghost btn-block" type="button" id="duet-stop" hidden>' +
      Echo.icon('stop', 15) +
      '提前结束</button>' +
      '    </div>' +
      '    <p class="console-footnote">对谈内容会发送给 DeepSeek API。设定的时长与间隔只在本机计时。</p>' +
      '  </aside>' +
      '  <section class="theater panel">' +
      '    <div class="duet-stage" id="duet-stage"></div>' +
      '    <div class="duet-summary" id="duet-summary" hidden></div>' +
      '    <div class="duet-transcript" id="duet-transcript" tabindex="0"></div>' +
      '  </section>' +
      '</div>'

    const aSelect = element.querySelector('#duet-a')
    const bSelect = element.querySelector('#duet-b')
    const swapButton = element.querySelector('#duet-swap')
    const topicInput = element.querySelector('#duet-topic')
    const durationInput = element.querySelector('#duet-duration')
    const intervalInput = element.querySelector('#duet-interval')
    const startButton = element.querySelector('#duet-start')
    const stopButton = element.querySelector('#duet-stop')
    const consoleAlert = element.querySelector('#duet-console-alert')
    const stageEl = element.querySelector('#duet-stage')
    const summaryEl = element.querySelector('#duet-summary')
    const transcriptEl = element.querySelector('#duet-transcript')

    let selectedA = allAgents[0].id
    let selectedB = allAgents.length > 1 ? allAgents[1].id : ''

    let runStatus = 'idle' // idle | running | done
    let phase = 'idle' // idle | waiting | speaking | ended
    let runAgents = null
    let transcript = []
    let draft = null
    let currentSpeakerId = null
    let turnCount = 0
    let runError = ''
    let finishReason = null
    let consoleError = ''

    let runToken = 0
    let finishedForToken = -1
    let stopRequested = false
    let endAt = 0
    let remainingMs = 0
    let deadlineTimer = null
    let countdownTimer = null
    let sleepCancel = null
    let activeRequestId = null

    function findAgent(id) {
      return allAgents.find((agent) => agent.id === id) || null
    }

    function currentPair() {
      return [findAgent(selectedA), findAgent(selectedB)]
    }

    /* ------------------------- 导演台控件 ------------------------- */

    function refreshSelectOptions() {
      if (!findAgent(selectedA)) {
        selectedA = allAgents[0] ? allAgents[0].id : ''
      }
      if (selectedB && !findAgent(selectedB)) selectedB = ''
      if (selectedB === selectedA) {
        selectedB = allAgents.find((agent) => agent.id !== selectedA)
          ? allAgents.find((agent) => agent.id !== selectedA).id
          : ''
      }

      aSelect.innerHTML = allAgents
        .map(
          (agent) =>
            '<option value="' +
            Echo.escapeHtml(agent.id) +
            '"' +
            (agent.id === selectedA ? ' selected' : '') +
            (agent.id === selectedB ? ' disabled' : '') +
            '>' +
            Echo.escapeHtml(agent.name) +
            '</option>'
        )
        .join('')
      aSelect.value = selectedA

      bSelect.innerHTML =
        '<option value="">选择另一位智能体</option>' +
        allAgents
          .map(
            (agent) =>
              '<option value="' +
              Echo.escapeHtml(agent.id) +
              '"' +
              (agent.id === selectedB ? ' selected' : '') +
              (agent.id === selectedA ? ' disabled' : '') +
              '>' +
              Echo.escapeHtml(agent.name) +
              '</option>'
          )
          .join('')
      bSelect.value = selectedB
      if (bSelect.value !== selectedB) bSelect.value = ''
    }

    function selectedPairIsReady() {
      return Boolean(selectedA && selectedB && selectedA !== selectedB)
    }

    function renderConsoleAlert() {
      const parts = []
      if (!ctx.settings.hasApiKey) {
        parts.push(
          '<div class="inline-banner inline-banner--warn">' +
            Echo.icon('key', 16) +
            '<span>还没有配置 DeepSeek API Key。</span>' +
            '<button class="text-btn" type="button" data-console-action="settings">去设置</button>' +
            '</div>'
        )
      }
      if (!selectedPairIsReady()) {
        parts.push(
          '<div class="inline-banner inline-banner--warn">' +
            Echo.icon('agents', 16) +
            '<span>双人剧场需要两位不同的智能体，还差一位。</span>' +
            '<button class="text-btn" type="button" data-console-action="create">去创建</button>' +
            '</div>'
        )
      }
      if (consoleError) {
        parts.push(
          '<div class="inline-error"><span>' +
            Echo.escapeHtml(consoleError) +
            '</span></div>'
        )
      }
      consoleAlert.hidden = parts.length === 0
      consoleAlert.innerHTML = parts.join('')
    }

    function updateConsole() {
      const running = runStatus === 'running'
      const hasKey = Boolean(ctx.settings.hasApiKey)
      const pairReady = selectedPairIsReady()

      aSelect.disabled = running
      bSelect.disabled = running
      swapButton.disabled = running || !selectedB
      topicInput.disabled = running
      durationInput.disabled = running
      intervalInput.disabled = running

      startButton.hidden = running
      stopButton.hidden = !running
      startButton.disabled = !hasKey || !pairReady
      const label = startButton.querySelector('span')
      if (label) label.textContent = runStatus === 'done' ? '再开一场' : '开始对谈'

      renderConsoleAlert()
    }

    function onConfigChanged() {
      consoleError = ''
      updateConsole()
      if (runStatus === 'idle') renderStage()
    }

    aSelect.addEventListener('change', () => {
      const nextA = aSelect.value
      if (nextA === selectedB) {
        selectedB = selectedA
      }
      selectedA = nextA
      refreshSelectOptions()
      onConfigChanged()
    })

    bSelect.addEventListener('change', () => {
      const nextB = bSelect.value
      if (nextB && nextB === selectedA) {
        selectedA = selectedB
        selectedB = nextB
      } else {
        selectedB = nextB
      }
      refreshSelectOptions()
      onConfigChanged()
    })

    swapButton.addEventListener('click', () => {
      if (runStatus === 'running' || !selectedB) return
      const oldA = selectedA
      selectedA = selectedB
      selectedB = oldA
      refreshSelectOptions()
      onConfigChanged()
    })

    topicInput.addEventListener('input', () => {
      if (consoleError) {
        consoleError = ''
        renderConsoleAlert()
      }
    })
    durationInput.addEventListener('input', onConfigChanged)
    intervalInput.addEventListener('input', onConfigChanged)

    consoleAlert.addEventListener('click', (event) => {
      const button = event.target.closest('[data-console-action]')
      if (!button) return
      const action = button.getAttribute('data-console-action')
      if (action === 'settings') ctx.navigate('settings')
      if (action === 'create') {
        if (typeof ctx.openAgentCreator === 'function') {
          ctx.openAgentCreator()
        } else {
          ctx.navigate('agents')
        }
      }
    })

    /* --------------------------- 舞台 --------------------------- */

    let stageKey = ''

    function spotlightMarkup(agent, side) {
      return (
        '<div class="spotlight spotlight--' +
        side +
        '" data-spotlight="' +
        side +
        '">' +
        '<span class="spotlight__tag cast-tag cast-tag--' +
        side +
        '">' +
        side.toUpperCase() +
        '</span>' +
        (agent
          ? Echo.avatarMarkup(agent, 'xl')
          : '<span class="avatar avatar--xl avatar--placeholder" aria-hidden="true">?</span>') +
        '<h3>' +
        (agent ? Echo.escapeHtml(agent.name) : '未选择') +
        '</h3>' +
        '<p class="spotlight__status" data-spotlight-status="' +
        side +
        '"></p>' +
        '</div>'
      )
    }

    function buildStageShell(pair) {
      stageEl.innerHTML =
        spotlightMarkup(pair[0], 'a') +
        '<div class="duet-clock">' +
        '<span class="duet-clock__label" id="duet-clock-label">剩余时间</span>' +
        '<strong id="duet-clock-value">--:--</strong>' +
        '<span class="duet-clock__caption" id="duet-clock-caption">等待开场</span>' +
        '</div>' +
        spotlightMarkup(pair[1], 'b')
    }

    function finishCaption() {
      if (finishReason === 'time') return '时间到'
      if (finishReason === 'user') return '已提前结束'
      if (finishReason === 'limit') return '达到轮次上限'
      if (finishReason === 'error') return '生成中断'
      return '已结束'
    }

    function refreshStageNodes() {
      const pair = runAgents || currentPair()
      for (const side of ['a', 'b']) {
        const index = side === 'a' ? 0 : 1
        const agent = pair[index]
        const root = stageEl.querySelector('[data-spotlight="' + side + '"]')
        const statusEl = stageEl.querySelector(
          '[data-spotlight-status="' + side + '"]'
        )
        if (!root || !statusEl) continue
        root.classList.remove('is-speaking', 'is-waiting', 'is-muted', 'is-done')
        let label = ''

        if (!agent) {
          label = '待选择'
          root.classList.add('is-muted')
        } else if (runStatus === 'idle') {
          label = '已就位'
        } else if (runStatus === 'running') {
          if (phase === 'speaking' && currentSpeakerId === agent.id) {
            label = '正在说话'
            root.classList.add('is-speaking')
          } else if (phase === 'waiting' && currentSpeakerId === agent.id) {
            label = '准备接话'
            root.classList.add('is-waiting')
          } else {
            label = '在听'
          }
        } else {
          label = finishReason === 'error' ? '已中断' : '已收场'
          root.classList.add('is-done')
        }
        statusEl.textContent = label
      }

      const labelEl = stageEl.querySelector('#duet-clock-label')
      const valueEl = stageEl.querySelector('#duet-clock-value')
      const captionEl = stageEl.querySelector('#duet-clock-caption')
      if (!labelEl || !valueEl || !captionEl) return

      if (runStatus === 'idle') {
        labelEl.textContent = '剩余时间'
        valueEl.textContent = '--:--'
        captionEl.textContent = '等待开场'
      } else if (runStatus === 'running') {
        labelEl.textContent = '剩余时间'
        valueEl.textContent = Echo.formatClock(remainingMs)
        captionEl.textContent = '第 ' + (turnCount + 1) + ' 轮'
      } else {
        labelEl.textContent = '对谈结束'
        valueEl.textContent = Echo.formatClock(remainingMs)
        captionEl.textContent = finishCaption()
      }
    }

    function renderStage() {
      const pair = runAgents || currentPair()
      const key =
        (pair[0] ? pair[0].id : 'none') +
        '|' +
        (pair[1] ? pair[1].id : 'none')
      if (key !== stageKey) {
        stageKey = key
        buildStageShell(pair)
      }
      refreshStageNodes()
    }

    function updateClockOnly() {
      const valueEl = stageEl.querySelector('#duet-clock-value')
      if (valueEl) valueEl.textContent = Echo.formatClock(remainingMs)
    }

    function renderSummary() {
      if (runStatus === 'idle' || runStatus === 'running') {
        summaryEl.hidden = true
        summaryEl.textContent = ''
        return
      }
      let message = ''
      if (finishReason === 'time') message = '时间到，对谈自动结束。'
      else if (finishReason === 'user') message = '你提前结束了这场对谈。'
      else if (finishReason === 'limit') {
        message = '已达到单场 ' + MAX_TURNS + ' 轮上限，对谈自动结束。'
      } else if (finishReason === 'error') {
        message = runError || '生成中断，对谈已结束。'
      } else {
        message = '对谈结束。'
      }
      summaryEl.hidden = false
      summaryEl.className =
        'duet-summary' +
        (finishReason === 'error' ? ' duet-summary--error' : '')
      summaryEl.textContent = message
    }

    /* -------------------------- 对白区域 -------------------------- */

    function renderTranscript() {
      const pair = runAgents || currentPair()
      const hasContent = transcript.length > 0 || Boolean(draft)

      if (!hasContent) {
        let placeholder = ''
        if (runStatus === 'running') {
          placeholder = '第一句正在酝酿…'
        } else if (runStatus === 'done') {
          placeholder = '这场对谈没有留下对白。'
        } else if (pair[0] && pair[1]) {
          placeholder = '两位就位。按下「开始对谈」，看他们聊起来。'
        } else {
          placeholder = '还差一位智能体。双人剧场需要两个不同的角色。'
        }
        transcriptEl.innerHTML =
          '<div class="transcript-empty">' +
          '<span>' +
          Echo.icon('chat', 22) +
          '</span>' +
          '<p>' +
          placeholder +
          '</p>' +
          '</div>'
        return
      }

      function lineHtml(message, side, isDraft) {
        const agent = pair.find(
          (item) => item && item.id === message.agentId
        ) || pair[0]
        const time = isDraft
          ? '<em class="typing-label">正在接话…</em>'
          : '<time>' + Echo.formatTime(message.createdAt) + '</time>'
        return (
          '<div class="duet-line duet-line--' +
          side +
          (isDraft ? ' is-draft' : '') +
          '">' +
          '<div class="duet-line__avatar">' +
          (agent
            ? Echo.avatarMarkup(agent, 'sm')
            : '<span class="avatar avatar--sm avatar--placeholder">?</span>') +
          '</div>' +
          '<div class="duet-line__body">' +
          '<div class="duet-line__meta"><span>' +
          Echo.escapeHtml(agent ? agent.name : '智能体') +
          '</span>' +
          time +
          '</div>' +
          '<div class="bubble' +
          (isDraft ? ' bubble--stream' : '') +
          '"' +
          (isDraft ? ' data-draft-bubble' : '') +
          '>' +
          (isDraft
            ? message.text
              ? Echo.escapeHtml(message.text)
              : dots()
            : Echo.escapeHtml(message.content)) +
          '</div>' +
          '</div>' +
          '</div>'
        )
      }

      const lines = transcript.map((message) =>
        lineHtml(
          message,
          message.agentId === (pair[0] && pair[0].id) ? 'left' : 'right',
          false
        )
      )
      if (draft) {
        lines.push(
          lineHtml(
            draft,
            draft.agentId === (pair[0] && pair[0].id) ? 'left' : 'right',
            true
          )
        )
      }

      transcriptEl.innerHTML = lines.join('')
      transcriptEl.scrollTop = transcriptEl.scrollHeight
    }

    function updateDraftBubble() {
      if (!draft) return
      const bubble = transcriptEl.querySelector('[data-draft-bubble]')
      if (!bubble) {
        renderTranscript()
        return
      }
      if (draft.text) {
        bubble.textContent = draft.text
      } else {
        bubble.innerHTML = dots()
      }
      transcriptEl.scrollTop = transcriptEl.scrollHeight
    }

    /* -------------------------- 对谈调度 -------------------------- */

    function wait(milliseconds) {
      return new Promise((resolve) => {
        if (stopRequested) {
          resolve()
          return
        }
        const timer = window.setTimeout(() => {
          sleepCancel = null
          resolve()
        }, Math.max(0, milliseconds))
        sleepCancel = () => {
          window.clearTimeout(timer)
          sleepCancel = null
          resolve()
        }
      })
    }

    function finishRun(token, reason, errorMessage) {
      if (token !== runToken || finishedForToken === token) return
      finishedForToken = token
      stopRequested = true

      if (deadlineTimer) {
        window.clearTimeout(deadlineTimer)
        deadlineTimer = null
      }
      if (countdownTimer) {
        window.clearInterval(countdownTimer)
        countdownTimer = null
      }
      if (sleepCancel) {
        const cancel = sleepCancel
        sleepCancel = null
        cancel()
      }
      if (activeRequestId) {
        const requestId = activeRequestId
        activeRequestId = null
        window.echo.ai.abort(requestId)
      }

      runStatus = 'done'
      phase = 'ended'
      currentSpeakerId = null
      draft = null
      finishReason = reason
      runError =
        reason === 'error'
          ? errorMessage || '生成中断，请稍后重试。'
          : ''
      remainingMs = Math.max(0, endAt - Date.now())

      renderTranscript()
      renderStage()
      renderSummary()
      updateConsole()
    }

    function requestDraft(token, agent, messages, leftMs) {
      return new Promise((resolve) => {
        let localText = ''
        let requestId = ''
        draft = { agentId: agent.id, text: '' }
        renderTranscript()

        try {
          requestId = window.echo.ai.start(
            {
              messages,
              maxTokens: 380,
              temperature: 1.05,
              timeoutMs: Math.max(1000, Math.min(leftMs, 300000))
            },
            {
              onDelta(delta) {
                if (token !== runToken || stopRequested) return
                localText += delta
                if (draft) {
                  draft.text = localText
                  updateDraftBubble()
                }
              },
              onDone() {
                if (activeRequestId === requestId) activeRequestId = null
                resolve({ ok: true, text: localText })
              },
              onError(error) {
                if (activeRequestId === requestId) activeRequestId = null
                if (token !== runToken || stopRequested) {
                  resolve({ ok: false, aborted: true })
                  return
                }
                if (error.code === 'ABORTED' || error.code === 'TIMEOUT') {
                  resolve({ ok: false, aborted: true })
                  return
                }
                resolve({
                  ok: false,
                  error: error.message || '生成失败，请稍后重试。'
                })
              }
            }
          )
          activeRequestId = requestId
        } catch (error) {
          activeRequestId = null
          resolve({ ok: false, error: Echo.errorMessage(error) })
        }
      })
    }

    async function runDialogue(token, pair, intervalMs, scenario) {
      let turn = 0

      while (true) {
        if (token !== runToken || stopRequested) return
        if (turn >= MAX_TURNS) {
          finishRun(token, 'limit')
          return
        }
        if (Date.now() >= endAt) {
          finishRun(token, 'time')
          return
        }

        const agent = pair[turn % 2]
        const other = pair[(turn + 1) % 2]
        currentSpeakerId = agent.id

        if (turn > 0) {
          const leftBeforeWait = endAt - Date.now()
          if (leftBeforeWait <= 0) {
            finishRun(token, 'time')
            return
          }
          phase = 'waiting'
          renderStage()
          await wait(Math.min(intervalMs, leftBeforeWait))
          if (token !== runToken || stopRequested) return
          if (Date.now() >= endAt) {
            finishRun(token, 'time')
            return
          }
        }

        if (token !== runToken || stopRequested) return
        phase = 'speaking'
        currentSpeakerId = agent.id
        renderStage()

        const left = endAt - Date.now()
        if (left <= 0) {
          finishRun(token, 'time')
          return
        }

        const messages = Echo.prompts.buildDuetTurnMessages(
          agent,
          other,
          transcript,
          scenario
        )
        const result = await requestDraft(token, agent, messages, left)

        if (token !== runToken) return
        if (stopRequested) return

        if (result.aborted) {
          finishRun(token, 'time')
          return
        }
        if (!result.ok) {
          finishRun(
            token,
            'error',
            result.error || '生成失败，对谈已停止。'
          )
          return
        }

        const content = result.text.trim()
        if (!content) {
          finishRun(token, 'error', '智能体没有返回内容，对谈已停止。')
          return
        }

        transcript = transcript.concat([
          {
            id: Echo.createId('duet'),
            agentId: agent.id,
            content,
            createdAt: new Date().toISOString()
          }
        ])
        draft = null
        turnCount = turn + 1
        turn += 1
        renderTranscript()
        renderStage()
      }
    }

    function startDuet() {
      if (runStatus === 'running') return

      consoleError = ''
      if (!ctx.settings.hasApiKey) {
        consoleError = '请先配置 DeepSeek API Key。'
        renderConsoleAlert()
        return
      }

      const pair = currentPair()
      if (!pair[0] || !pair[1] || pair[0].id === pair[1].id) {
        renderConsoleAlert()
        return
      }

      const durationMin = Number(durationInput.value)
      if (
        !Number.isInteger(durationMin) ||
        durationMin < 1 ||
        durationMin > 60
      ) {
        consoleError = '对谈时长需要是 1–60 之间的整数分钟。'
        renderConsoleAlert()
        durationInput.focus()
        return
      }

      const intervalSec = Number(intervalInput.value)
      if (
        !Number.isInteger(intervalSec) ||
        intervalSec < 1 ||
        intervalSec > 120
      ) {
        consoleError = '发言间隔需要是 1–120 之间的整数秒。'
        renderConsoleAlert()
        intervalInput.focus()
        return
      }

      const scenario = topicInput.value.trim()
      const durationMs = durationMin * 60 * 1000
      const intervalMs = intervalSec * 1000

      runToken += 1
      const token = runToken
      finishedForToken = -1
      stopRequested = false
      consoleError = ''

      runAgents = [pair[0], pair[1]]
      transcript = []
      draft = null
      currentSpeakerId = pair[0].id
      turnCount = 0
      runError = ''
      finishReason = null
      phase = 'speaking'
      runStatus = 'running'
      remainingMs = durationMs
      endAt = Date.now() + durationMs
      activeRequestId = null
      sleepCancel = null

      renderStage()
      renderTranscript()
      renderSummary()
      updateConsole()

      deadlineTimer = window.setTimeout(() => {
        finishRun(token, 'time')
      }, durationMs)
      countdownTimer = window.setInterval(() => {
        if (runStatus !== 'running') return
        remainingMs = Math.max(0, endAt - Date.now())
        updateClockOnly()
      }, 250)

      void runDialogue(token, runAgents, intervalMs, scenario).catch((error) => {
        finishRun(token, 'error', Echo.errorMessage(error))
      })
    }

    startButton.addEventListener('click', startDuet)
    stopButton.addEventListener('click', () => {
      if (runStatus !== 'running') return
      finishRun(runToken, 'user')
    })

    refreshSelectOptions()
    updateConsole()
    renderStage()
    renderTranscript()

    return {
      element,
      beforeLeave() {
        if (runStatus !== 'running') return true
        return Echo.confirm(
          '对谈还在进行中，离开会提前结束这一场。确定离开吗？'
        )
      },
      destroy() {
        runToken += 1
        stopRequested = true
        if (deadlineTimer) window.clearTimeout(deadlineTimer)
        if (countdownTimer) window.clearInterval(countdownTimer)
        deadlineTimer = null
        countdownTimer = null
        if (sleepCancel) {
          const cancel = sleepCancel
          sleepCancel = null
          cancel()
        }
        if (activeRequestId) {
          const requestId = activeRequestId
          activeRequestId = null
          window.echo.ai.abort(requestId)
        }
      }
    }
  }
})()
