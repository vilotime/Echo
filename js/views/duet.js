(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})
  Echo.views = Echo.views || {}

  const MAX_TURNS = 80

  function pageHead(showHistory) {
    return (
      '<header class="page-head page-head--compact">' +
      '  <div>' +
      '    <p class="eyebrow">TWO OF YOU · 双人剧场</p>' +
      '    <h1>看两个自己对话</h1>' +
      '    <p class="page-desc">选择两位智能体，设好时长和发言间隔，然后退后一步，看他们即兴对谈。</p>' +
      '  </div>' +
      (showHistory
        ? '<div class="page-actions">' +
          '<button class="btn btn-ghost btn-small" type="button" id="duet-history-open">' +
          Echo.icon('history', 15) +
          '<span>历史场次</span></button>' +
          '</div>'
        : '') +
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
    const hasDuetHistory = Echo.historyStore
      .list()
      .some((thread) => thread.kind === 'duet')

    if (!allAgents.length && !hasDuetHistory) {
      element.classList.add('page--empty')
      element.innerHTML = pageHead(false) + emptyAgentsPage()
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
      pageHead(true) +
      '<div class="duet-layout panel">' +
      '  <aside class="duet-console">' +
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
      '        <button class="swap-btn" type="button" id="duet-swap" aria-label="交换两位智能体">' +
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
      '        <span class="field-error" id="duet-duration-error" hidden></span>' +
      '      </label>' +
      '      <label class="field">' +
      '        <span class="field-label">发言间隔</span>' +
      '        <span class="input-unit"><input id="duet-interval" type="number" min="1" max="120" step="1" value="5" inputmode="numeric"><span>秒</span></span>' +
      '        <span class="field-error" id="duet-interval-error" hidden></span>' +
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
      '  <section class="theater">' +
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
    const historyButton = element.querySelector('#duet-history-open')

    let selectedA = allAgents[0] ? allAgents[0].id : ''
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
    let recordError = ''
    let currentThreadId = ''
    let starting = false
    let historyViewing = false
    let historyThread = null
    let historySnapshot = null
    let historyOverlay = null
    let historyOverlayKeydown = null
    let historyPreviousFocus = null
    let historyOpening = false
    let viewDestroyed = false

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
      if (historyViewing) {
        parts.push(
          '<div class="inline-banner inline-banner--info">' +
            Echo.icon('history', 16) +
            '<span>正在查看历史场次：' +
            Echo.escapeHtml(historyThread ? historyThread.title : '') +
            '</span>' +
            '<button class="text-btn" type="button" data-console-action="history-back">返回当前舞台</button>' +
            '</div>'
        )
      } else {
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
      }
      consoleAlert.hidden = parts.length === 0
      consoleAlert.innerHTML = parts.join('')
    }

    function updateHistoryButton() {
      if (!historyButton) return
      historyButton.disabled =
        Boolean(starting) || runStatus === 'running' || viewDestroyed
      historyButton.innerHTML =
        Echo.icon(historyViewing ? 'refresh' : 'history', 15) +
        '<span>' +
        (historyViewing ? '返回当前舞台' : '历史场次') +
        '</span>'
    }

    function updateConsole() {
      const running = runStatus === 'running'
      const locked = running || Boolean(starting) || historyViewing
      const hasKey = Boolean(ctx.settings.hasApiKey)
      const pairReady = selectedPairIsReady()

      aSelect.disabled = locked
      bSelect.disabled = locked
      swapButton.disabled = locked || !selectedB
      topicInput.disabled = locked
      durationInput.disabled = locked
      intervalInput.disabled = locked

      startButton.hidden = running
      stopButton.hidden = !running
      startButton.disabled =
        historyViewing || Boolean(starting) || !hasKey || !pairReady
      const label = startButton.querySelector('span')
      if (label) {
        label.textContent = historyViewing
          ? '历史回放中'
          : starting
            ? '正在准备…'
            : runStatus === 'done'
              ? '再开一场'
              : '开始对谈'
      }

      updateHistoryButton()
      renderConsoleAlert()
    }

    function onConfigChanged() {
      consoleError = ''
      Echo.setFieldInvalid(durationInput, '')
      Echo.setFieldInvalid(intervalInput, '')
      updateConsole()
      if (runStatus === 'idle' && !historyViewing) renderStage()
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
      if (action === 'history-back') {
        exitHistory()
        return
      }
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
      if (finishReason === 'interrupted') return '上次已中断'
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
          label =
            finishReason === 'error' || finishReason === 'interrupted'
              ? '已中断'
              : '已收场'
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
      } else if (finishReason === 'interrupted') {
        message = '上次对谈没有正常结束，已完成的对白已保留。'
      } else {
        message = '对谈结束。'
      }
      summaryEl.hidden = false
      summaryEl.className = 'duet-summary'
      summaryEl.textContent = message
    }

    /* -------------------------- 历史场次 -------------------------- */

    function historyStatusText(thread) {
      if (!thread) return ''
      if (thread.status === 'running') return '进行中'
      if (thread.finishReason === 'time') return '时间到'
      if (thread.finishReason === 'user') return '提前结束'
      if (thread.finishReason === 'limit') return '达到轮次上限'
      if (thread.finishReason === 'error') return '生成中断'
      if (thread.finishReason === 'interrupted') return '已中断'
      return '已结束'
    }

    function historyTimeText(value) {
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })
    }

    function historyItemMarkup(thread) {
      const names = (thread.agents || [])
        .map((agent) => agent.name)
        .filter(Boolean)
        .join(' × ')
      return (
        '<div class="history-item">' +
        '<button class="history-item__main" type="button" data-history-open="' +
        Echo.escapeHtml(thread.id) +
        '">' +
        '<strong class="history-item__title">' +
        Echo.escapeHtml(thread.title) +
        '</strong>' +
        '<span class="history-item__meta">' +
        Echo.escapeHtml(names || '双人场次') +
        ' · ' +
        Echo.escapeHtml(historyStatusText(thread)) +
        ' · ' +
        Echo.escapeHtml(historyTimeText(thread.updatedAt)) +
        ' · ' +
        thread.messageCount +
        ' 句</span>' +
        (thread.preview
          ? '<span class="history-item__preview">' +
            Echo.escapeHtml(thread.preview) +
            '</span>'
          : '') +
        '</button>' +
        '<button class="icon-btn history-item__delete" type="button" data-history-delete="' +
        Echo.escapeHtml(thread.id) +
        '" aria-label="删除场次">' +
        Echo.icon('trash', 15) +
        '</button>' +
        '</div>'
      )
    }

    function resolveHistoryAgents(thread) {
      const snapshots = Array.isArray(thread.agents) ? thread.agents : []
      return [0, 1].map((index) => {
        const snapshot = snapshots[index]
        if (!snapshot) return null
        const live = findAgent(snapshot.id)
        return live || { ...snapshot, deleted: true }
      })
    }

    function captureDisplayState() {
      return {
        runStatus,
        phase,
        runAgents: runAgents ? runAgents.slice() : null,
        transcript: transcript.slice(),
        draft: draft ? { ...draft } : null,
        currentSpeakerId,
        turnCount,
        runError,
        finishReason,
        remainingMs,
        endAt,
        consoleError,
        recordError
      }
    }

    function restoreDisplayState(snapshot) {
      runStatus = snapshot ? snapshot.runStatus : 'idle'
      phase = snapshot ? snapshot.phase : 'idle'
      runAgents = snapshot ? snapshot.runAgents : null
      transcript = snapshot ? snapshot.transcript : []
      draft = snapshot ? snapshot.draft : null
      currentSpeakerId = snapshot ? snapshot.currentSpeakerId : null
      turnCount = snapshot ? snapshot.turnCount : 0
      runError = snapshot ? snapshot.runError : ''
      finishReason = snapshot ? snapshot.finishReason : null
      remainingMs = snapshot ? snapshot.remainingMs : 0
      endAt = snapshot ? snapshot.endAt : 0
      consoleError = snapshot ? snapshot.consoleError : ''
      recordError = snapshot ? snapshot.recordError : ''
    }

    function closeHistoryModal() {
      if (historyOverlayKeydown) {
        document.removeEventListener('keydown', historyOverlayKeydown)
        historyOverlayKeydown = null
      }
      if (historyOverlay) {
        historyOverlay.remove()
        historyOverlay = null
      }
      const appShell = document.querySelector('.app-shell')
      if (appShell) appShell.inert = false
      const previousFocus = historyPreviousFocus
      historyPreviousFocus = null
      if (previousFocus && previousFocus.isConnected) {
        try {
          previousFocus.focus()
        } catch {
          // 忽略恢复焦点失败。
        }
      }
    }

    async function openHistoryPicker() {
      if (
        viewDestroyed ||
        starting ||
        runStatus === 'running' ||
        historyOverlay ||
        historyOpening
      ) {
        return
      }

      historyOpening = true
      try {
        await Echo.historyStore.refresh()
      } catch (error) {
        historyOpening = false
        Echo.toast('读取历史场次失败：' + Echo.errorMessage(error), 'error')
        return
      }
      historyOpening = false
      if (viewDestroyed) return

      const modalRoot = document.getElementById('modal-root')
      if (!modalRoot) return
      const entries = Echo.historyStore
        .list()
        .filter((thread) => thread.kind === 'duet')
      const body = entries.length
        ? '<div class="history-list">' +
          entries.map(historyItemMarkup).join('') +
          '</div>'
        : '<div class="history-empty">还没有保存的双人场次。每次对谈结束都会自动保存到这里。</div>'
      const overlay = document.createElement('div')
      overlay.className = 'modal-backdrop'
      overlay.innerHTML =
        '<section class="modal history-modal" role="dialog" aria-modal="true" aria-labelledby="duet-history-title">' +
        '  <header class="modal-head">' +
        '    <div>' +
        '      <p class="eyebrow">ARCHIVE</p>' +
        '      <h2 id="duet-history-title">历史场次</h2>' +
        '    </div>' +
        '    <button class="icon-btn" type="button" data-history-close aria-label="关闭">' +
        Echo.icon('close') +
        '    </button>' +
        '  </header>' +
        '  <div class="modal-body history-body">' +
        body +
        '  </div>' +
        '  <footer class="modal-foot">' +
        '    <p class="hint">历史场次只读回放，不会恢复计时器。</p>' +
        '    <div class="modal-foot__actions">' +
        '      <button class="btn btn-ghost" type="button" data-history-close>关闭</button>' +
        '    </div>' +
        '  </footer>' +
        '</section>'

      historyPreviousFocus = document.activeElement
      historyOverlay = overlay
      modalRoot.appendChild(overlay)
      const appShell = document.querySelector('.app-shell')
      if (appShell) appShell.inert = true

      async function openEntry(button) {
        const id = button.getAttribute('data-history-open')
        if (!id || button.disabled) return
        button.disabled = true
        try {
          const thread = Echo.historyStore
            .list()
            .find((item) => item.id === id && item.kind === 'duet')
          const messages = await Echo.historyStore.getThread(id)
          if (viewDestroyed) return
          closeHistoryModal()
          enterHistory(thread, messages)
        } catch (error) {
          button.disabled = false
          Echo.toast('打开历史场次失败：' + Echo.errorMessage(error), 'error')
        }
      }

      async function deleteEntry(button) {
        const id = button.getAttribute('data-history-delete')
        if (!id || button.disabled) return
        const thread = Echo.historyStore
          .list()
          .find((item) => item.id === id && item.kind === 'duet')
        if (!thread) return
        const confirmed = await Echo.confirm(
          '删除历史场次「' +
            thread.title +
            '」？\n\n这会删除本机保存的这场对白，无法恢复。'
        )
        if (!confirmed) return
        button.disabled = true
        try {
          const removed = await Echo.historyStore.removeThread(id)
          if (viewDestroyed) return
          if (!removed) {
            button.disabled = false
            Echo.toast('这场历史记录已经不存在了。', 'error')
            return
          }
          if (currentThreadId === id) currentThreadId = ''
          const item = button.closest('.history-item')
          if (item) item.remove()
          if (!overlay.querySelector('.history-item')) {
            const body = overlay.querySelector('.history-body')
            if (body) {
              body.innerHTML =
                '<div class="history-empty">还没有保存的双人场次。每次对谈结束都会自动保存到这里。</div>'
            }
            const closeButton = overlay.querySelector('[data-history-close]')
            if (closeButton) closeButton.focus()
          } else {
            const nextItem = overlay.querySelector('.history-item__main')
            if (nextItem) nextItem.focus()
          }
        } catch (error) {
          button.disabled = false
          Echo.toast('删除历史场次失败：' + Echo.errorMessage(error), 'error')
        }
      }

      overlay.addEventListener('click', (event) => {
        if (event.target === overlay) {
          closeHistoryModal()
          return
        }
        if (event.target.closest('[data-history-close]')) {
          closeHistoryModal()
          return
        }
        const deleteButton = event.target.closest('[data-history-delete]')
        if (deleteButton) {
          void deleteEntry(deleteButton)
          return
        }
        const openButton = event.target.closest('[data-history-open]')
        if (openButton) void openEntry(openButton)
      })

      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          closeHistoryModal()
        }
      }
      historyOverlayKeydown = onKeyDown
      document.addEventListener('keydown', onKeyDown)

      const closeButton = overlay.querySelector('[data-history-close]')
      if (closeButton) closeButton.focus()
    }

    function enterHistory(thread, messages) {
      if (!thread || starting || runStatus === 'running') return
      closeHistoryModal()
      if (!historyViewing) historySnapshot = captureDisplayState()
      historyViewing = true
      historyThread = thread

      const pair = resolveHistoryAgents(thread)
      runAgents = [pair[0] || null, pair[1] || null]
      transcript = messages.slice()
      draft = null
      currentSpeakerId = null
      turnCount = messages.length
      runError = thread.error || ''
      finishReason = thread.finishReason || null
      remainingMs = 0
      endAt = 0
      consoleError = ''
      recordError = ''
      runStatus = 'done'
      phase = 'ended'

      renderStage()
      renderTranscript()
      renderSummary()
      updateConsole()
      scrollTranscriptToBottom()
    }

    function exitHistory() {
      if (!historyViewing) return
      const snapshot = historySnapshot
      historySnapshot = null
      historyViewing = false
      historyThread = null
      restoreDisplayState(snapshot)
      renderStage()
      renderTranscript()
      renderSummary()
      updateConsole()
      scrollTranscriptToBottom()
    }

    function persistDuetProgress(extra) {
      if (!currentThreadId || historyViewing) return Promise.resolve()
      const threadId = currentThreadId
      const snapshot = transcript.slice()
      return Echo.historyStore
        .saveThread(
          threadId,
          Object.assign({ kind: 'duet', messages: snapshot }, extra)
        )
        .then(() => {
          if (viewDestroyed || !recordError) return
          recordError = ''
        })
        .catch((error) => {
          if (viewDestroyed) return
          const message =
            '历史场次保存失败：' + Echo.errorMessage(error) +
            '。请检查本机数据目录是否可写。'
          if (recordError === message) return
          recordError = message
          void Echo.notice(message, 'error')
        })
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
              ? Echo.escapeHtml(Echo.normalizeAssistantText(message.text))
              : dots()
            : Echo.escapeHtml(Echo.normalizeAssistantText(message.content))) +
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
      scrollTranscriptToBottom()
    }

    function scrollTranscriptToBottom() {
      // 说完一句、显示结束提示或切换历史后，对白区的可用高度会变化。
      // 先立即定位一次，再等布局完成补一次，保证滚动条始终停在最低端。
      transcriptEl.scrollTop = transcriptEl.scrollHeight
      window.requestAnimationFrame(() => {
        if (!transcriptEl.isConnected) return
        transcriptEl.scrollTop = transcriptEl.scrollHeight
      })
    }

    function updateDraftBubble() {
      if (!draft) return
      const bubble = transcriptEl.querySelector('[data-draft-bubble]')
      if (!bubble) {
        renderTranscript()
        return
      }
      const text = Echo.normalizeAssistantText(draft.text)
      if (text) {
        bubble.textContent = text
      } else {
        bubble.innerHTML = dots()
      }
      scrollTranscriptToBottom()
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
      scrollTranscriptToBottom()
      if (reason === 'error') {
        void Echo.notice(runError || '生成中断，请稍后重试。', 'error')
      }
      void persistDuetProgress({
        status: 'done',
        finishReason: reason,
        endedAt: new Date().toISOString(),
        error: runError
      })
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

        const content = Echo.normalizeAssistantText(result.text)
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
        void persistDuetProgress({ status: 'running' })
      }
    }

    async function startDuet() {
      if (runStatus === 'running' || starting || historyViewing) return

      consoleError = ''
      recordError = ''
      Echo.setFieldInvalid(durationInput, '')
      Echo.setFieldInvalid(intervalInput, '')
      if (!ctx.settings.hasApiKey) {
        void Echo.notice('请先配置 DeepSeek API Key。', 'error')
        return
      }

      const pair = currentPair()
      if (!pair[0] || !pair[1] || pair[0].id === pair[1].id) {
        renderConsoleAlert()
        return
      }

      const durationMin = Number(durationInput.value)
      const durationInvalid =
        !Number.isInteger(durationMin) || durationMin < 1 || durationMin > 60
      const intervalSec = Number(intervalInput.value)
      const intervalInvalid =
        !Number.isInteger(intervalSec) || intervalSec < 1 || intervalSec > 120
      if (durationInvalid) {
        Echo.setFieldInvalid(
          durationInput,
          '对谈时长需要是 1–60 之间的整数分钟。'
        )
      }
      if (intervalInvalid) {
        Echo.setFieldInvalid(
          intervalInput,
          '发言间隔需要是 1–120 之间的整数秒。'
        )
      }
      if (durationInvalid || intervalInvalid) {
        ;(durationInvalid ? durationInput : intervalInput).focus()
        return
      }

      const scenario = topicInput.value.trim()
      const durationMs = durationMin * 60 * 1000
      const intervalMs = intervalSec * 1000

      starting = true
      consoleError = ''
      recordError = ''
      updateConsole()

      const threadId = Echo.createId('thr')
      try {
        await Echo.historyStore.saveThread(threadId, {
          kind: 'duet',
          agentIds: [pair[0].id, pair[1].id],
          scenario,
          durationMinutes: durationMin,
          intervalSeconds: intervalSec,
          status: 'running',
          messages: []
        })
      } catch (error) {
        starting = false
        if (viewDestroyed) return
        void Echo.notice('创建历史场次失败：' + Echo.errorMessage(error), 'error')
        return
      }

      if (viewDestroyed) {
        await Echo.historyStore
          .saveThread(threadId, {
            kind: 'duet',
            messages: [],
            status: 'done',
            finishReason: 'interrupted',
            endedAt: new Date().toISOString()
          })
          .catch(() => undefined)
        return
      }

      starting = false
      currentThreadId = threadId
      consoleError = ''
      recordError = ''

      runToken += 1
      const token = runToken
      finishedForToken = -1
      stopRequested = false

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
      scrollTranscriptToBottom()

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
    if (historyButton) {
      historyButton.addEventListener('click', () => {
        if (historyViewing) {
          exitHistory()
          return
        }
        void openHistoryPicker()
      })
    }

    refreshSelectOptions()
    updateConsole()
    renderStage()
    renderTranscript()

    return {
      element,
      async beforeLeave() {
        if (runStatus !== 'running') return true
        return Echo.confirm(
          '对谈还在进行中，离开会提前结束这一场。确定离开吗？'
        )
      },
      destroy() {
        if (runStatus === 'running') {
          finishRun(runToken, 'user')
        }
        viewDestroyed = true
        runToken += 1
        stopRequested = true
        closeHistoryModal()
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
