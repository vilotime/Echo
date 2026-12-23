(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})
  Echo.views = Echo.views || {}

  const MAX_TURNS = 80
  const DUET_DRAFT_KEY = 'echo.duetDraft'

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
          '<button class="btn btn-ghost btn-small" type="button" id="duet-new">' +
          Echo.icon('plus', 15) +
          '<span>新建剧场</span></button>' +
          '<button class="btn btn-ghost btn-small" type="button" id="duet-history-open">' +
          Echo.icon('history', 15) +
          '<span>历史记录</span></button>' +
          '<button class="btn btn-ghost btn-small" type="button" id="duet-export">' +
          Echo.icon('export', 15) +
          '<span>导出 Markdown</span></button>' +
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
      if (typeof ctx.setDuet === 'function') ctx.setDuet(null)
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
      '    <label class="field duet-topic-field">' +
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
      '    <div class="console-alert" id="duet-console-alert" hidden></div>' +
      '    <div class="console-actions">' +
      '      <button class="btn btn-primary btn-block" type="button" id="duet-start">' +
      Echo.icon('play', 16) +
      '<span>开始对谈</span></button>' +
      '      <button class="btn btn-danger-ghost btn-block" type="button" id="duet-stop" hidden>' +
      Echo.icon('stop', 15) +
      '提前结束</button>' +
      '    </div>' +
      '  </aside>' +
      '  <section class="theater">' +
      '    <div class="duet-stage" id="duet-stage"></div>' +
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
    const transcriptEl = element.querySelector('#duet-transcript')
    Echo.attachScrollLock(transcriptEl)
    const newTheaterButton = element.querySelector('#duet-new')
    const historyButton = element.querySelector('#duet-history-open')
    const exportButton = element.querySelector('#duet-export')

    const storedDuetDraft = readStoredDuetDraft()
    let hasStoredDuetDraft = Boolean(storedDuetDraft)
    let selectedA = allAgents[0] ? allAgents[0].id : ''
    let selectedB = allAgents.length > 1 ? allAgents[1].id : ''
    if (storedDuetDraft) {
      if (
        typeof storedDuetDraft.selectedA === 'string' &&
        findAgent(storedDuetDraft.selectedA)
      ) {
        selectedA = storedDuetDraft.selectedA
      }
      if (
        typeof storedDuetDraft.selectedB === 'string' &&
        findAgent(storedDuetDraft.selectedB)
      ) {
        selectedB = storedDuetDraft.selectedB
      }
      if (typeof storedDuetDraft.topic === 'string') {
        topicInput.value = storedDuetDraft.topic.slice(0, 200)
      }
      if (
        Number.isInteger(storedDuetDraft.durationMinutes) &&
        storedDuetDraft.durationMinutes >= 1 &&
        storedDuetDraft.durationMinutes <= 60
      ) {
        durationInput.value = String(storedDuetDraft.durationMinutes)
      }
      if (
        Number.isInteger(storedDuetDraft.intervalSeconds) &&
        storedDuetDraft.intervalSeconds >= 1 &&
        storedDuetDraft.intervalSeconds <= 120
      ) {
        intervalInput.value = String(storedDuetDraft.intervalSeconds)
      }
    }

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
    let historyOverlay = null
    let historyOverlayKeydown = null
    let historyPreviousFocus = null
    let historyOpening = false
    let exporting = false
    let newTheaterBusy = false
    let restoringTheater = false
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

    function readStoredDuetDraft() {
      try {
        const raw = window.localStorage.getItem(DUET_DRAFT_KEY)
        if (!raw) return null
        const value = JSON.parse(raw)
        return value &&
          typeof value === 'object' &&
          !Array.isArray(value)
          ? value
          : null
      } catch {
        return null
      }
    }

    function saveDuetDraft() {
      const payload = {
        selectedA,
        selectedB,
        topic: topicInput.value
      }
      const duration = Number(durationInput.value)
      const interval = Number(intervalInput.value)
      if (Number.isInteger(duration) && duration >= 1 && duration <= 60) {
        payload.durationMinutes = duration
      }
      if (Number.isInteger(interval) && interval >= 1 && interval <= 120) {
        payload.intervalSeconds = interval
      }
      try {
        window.localStorage.setItem(DUET_DRAFT_KEY, JSON.stringify(payload))
        hasStoredDuetDraft = true
      } catch {
        // 存储不可用时仍可正常编辑，只是重启后不保留输入。
      }
    }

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
      if (!historyViewing) {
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
        Boolean(starting) ||
        runStatus === 'running' ||
        newTheaterBusy ||
        restoringTheater ||
        viewDestroyed
      historyButton.innerHTML =
        Echo.icon('history', 15) + '<span>历史记录</span>'
    }

    function updateConsole() {
      const running = runStatus === 'running'
      const locked =
        running ||
        Boolean(starting) ||
        historyViewing ||
        newTheaterBusy ||
        restoringTheater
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
        historyViewing ||
        Boolean(starting) ||
        newTheaterBusy ||
        restoringTheater ||
        !hasKey ||
        !pairReady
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

      if (newTheaterButton) {
        newTheaterButton.disabled =
          Boolean(starting) ||
          runStatus === 'running' ||
          newTheaterBusy ||
          restoringTheater ||
          viewDestroyed
      }
      if (exportButton) {
        exportButton.disabled =
          Boolean(starting) ||
          runStatus === 'running' ||
          newTheaterBusy ||
          restoringTheater ||
          exporting ||
          viewDestroyed ||
          transcript.length === 0
      }
      updateHistoryButton()
      renderConsoleAlert()
    }

    function onConfigChanged() {
      consoleError = ''
      Echo.setFieldInvalid(durationInput, '')
      Echo.setFieldInvalid(intervalInput, '')
      saveDuetDraft()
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
      saveDuetDraft()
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

    /* -------------------------- 历史记录 -------------------------- */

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

    function escapeMarkdownInline(value) {
      return String(value == null ? '' : value)
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/([\\`*_\[\]])/g, '\\$1')
    }

    function currentDuetRecord() {
      if (historyViewing && historyThread) return historyThread
      if (!currentThreadId) return null
      return (
        Echo.historyStore
          .list()
          .find(
            (thread) =>
              thread.id === currentThreadId && thread.kind === 'duet'
          ) || null
      )
    }

    function latestDuetThread() {
      return (
        Echo.historyStore
          .list()
          .filter(
            (thread) =>
              thread.kind === 'duet' && Number(thread.messageCount) > 0
          )
          .sort((left, right) => {
            const leftTime = Date.parse(left.updatedAt)
            const rightTime = Date.parse(right.updatedAt)
            return (
              (Number.isFinite(rightTime) ? rightTime : 0) -
              (Number.isFinite(leftTime) ? leftTime : 0)
            )
          })[0] || null
      )
    }

    function snapshotDuetSession() {
      return {
        runStatus: runStatus === 'running' ? 'done' : runStatus,
        phase: runStatus === 'running' ? 'ended' : phase,
        runAgents: runAgents
          ? runAgents.map((agent) => (agent ? Object.assign({}, agent) : null))
          : null,
        transcript: transcript.slice(),
        currentSpeakerId,
        turnCount,
        runError,
        finishReason,
        remainingMs,
        consoleError,
        recordError,
        currentThreadId,
        historyViewing,
        historyThread: historyThread ? Object.assign({}, historyThread) : null,
        selectedA,
        selectedB,
        topic: topicInput.value,
        duration: durationInput.value,
        interval: intervalInput.value
      }
    }

    function applyDuetSession(snapshot) {
      if (!snapshot || typeof snapshot !== 'object') return false
      if (snapshot.historyViewing === true) {
        const viewingThread =
          snapshot.historyThread && typeof snapshot.historyThread === 'object'
            ? snapshot.historyThread
            : null
        if (
          !viewingThread ||
          !Echo.historyStore
            .list()
            .some(
              (thread) =>
                thread.kind === 'duet' && thread.id === viewingThread.id
            )
        ) {
          return false
        }
      }
      if (typeof snapshot.selectedA === 'string') selectedA = snapshot.selectedA
      if (typeof snapshot.selectedB === 'string') selectedB = snapshot.selectedB
      if (typeof snapshot.topic === 'string') {
        topicInput.value = snapshot.topic.slice(0, 200)
      }
      if (snapshot.duration != null) {
        durationInput.value = String(snapshot.duration)
      }
      if (snapshot.interval != null) {
        intervalInput.value = String(snapshot.interval)
      }
      refreshSelectOptions()
      saveDuetDraft()

      runAgents = Array.isArray(snapshot.runAgents)
        ? snapshot.runAgents.map((agent) =>
            agent ? Object.assign({}, agent) : null
          )
        : null
      transcript = Array.isArray(snapshot.transcript)
        ? snapshot.transcript.slice()
        : []
      draft = null
      currentSpeakerId =
        typeof snapshot.currentSpeakerId === 'string'
          ? snapshot.currentSpeakerId
          : null
      turnCount = Number.isInteger(snapshot.turnCount)
        ? Math.max(0, snapshot.turnCount)
        : transcript.length
      runError = typeof snapshot.runError === 'string' ? snapshot.runError : ''
      finishReason =
        typeof snapshot.finishReason === 'string'
          ? snapshot.finishReason
          : null
      remainingMs =
        typeof snapshot.remainingMs === 'number' &&
        Number.isFinite(snapshot.remainingMs)
          ? Math.max(0, snapshot.remainingMs)
          : 0
      consoleError =
        typeof snapshot.consoleError === 'string' ? snapshot.consoleError : ''
      recordError =
        typeof snapshot.recordError === 'string' ? snapshot.recordError : ''
      currentThreadId =
        typeof snapshot.currentThreadId === 'string'
          ? snapshot.currentThreadId
          : ''
      runStatus =
        snapshot.runStatus === 'done' || snapshot.runStatus === 'running'
          ? 'done'
          : 'idle'
      phase =
        typeof snapshot.phase === 'string'
          ? snapshot.phase
          : runStatus === 'done'
            ? 'ended'
            : 'idle'
      historyThread =
        snapshot.historyThread && typeof snapshot.historyThread === 'object'
          ? Object.assign({}, snapshot.historyThread)
          : null
      historyViewing =
        snapshot.historyViewing === true && Boolean(historyThread)
      if (historyViewing) {
        runStatus = 'done'
        phase = 'ended'
      }
      starting = false
      newTheaterBusy = false
      restoringTheater = false
      stopRequested = false
      renderStage()
      renderTranscript()
      updateConsole()
      scrollTranscriptToBottom()
      return true
    }

    function applyRestoredTheater(thread, messages) {
      if (!hasStoredDuetDraft) {
        const snapshots = Array.isArray(thread.agents) ? thread.agents : []
        const liveA = snapshots[0] ? findAgent(snapshots[0].id) : null
        const liveB = snapshots[1] ? findAgent(snapshots[1].id) : null
        if (liveA && liveB && liveA.id !== liveB.id) {
          selectedA = liveA.id
          selectedB = liveB.id
        }
        if (typeof thread.scenario === 'string') {
          topicInput.value = thread.scenario
        }
        if (Number.isInteger(thread.durationMinutes)) {
          durationInput.value = String(thread.durationMinutes)
        }
        if (Number.isInteger(thread.intervalSeconds)) {
          intervalInput.value = String(thread.intervalSeconds)
        }
      }
      refreshSelectOptions()
      saveDuetDraft()

      runAgents = resolveHistoryAgents(thread)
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
      currentThreadId = thread.id
      starting = false
      stopRequested = false
      historyViewing = true
      historyThread = thread
      restoringTheater = false
      renderStage()
      renderTranscript()
      updateConsole()
      scrollTranscriptToBottom()
    }

    async function restoreLastTheater() {
      if (viewDestroyed) return
      const thread = latestDuetThread()
      if (!thread) return
      const cached = Echo.historyStore.peekThread(thread.id)
      if (cached) {
        applyRestoredTheater(thread, cached)
        return
      }
      restoringTheater = true
      renderTranscript()
      updateConsole()
      let messages = null
      try {
        messages = await Echo.historyStore.getThread(thread.id)
      } catch (error) {
        if (!viewDestroyed) {
          Echo.toast(
            '读取上一次的剧场失败：' + Echo.errorMessage(error),
            'error'
          )
        }
      }
      if (viewDestroyed) return
      restoringTheater = false
      if (messages) {
        applyRestoredTheater(thread, messages)
      } else {
        renderStage()
        renderTranscript()
          updateConsole()
        scrollTranscriptToBottom()
      }
    }

    function duetExportTitle() {
      const id =
        historyViewing && historyThread ? historyThread.id : currentThreadId
      return '双人剧场' + Echo.historyStore.sequenceNumber('duet', id)
    }

    function buildDuetMarkdown(title) {
      const record = currentDuetRecord()
      const pair = runAgents || currentPair()
      const info = []
      const names = pair
        .map((agent) =>
          agent && agent.name ? escapeMarkdownInline(agent.name) : ''
        )
        .filter(Boolean)
      if (names.length) info.push('- 智能体：' + names.join(' × '))
      const scenario =
        record && typeof record.scenario === 'string'
          ? record.scenario.trim()
          : topicInput.value.trim()
      if (scenario) info.push('- 话题 / 场景：' + scenario)
      const duration =
        record && Number.isInteger(record.durationMinutes)
          ? record.durationMinutes
          : Number(durationInput.value)
      if (Number.isFinite(duration) && duration > 0) {
        info.push('- 对谈时长：' + duration + ' 分钟')
      }
      const interval =
        record && Number.isInteger(record.intervalSeconds)
          ? record.intervalSeconds
          : Number(intervalInput.value)
      if (Number.isFinite(interval) && interval > 0) {
        info.push('- 发言间隔：' + interval + ' 秒')
      }
      const parts = ['# ' + escapeMarkdownInline(title || '双人剧场')]
      if (info.length) parts.push('## 对谈信息\n\n' + info.join('\n'))
      if (transcript.length) {
        parts.push('## 对白')
        for (const message of transcript) {
          const agent =
            pair.find((item) => item && item.id === message.agentId) || pair[0]
          const name = escapeMarkdownInline(agent && agent.name) || '智能体'
          parts.push(name + '：' + Echo.normalizeAssistantText(message.content))
        }
      }
      return parts.join('\n\n') + '\n'
    }

    async function exportDuetMarkdown() {
      if (
        viewDestroyed ||
        starting ||
        runStatus === 'running' ||
        newTheaterBusy ||
        restoringTheater ||
        exporting ||
        !transcript.length
      ) {
        return
      }
      const confirmed = await Echo.confirm(
        '导出当前双人剧场的 Markdown？\n\n导出的文件会包含对谈信息和全部对白，请只保存到安全的位置。'
      )
      if (!confirmed || viewDestroyed) return
      exporting = true
      updateConsole()
      try {
        const title = duetExportTitle()
        const markdown = buildDuetMarkdown(title)
        const result = await window.echo.duet.exportMarkdown({
          title,
          markdown
        })
        if (!result || result.canceled) return
        if (!result.ok) {
          void Echo.notice(
            '导出失败：' + (result.error || '请稍后再试。'),
            'error'
          )
          return
        }
        Echo.toast('Markdown 已导出', 'success')
      } catch (error) {
        void Echo.notice('导出失败：' + Echo.errorMessage(error), 'error')
      } finally {
        exporting = false
        if (!viewDestroyed) updateConsole()
      }
    }

    async function startNewTheater(trigger) {
      if (
        viewDestroyed ||
        starting ||
        runStatus === 'running' ||
        historyOpening ||
        newTheaterBusy ||
        restoringTheater
      ) {
        return
      }
      newTheaterBusy = true
      if (trigger) trigger.disabled = true
      updateConsole()
      try {
        if (!historyViewing && currentThreadId && transcript.length) {
          await persistDuetProgress({})
          if (viewDestroyed) return
          if (recordError) {
            newTheaterBusy = false
            updateConsole()
            void Echo.notice(
              '当前对谈还没有保存成功，暂时不能新建剧场。',
              'error'
            )
            return
          }
        } else if (!historyViewing && currentThreadId) {
          await Echo.historyStore.whenIdle(currentThreadId)
          if (viewDestroyed) return
        }
      } catch (error) {
        newTheaterBusy = false
        updateConsole()
        if (!viewDestroyed) {
          void Echo.notice(
            '新建剧场失败：' + Echo.errorMessage(error),
            'error'
          )
        }
        return
      }

      if (viewDestroyed) return
      closeHistoryModal()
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
      runToken += 1
      finishedForToken = -1
      stopRequested = false
      runStatus = 'idle'
      phase = 'idle'
      runAgents = null
      transcript = []
      draft = null
      currentSpeakerId = null
      turnCount = 0
      runError = ''
      finishReason = null
      remainingMs = 0
      endAt = 0
      consoleError = ''
      recordError = ''
      currentThreadId = ''
      starting = false
      historyViewing = false
      historyThread = null
      newTheaterBusy = false
      renderStage()
      renderTranscript()
      updateConsole()
      scrollTranscriptToBottom()
      if (!viewDestroyed) {
        if (!startButton.disabled) startButton.focus()
        else topicInput.focus()
      }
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
        historyOpening ||
        newTheaterBusy ||
        restoringTheater
      ) {
        return
      }

      historyOpening = true
      try {
        await Echo.historyStore.refresh()
      } catch (error) {
        historyOpening = false
        Echo.toast('读取历史记录失败：' + Echo.errorMessage(error), 'error')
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
        '      <h2 id="duet-history-title">历史记录</h2>' +
        '    </div>' +
        '    <button class="icon-btn" type="button" data-history-close aria-label="关闭">' +
        Echo.icon('close') +
        '    </button>' +
        '  </header>' +
        '  <div class="modal-body history-body">' +
        body +
        '  </div>' +
        '  <footer class="modal-foot">' +
        //'    <p class="hint">历史记录只读回放，不会恢复计时器。</p>' +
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
          Echo.toast('打开历史记录失败：' + Echo.errorMessage(error), 'error')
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
          '删除历史记录「' +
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
          Echo.toast('删除历史记录失败：' + Echo.errorMessage(error), 'error')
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
      if (!thread || starting || runStatus === 'running' || restoringTheater) {
        return
      }
      closeHistoryModal()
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
            '历史记录保存失败：' + Echo.errorMessage(error) +
            '。请检查本机数据目录是否可写。'
          if (recordError === message) return
          recordError = message
          void Echo.notice(message, 'error')
        })
    }

    /* -------------------------- 对白区域 -------------------------- */

    function renderTranscript() {
      transcriptEl.classList.toggle(
        'is-scroll-locked',
        runStatus === 'running'
      )
      const pair = runAgents || currentPair()
      const hasContent = transcript.length > 0 || Boolean(draft)

      if (!hasContent) {
        let placeholder = ''
        if (restoringTheater) {
          placeholder = '正在载入上一次的剧场…'
        } else if (runStatus === 'running') {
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
          ? '<em class="typing-label">正在输入…</em>'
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
      const text = draft.text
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

      if (draft && draft.reveal) draft.reveal.cancel()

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
        let localReveal = null
        const draftState = { agentId: agent.id, text: '', reveal: null }
        localReveal = Echo.createTextReveal({
          onUpdate(text) {
            if (draft !== draftState) return
            draftState.text = text
            updateDraftBubble()
          }
        })
        draftState.reveal = localReveal
        draft = draftState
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
                localReveal.setTarget(
                  Echo.normalizeAssistantText(localText)
                )
              },
              onDone() {
                if (activeRequestId === requestId) activeRequestId = null
                localReveal.setTarget(
                  Echo.normalizeAssistantText(localText)
                )
                void localReveal.wait().then(() => {
                  resolve({ ok: true, text: localText })
                })
              },
              onError(error) {
                if (activeRequestId === requestId) activeRequestId = null
                localReveal.cancel()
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
          localReveal.cancel()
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
      if (
        runStatus === 'running' ||
        starting ||
        historyViewing ||
        newTheaterBusy ||
        restoringTheater
      ) {
        return
      }

      consoleError = ''
      recordError = ''
      Echo.setFieldInvalid(durationInput, '')
      Echo.setFieldInvalid(intervalInput, '')
      saveDuetDraft()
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
        void Echo.notice('创建历史记录失败：' + Echo.errorMessage(error), 'error')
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
    if (newTheaterButton) {
      newTheaterButton.addEventListener('click', () => {
        void startNewTheater(newTheaterButton)
      })
    }
    if (historyButton) {
      historyButton.addEventListener('click', () => {
        void openHistoryPicker()
      })
    }
    if (exportButton) {
      exportButton.addEventListener('click', () => {
        void exportDuetMarkdown()
      })
    }

    refreshSelectOptions()
    if (!applyDuetSession(ctx.duet)) {
      updateConsole()
      renderStage()
      renderTranscript()
      void restoreLastTheater()
    }

    return {
      element,
      mounted() {
        scrollTranscriptToBottom()
      },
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
        if (typeof ctx.setDuet === 'function') {
          ctx.setDuet(restoringTheater ? null : snapshotDuetSession())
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
