(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})
  Echo.views = Echo.views || {}

  const SAVE_DEBOUNCE_MS = 450
  const MAX_PRIOR_CHARS = 500000
  const MAX_OUTLINE_CHARS = 500000
  const MAX_SCENE_DIALOGUE_TURNS =
    (Echo.prompts && Echo.prompts.INSPIRATION_MAX_DIALOGUE_TURNS) || 8
  const MAX_EXTRA_TURNS =
    (Echo.prompts && Echo.prompts.INSPIRATION_MAX_EXTRA_TURNS) || 2
  const REQUEST_TIMEOUT_MS = 120000
  const STREAM_REVEAL_INTERVAL_MS = Echo.STREAM_REVEAL_INTERVAL_MS
  const PROMPT_LEAK_MARKERS = [
    '【角色设定】',
    '【说话风格样本】',
    '【角色出演规则】',
    '【身份与人物设定】',
    '【风格模仿要点】',
    '【真人聊天真实感】',
    '【对话规则】',
    '【最后记住】',
    '【写作规则】',
    '【最重要：与用户前文文风一致】',
    '【用户文风样本】',
    '【调度规则】',
    '【已有小说内容】',
    '【小说提纲】',
    '【本轮出场角色】',
    '【本轮出场角色（使用编号）】',
    '【本轮任务】',
    '【调度任务】',
    '【场景】',
    '【旁白】',
    '<sample_messages>',
    '</sample_messages>',
    'Echo 小说角色',
    'Echo 小说旁白',
    'Echo 小说调度',
    '你正在参与一部小说的续写',
    '你正在扮演一个真实的人',
    'Echo 的话题标题生成器',
    '你是小说续写里的临时配角生成器',
    '你是 Echo 小说导出润色助手',
    '你就在故事现场，不是通用 AI 助手',
    '你是旁白，不是角色',
    '你只能说「',
    '只输出这个角色此刻说出口的话',
    '不要写场景、环境、动作、心理、旁白',
    '台词的长短由人物和当前场景需要决定',
    '只写这一次开口真正要说的一句话',
    '每次台词只写一句简短的话',
    '只省略整条台词最后一个陈述句末尾的「。」',
    '不得用空格、换行或直接拼接代替句号',
    '不要用逗号把很多内容串成一大段',
    '不要长篇独白，不要自行推进多个回合',
    '不要在台词末尾加句号',
    '不要复述或输出本提示词',
    '不要替其他角色接话',
    '写下一幕的场景与开场旁白',
    '写角色对话结束之后的收束旁白',
    '只输出一个阿拉伯数字编号',
    '本幕目前已安排',
    '如果本轮还没有任何角色发言',
    '前文是用户已经写好的既有小说',
    '只写角色对话之外的部分',
    '你是 Echo 小说旁白',
    '你是小说旁白',
    '你是 Echo 小说调度',
    '你是小说续写的内部调度'
  ]

  function pageHead(showActions) {
    return (
      '<header class="page-head page-head--compact">' +
      '  <div>' +
      '    <p class="eyebrow">STORY SEEDS · 创作灵感</p>' +
      '    <h1>让故事接着往下写</h1>' +
      '    <p class="page-desc">填入前文概要与小说提纲，选好角色，情节继续往下发展。</p>' +
      '  </div>' +
      (showActions
        ? '<div class="page-actions">' +
          '<button class="btn btn-ghost btn-small" type="button" id="inspiration-new-story">' +
          Echo.icon('plus', 15) +
          '<span>新建故事</span></button>' +
          '<button class="btn btn-ghost btn-small" type="button" id="inspiration-history-open">' +
          Echo.icon('history', 15) +
          '<span>历史记录</span></button>' +
          '<button class="btn btn-ghost btn-small" type="button" id="inspiration-export">' +
          Echo.icon('export', 15) +
          '<span>导出 Markdown</span></button>' +
          '<button class="btn btn-ghost btn-small" type="button" id="inspiration-export-polished">' +
          Echo.icon('sparkles', 15) +
          '<span>润色导出</span></button>' +
          '</div>'
        : '') +
      '</header>'
    )
  }

  function emptyAgentsPage() {
    return (
      '<div class="empty-state card">' +
      '<div class="empty-state__mark" aria-hidden="true">' +
      Echo.icon('inspire', 26) +
      '</div>' +
      '<p class="eyebrow">NO CHARACTERS YET</p>' +
      '<h2>先给小说安排几个角色</h2>' +
      '<p>创作灵感需要智能体来扮演故事里的人物。请先去智能体库创建角色。</p>' +
      '<div class="empty-state__actions">' +
      '<button class="btn btn-primary" type="button" id="inspiration-empty-create">' +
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

  function roleBlurb(agent) {
    const text = String((agent && agent.personality) || '')
      .replace(/\s+/g, ' ')
      .trim()
    return Echo.truncate(text, 42)
  }

  function castOptionMarkup(agent, selected, disabled) {
    const name = agent.name || '未命名角色'
    return (
      '<label class="story-cast' +
      (selected ? ' is-selected' : '') +
      '" data-cast-row="' +
      Echo.escapeHtml(agent.id) +
      '">' +
      '<input class="story-cast__check" type="checkbox" data-cast-id="' +
      Echo.escapeHtml(agent.id) +
      '"' +
      (selected ? ' checked' : '') +
      (disabled ? ' disabled' : '') +
      ' aria-label="选择角色：' +
      Echo.escapeHtml(name) +
      '">' +
      Echo.avatarMarkup(agent, 'sm') +
      '<span class="story-cast__copy">' +
      '<span class="story-cast__name">' +
      Echo.escapeHtml(name) +
      '</span>' +
      '<span class="story-cast__desc">' +
      Echo.escapeHtml(roleBlurb(agent)) +
      '</span>' +
      '</span>' +
      '</label>'
    )
  }

  function snapshotOfAgent(agent) {
    return {
      id: agent.id,
      name: agent.name || '未命名角色',
      avatarEmoji: String(agent.avatarEmoji || ''),
      avatarColor: agent.avatarColor || '#C8553D'
    }
  }

  function extraAvatarColor(name) {
    const palette = ['#8B7A68', '#7E7C8D', '#7B856F', '#8A7166', '#6F7F80']
    let hash = 0
    for (const char of String(name || '')) {
      hash = (hash * 31 + (char.codePointAt(0) || 0)) >>> 0
    }
    return palette[hash % palette.length]
  }

  function normalizeExtraCastName(value, cast) {
    let name = String(value == null ? '' : value)
      .trim()
      .replace(/\s+/g, ' ')
    name = name
      .replace(/^["'“”‘’「」『』]+|["'“”‘’「」『』]+$/g, '')
      .replace(/[。.!！?？,，;；:：]+$/g, '')
      .trim()
    if (!name) return ''
    if (Array.from(name).length > 20) return ''
    if (/[\r\n“”「」『』【】]/.test(name)) return ''
    if (stripPromptLeak(name) !== name) return ''
    if (
      (Array.isArray(cast) ? cast : []).some(
        (agent) => agent && String(agent.name || '').trim() === name
      )
    ) {
      return ''
    }
    return name
  }

  function normalizeNovelProse(value) {
    return String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .split(/\n\s*\n/)
      .map((part) =>
        part
          .replace(/[ \t]+/g, ' ')
          .replace(/\n+/g, ' ')
          .trim()
      )
      .filter(Boolean)
      .join('\n\n')
  }

  function stripPromptLeak(value) {
    const text = String(value == null ? '' : value)
    let cut = -1
    for (const marker of PROMPT_LEAK_MARKERS) {
      const index = text.indexOf(marker)
      if (index !== -1 && (cut === -1 || index < cut)) cut = index
    }
    return cut === -1 ? text : text.slice(0, cut)
  }

  function normalizeGeneratedText(type, value, options) {
    let clean = stripPromptLeak(value)
    if (type === 'dialogue') {
      if (options && options.limitDialogue) {
        clean = Echo.limitAssistantToOneSentence(clean)
      }
      return Echo.normalizeAssistantText(clean)
    }
    return normalizeNovelProse(clean)
  }

  function escapeMarkdownInline(value) {
    const text = String(value == null ? '' : value)
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/([\\`*_\[\]])/g, '\\$1')
    return text || '角色'
  }

  function normalizePolishMode(value) {
    const mode = String(value == null ? '' : value)
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, '')
    if (!mode) return 'spoken'
    if (
      [
        'thought',
        'inner',
        'innerthought',
        'think',
        'thinking',
        'mental',
        'mind',
        'heart',
        '心想',
        '心里想',
        '心里',
        '心中想',
        '内心',
        '心理',
        '暗想',
        '默想',
        '心声',
        '内心独白'
      ].includes(mode)
    ) {
      return 'thought'
    }
    if (
      [
        'self',
        'selftalk',
        'solo',
        'soliloquy',
        'monologue',
        '自言自语',
        '独白',
        '自语',
        '嘀咕'
      ].includes(mode)
    ) {
      return 'self'
    }
    return 'spoken'
  }

  function polishConnectorMentionsActor(text, name) {
    const connector = String(text == null ? '' : text)
    const actorName = String(name == null ? '' : name)
    if (!connector || !actorName) return false
    if (connector.includes(actorName)) return true
    if (connector.startsWith('其他') || connector.startsWith('他人')) {
      return false
    }
    return /^(?:他们|她们|他|她)/.test(connector)
  }

  function normalizePolishConnector(value, actorName) {
    const name = String(actorName == null ? '' : actorName).trim()
    if (!name) return ''
    let text = String(value == null ? '' : value).trim()
    if (!text) return ''
    text = text.replace(/\s+/g, ' ')
    text = text
      .replace(/^["'“”‘’「」『』]+|["'“”‘’「」『』]+$/g, '')
      .trim()
    text = text.replace(/[。.!！?？,，;；:：…]+$/g, '').trim()
    if (!text || text.length > 48) return ''
    if (/[\r\n]/.test(text)) return ''
    if (/[“”「」『』【】]/.test(text)) return ''
    if (/[。！？!?；;]/.test(text)) return ''
    if (/[：:]/.test(text)) return ''
    if (!polishConnectorMentionsActor(text, name)) return ''
    if (stripPromptLeak(text) !== text) return ''
    return text
  }

  function quoteNovelDialogue(value) {
    let text = String(value == null ? '' : value).trim()
    if (!text) return ''
    if (
      (text.startsWith('“') && text.endsWith('”')) ||
      (text.startsWith('「') && text.endsWith('」'))
    ) {
      return text
    }
    if (!/[。！？!?…]$/.test(text)) text += '。'
    return '“' + text + '”'
  }

  function formatPolishedDialogue(content, actorName, rawEntry) {
    const name = String(actorName == null ? '' : actorName).trim() || '角色'
    const quoted = quoteNovelDialogue(content)
    if (!quoted) return ''
    let mode = 'spoken'
    let rawConnector = ''
    if (typeof rawEntry === 'string') {
      rawConnector = rawEntry
    } else if (rawEntry && typeof rawEntry === 'object') {
      mode = normalizePolishMode(rawEntry.mode)
      rawConnector =
        typeof rawEntry.connector === 'string' ? rawEntry.connector : ''
    }
    const fallback =
      mode === 'thought'
        ? name + '心想'
        : mode === 'self'
          ? name + '自言自语道'
          : name + '说'
    const connector = normalizePolishConnector(rawConnector, name) || fallback
    return mode === 'thought'
      ? connector + '：' + quoted
      : quoted + connector + '。'
  }

  function extractJsonValue(value) {
    const raw = String(value == null ? '' : value).trim()
    if (!raw) return null
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
    const text = fenced ? fenced[1].trim() : raw
    try {
      return JSON.parse(text)
    } catch {
      // 模型偶尔会在 JSON 前后附加说明，下面再尝试截取解析。
    }
    const objectStart = text.indexOf('{')
    const objectEnd = text.lastIndexOf('}')
    if (objectStart !== -1 && objectEnd > objectStart) {
      try {
        return JSON.parse(text.slice(objectStart, objectEnd + 1))
      } catch {
        // 继续尝试数组格式。
      }
    }
    const arrayStart = text.indexOf('[')
    const arrayEnd = text.lastIndexOf(']')
    if (arrayStart !== -1 && arrayEnd > arrayStart) {
      try {
        return JSON.parse(text.slice(arrayStart, arrayEnd + 1))
      } catch {
        return null
      }
    }
    return null
  }

  function parsePolishConnectorMap(value, dialogueCount) {
    const connectors = new Map()
    const count =
      Number.isInteger(dialogueCount) && dialogueCount > 0
        ? dialogueCount
        : 0
    if (!count) return connectors
    const parsed = extractJsonValue(value)
    if (!parsed || typeof parsed !== 'object') return connectors
    const addEntry = (index, item) => {
      if (typeof item === 'string') {
        connectors.set(index, { mode: 'spoken', connector: item })
        return
      }
      if (
        item &&
        typeof item === 'object' &&
        typeof item.connector === 'string'
      ) {
        connectors.set(index, {
          mode: normalizePolishMode(item.mode),
          connector: item.connector
        })
      }
    }
    if (Array.isArray(parsed)) {
      for (let index = 0; index < Math.min(count, parsed.length); index += 1) {
        addEntry(index + 1, parsed[index])
      }
      return connectors
    }
    for (let index = 1; index <= count; index += 1) {
      const key = String(index)
      if (!Object.prototype.hasOwnProperty.call(parsed, key)) continue
      addEntry(index, parsed[key])
    }
    return connectors
  }

  function normalizeInitialSegments(value) {
    if (!Array.isArray(value)) return []
    const result = []
    for (const item of value) {
      if (!item || typeof item !== 'object') continue
      const type = String(item.type || '')
      if (type !== 'scene' && type !== 'narration' && type !== 'dialogue') {
        continue
      }
      const rawContent = typeof item.content === 'string' ? item.content.trim() : ''
      if (!rawContent) continue
      const content = normalizeGeneratedText(type, rawContent)
      if (!content) continue
      const segment = {
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : Echo.createId('story'),
        type,
        content,
        createdAt:
          typeof item.createdAt === 'string' && item.createdAt
            ? item.createdAt
            : new Date().toISOString()
      }
      if (type === 'dialogue') {
        const snapshot =
          item.agent && typeof item.agent === 'object' ? item.agent : {}
        const agentId = String(item.agentId || snapshot.id || '').trim()
        if (!agentId) continue
        segment.agentId = agentId
        segment.agent = {
          id: agentId,
          name: String(snapshot.name || '已删除的角色'),
          avatarEmoji: String(snapshot.avatarEmoji || ''),
          avatarColor: /^#[0-9a-fA-F]{6}$/.test(String(snapshot.avatarColor || ''))
            ? snapshot.avatarColor
            : '#C8553D'
        }
      }
      result.push(segment)
    }
    return result
  }

  function storyActorFor(segment, activeAgents) {
    const live = activeAgents.find((agent) => agent.id === segment.agentId)
    if (live) return live
    if (segment.agent) {
      return {
        name: segment.agent.name || '已删除的角色',
        avatarEmoji: segment.agent.avatarEmoji || '',
        avatarColor: segment.agent.avatarColor || '#C8553D',
        avatarDataUrl: null
      }
    }
    return {
      name: '已删除的角色',
      avatarEmoji: '',
      avatarColor: '#8A7A68',
      avatarDataUrl: null
    }
  }

  function proseParagraphs(value) {
    return String(value == null ? '' : value)
      .split(/\n\s*\n+/)
      .map((part) => part.trim())
      .filter(Boolean)
  }

  function storyProseMarkup(value) {
    return proseParagraphs(value)
      .map(
        (part) =>
          '<p class="story-paragraph">' + Echo.escapeHtml(part) + '</p>'
      )
      .join('')
  }

  function streamingParagraphMarkup(value) {
    return (
      '<p class="story-paragraph" data-streaming-paragraph>' +
      (value ? Echo.escapeHtml(value) : typingDots()) +
      '</p>'
    )
  }

  function updateStreamingProse(container, value) {
    const paragraphs = proseParagraphs(value)
    const nodes = Array.from(
      container.querySelectorAll('[data-streaming-paragraph]')
    )
    if (!paragraphs.length) {
      if (nodes.length) {
        nodes[0].innerHTML = typingDots()
        for (let i = nodes.length - 1; i > 0; i -= 1) nodes[i].remove()
      } else {
        container.innerHTML = streamingParagraphMarkup('')
      }
      return
    }
    while (nodes.length > paragraphs.length) nodes.pop().remove()
    while (nodes.length < paragraphs.length) {
      const paragraph = document.createElement('p')
      paragraph.className = 'story-paragraph'
      paragraph.setAttribute('data-streaming-paragraph', '')
      container.appendChild(paragraph)
      nodes.push(paragraph)
    }
    paragraphs.forEach((part, index) => {
      if (nodes[index].textContent !== part) {
        nodes[index].textContent = part
      }
    })
  }

  function storySegmentMarkup(segment, activeAgents) {
    const id = Echo.escapeHtml(segment.id)
    if (segment.type === 'dialogue') {
      const agent = storyActorFor(segment, activeAgents)
      return (
        '<div class="msg msg--assistant story-dialogue" data-story-id="' +
        id +
        '" data-story-type="dialogue" data-agent-id="' +
        Echo.escapeHtml(segment.agentId) +
        '">' +
        Echo.avatarMarkup(agent, 'sm') +
        '<div class="msg__body">' +
        '<div class="msg__meta"><span>' +
        Echo.escapeHtml(agent.name || '未命名角色') +
        '</span></div>' +
        '<div class="bubble">' +
        Echo.escapeHtml(segment.content) +
        '</div>' +
        '</div>' +
        '</div>'
      )
    }
    return (
      '<section class="story-block story-block--' +
      segment.type +
      '" data-story-id="' +
      id +
      '" data-story-type="' +
      segment.type +
      '">' +
      '<div class="story-prose story-prose--paragraphs">' +
      storyProseMarkup(segment.content) +
      '</div>' +
      '</section>'
    )
  }

  function storyDividerMarkup() {
    return (
      '<div class="story-divider" aria-hidden="true">' +
      '<span class="story-divider__mark"></span>' +
      '</div>'
    )
  }

  function storyRoundRanges(list) {
    const items = Array.isArray(list) ? list : []
    const rounds = []
    let current = null
    items.forEach((segment, index) => {
      if (
        !current ||
        (segment.type === 'scene' && current.segments.length > 0)
      ) {
        current = { start: index, end: index + 1, segments: [] }
        rounds.push(current)
      }
      current.segments.push(segment)
      current.end = index + 1
    })
    return rounds
  }

  Echo.views.inspiration = function (ctx) {
    const element = document.createElement('div')
    element.className = 'page page--inspiration'

    const activeAgents = ctx.agents.slice()
    const castOrder = new Map(
      activeAgents.map((agent, index) => [agent.id, index])
    )
    const initial =
      ctx.inspiration && typeof ctx.inspiration === 'object'
        ? ctx.inspiration
        : {}
    let pendingNewStory = initial.pendingNew === true
    let priorText = typeof initial.priorText === 'string' ? initial.priorText : ''
    let outline = typeof initial.outline === 'string' ? initial.outline : ''
    let allowExtraCast = initial.allowExtraCast === true
    let segments = normalizeInitialSegments(initial.segments)
    const activeIds = new Set(activeAgents.map((agent) => agent.id))
    const rawCastIds = Array.isArray(initial.castIds) ? initial.castIds : []
    const castIds = []
    for (const id of rawCastIds) {
      const text = typeof id === 'string' ? id.trim() : ''
      if (text && activeIds.has(text) && !castIds.includes(text)) castIds.push(text)
    }
    castIds.sort(
      (a, b) =>
        (castOrder.get(a) ?? Number.MAX_SAFE_INTEGER) -
        (castOrder.get(b) ?? Number.MAX_SAFE_INTEGER)
    )
    const castPruned = castIds.length !== rawCastIds.length
    const initialHistoryId =
      typeof initial.historyId === 'string' ? initial.historyId.trim() : ''
    const hasInspirationHistory = Echo.historyStore
      .list()
      .some((thread) => thread.kind === 'inspiration')
    let historyId = ''
    if (!pendingNewStory && initialHistoryId) {
      const exists = Echo.historyStore
        .list()
        .some(
          (thread) =>
            thread.kind === 'inspiration' && thread.id === initialHistoryId
        )
      if (exists) historyId = initialHistoryId
    }
    const historyIdPruned =
      !pendingNewStory && Boolean(initialHistoryId) && !historyId

    const hasAnyContent =
      Boolean(priorText.trim()) || Boolean(outline.trim()) || segments.length > 0
    if (!activeAgents.length && !hasAnyContent && !hasInspirationHistory) {
      element.classList.add('page--empty')
      element.innerHTML = pageHead(false) + emptyAgentsPage()
      const createButton = element.querySelector('#inspiration-empty-create')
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
      '<div class="inspiration-layout panel">' +
      '  <aside class="inspiration-console">' +
      '    <div class="console-head">' +
      '      <p class="eyebrow">SOURCE</p>' +
      '      <h2>故事起点</h2>' +
      '    </div>' +
      '    <div class="inspiration-console__body">' +
      '      <div class="field story-prior-field" id="inspiration-prior-field">' +
      '        <div class="field__head">' +
      '          <span class="field-label">前文概要</span>' +
      '        </div>' +
      '        <button class="story-pick-card" type="button" id="inspiration-prior-trigger" aria-label="编辑前文概要">' +
      '          <span class="story-pick-card__label">' +
      Echo.icon('edit', 15) +
      '编辑前文概要</span>' +
      '          <span class="story-pick-card__text" id="inspiration-prior-preview"></span>' +
      '        </button>' +
      '        <span class="field-error" hidden></span>' +
      '      </div>' +
      '      <div class="field story-outline-field" id="inspiration-outline-field">' +
      '        <div class="field__head">' +
      '          <span class="field-label">小说提纲（可选）</span>' +
      '        </div>' +
      '        <button class="story-pick-card" type="button" id="inspiration-outline-trigger" aria-label="编辑小说提纲">' +
      '          <span class="story-pick-card__label">' +
      Echo.icon('edit', 15) +
      '编辑小说提纲</span>' +
      '          <span class="story-pick-card__text" id="inspiration-outline-preview"></span>' +
      '        </button>' +
      '      </div>' +
      '      <div class="field story-cast-field" id="inspiration-cast-field">' +
      '        <div class="field__head">' +
      '          <span class="field-label" id="inspiration-cast-label">登场角色</span>' +
      '        </div>' +
      '        <button class="story-pick-card" type="button" id="inspiration-cast-trigger" aria-label="选择登场角色">' +
      '          <span class="story-pick-card__label">' +
      Echo.icon('agents', 15) +
      '选择登场角色</span>' +
      '          <span class="story-pick-card__chips" id="inspiration-cast-preview"></span>' +
      '        </button>' +
      '        <span class="field-error" hidden></span>' +
      '      </div>' +
      '    </div>' +
      '    <div class="console-alert" id="inspiration-console-alert" hidden></div>' +
      '    <div class="console-actions">' +
      '      <button class="btn btn-primary btn-block" type="button" id="inspiration-generate">' +
      Echo.icon('sparkles', 16) +
      '<span>续写下一幕</span></button>' +
      '      <button class="btn btn-danger-ghost btn-block" type="button" id="inspiration-stop" hidden>' +
      Echo.icon('stop', 15) +
      '停止续写</button>' +
      '    </div>' +
      '  </aside>' +
      '  <section class="inspiration-stage" aria-label="小说续写">' +
      '    <div class="inspiration-stage__head">' +
      '      <div>' +
      '        <p class="eyebrow">MANUSCRIPT</p>' +
      '        <h2>续写现场</h2>' +
      '      </div>' +
      '    </div>' +
      '    <div class="story-scroll" id="inspiration-story-scroll" tabindex="0">' +
      '      <div class="story-empty" id="inspiration-story-empty">' +
      '        <div class="story-empty__mark" aria-hidden="true">' +
      Echo.icon('inspire', 26) +
      '</div>' +
      '        <p class="eyebrow">A QUIET PAGE</p>' +
      '        <h3>这里展示续写内容</h3>' +
      '        <p>配置好所有内容之后，点击「续写下一幕」开始。</p>' +
      '      </div>' +
      '      <div class="story-generated" id="inspiration-story-generated"></div>' +
      '      <div class="story-streaming" id="inspiration-pending" hidden></div>' +
      '    </div>' +
      '  </section>' +
      '</div>'

    const priorField = element.querySelector('#inspiration-prior-field')
    const priorTrigger = element.querySelector('#inspiration-prior-trigger')
    const priorPreview = element.querySelector('#inspiration-prior-preview')
    const priorError = priorField.querySelector('.field-error')
    const outlineTrigger = element.querySelector('#inspiration-outline-trigger')
    const outlinePreview = element.querySelector('#inspiration-outline-preview')
    const castField = element.querySelector('#inspiration-cast-field')
    const castTrigger = element.querySelector('#inspiration-cast-trigger')
    const castPreview = element.querySelector('#inspiration-cast-preview')
    const castError = castField.querySelector('.field-error')
    const generateButton = element.querySelector('#inspiration-generate')
    const stopButton = element.querySelector('#inspiration-stop')
    const newStoryButton = element.querySelector('#inspiration-new-story')
    const exportButton = element.querySelector('#inspiration-export')
    const polishedExportButton = element.querySelector(
      '#inspiration-export-polished'
    )
    const historyButton = element.querySelector('#inspiration-history-open')
    const consoleAlert = element.querySelector('#inspiration-console-alert')
    const storyScroll = element.querySelector('#inspiration-story-scroll')
    const storyEmpty = element.querySelector('#inspiration-story-empty')
    const storyGenerated = element.querySelector('#inspiration-story-generated')
    const storyPending = element.querySelector('#inspiration-pending')
    Echo.attachScrollLock(storyScroll)

    let busy = false
    let pending = null
    let generation = null
    let destroyed = false
    let saveTimer = null
    let dirty = false
    let saveChain = Promise.resolve()
    let saveFailureShown = false
    let historySaveFailureShown = false
    let historyOverlay = null
    let historyOverlayKeydown = null
    let historyPreviousFocus = null
    let historyOpening = false
    let exporting = false
    let exportRun = null
    let ensureHistoryPromise = null
    let priorOverlay = null
    let priorOverlayKeydown = null
    let priorPreviousFocus = null
    let priorModalInput = null
    let outlineOverlay = null
    let outlineOverlayKeydown = null
    let outlinePreviousFocus = null
    let outlineModalInput = null
    let castOverlay = null
    let castOverlayKeydown = null
    let castPreviousFocus = null
    let castModalList = null
    let castModalField = null
    let castModalError = null
    let castModalAllowExtra = null

    function hasDraftContent() {
      return (
        Boolean(priorText.trim()) ||
        Boolean(outline.trim()) ||
        segments.length > 0 ||
        castIds.length > 0
      )
    }

    function sortCastIds() {
      castIds.sort(
        (a, b) =>
          (castOrder.get(a) ?? Number.MAX_SAFE_INTEGER) -
          (castOrder.get(b) ?? Number.MAX_SAFE_INTEGER)
      )
    }

    function selectedCast() {
      return castIds
        .map((id) => activeAgents.find((agent) => agent.id === id))
        .filter(Boolean)
    }

    function snapshotSegments() {
      return segments.map((segment) => {
        const copy = {
          id: segment.id,
          type: segment.type,
          content: segment.content,
          createdAt: segment.createdAt
        }
        if (segment.agentId) copy.agentId = segment.agentId
        if (segment.agent) copy.agent = { ...segment.agent }
        return copy
      })
    }

    function snapshotDraft() {
      return {
        version: 1,
        historyId,
        priorText,
        outline,
        castIds: castIds.slice(),
        allowExtraCast,
        segments: snapshotSegments()
      }
    }

    function snapshotHistory() {
      return {
        kind: 'inspiration',
        priorText,
        outline,
        castIds: castIds.slice(),
        allowExtraCast,
        messages: snapshotSegments()
      }
    }

    function syncContextDraft() {
      if (typeof ctx.setInspiration === 'function') {
        ctx.setInspiration(
          Object.assign(snapshotDraft(), {
            pendingNew: pendingNewStory
          })
        )
      }
    }

    function scrollStoryToBottom() {
      if (!storyScroll) return
      storyScroll.scrollTop = storyScroll.scrollHeight
      window.requestAnimationFrame(() => {
        if (destroyed) return
        storyScroll.scrollTop = storyScroll.scrollHeight
      })
    }

    function updateStoryVisibility() {
      storyEmpty.hidden = busy || Boolean(pending) || segments.length > 0
    }

    function updateRegenerateButtons() {
      const unavailable =
        busy ||
        exporting ||
        destroyed ||
        !ctx.settings ||
        !ctx.settings.hasApiKey ||
        !activeAgents.length
      storyGenerated
        .querySelectorAll('[data-story-regenerate]')
        .forEach((button) => {
          button.disabled = unavailable
          button.hidden = unavailable
          const actions = button.closest('.story-round__actions')
          if (actions) actions.hidden = unavailable
        })
    }

    function renderGenerated() {
      const rounds = storyRoundRanges(segments)
      const lastRoundIndex = rounds.length - 1
      storyGenerated.innerHTML = rounds
        .map((round, index) => {
          return (
            (index > 0 ? storyDividerMarkup() : '') +
            '<div class="story-round" data-story-round="' +
            index +
            '">' +
            round.segments
              .map((segment) => storySegmentMarkup(segment, activeAgents))
              .join('') +
            (index === lastRoundIndex
              ? '<div class="story-round__actions">' +
                '<button class="btn btn-ghost btn-small story-regenerate" type="button" data-story-regenerate="' +
                index +
                '" aria-label="重新生成续写第 ' +
                (index + 1) +
                ' 幕">' +
                Echo.icon('refresh', 14) +
                '<span>重新生成续写</span>' +
                '</button>' +
                '</div>'
              : '') +
            '</div>'
          )
        })
        .join('')
      updateStoryVisibility()
      updateRegenerateButtons()
    }

    function pendingMarkup() {
      const text = pending.text || ''
      if (pending.type === 'dialogue') {
        const actor = pending.agent || {
          name: '角色',
          avatarEmoji: '',
          avatarColor: '#8A7A68',
          avatarDataUrl: null
        }
        return (
          '<div class="msg msg--assistant story-dialogue msg--streaming">' +
          Echo.avatarMarkup(actor, 'sm') +
          '<div class="msg__body">' +
          '<div class="msg__meta"><span>' +
          Echo.escapeHtml(actor.name || '未命名角色') +
          '</span><em class="typing-label">正在输入…</em></div>' +
          '<div class="bubble bubble--stream" data-streaming-bubble>' +
          (text ? Echo.escapeHtml(text) : typingDots()) +
          '</div>' +
          '</div>' +
          '</div>'
        )
      }
      const paragraphs = proseParagraphs(text)
      const pendingDivider =
        pending.type === 'scene' && segments.length > 0
          ? storyDividerMarkup()
          : ''
      return (
        pendingDivider +
        '<section class="story-block story-block--' +
        pending.type +
        ' msg--streaming">' +
        '<div class="story-prose story-prose--paragraphs" data-streaming-bubble>' +
        (paragraphs.length
          ? paragraphs.map((part) => streamingParagraphMarkup(part)).join('')
          : streamingParagraphMarkup('')) +
        '</div>' +
        '</section>'
      )
    }

    function renderPending() {
      if (!pending) {
        storyPending.hidden = true
        storyPending.innerHTML = ''
        updateStoryVisibility()
        return
      }
      storyPending.hidden = false
      storyPending.innerHTML = pendingMarkup()
      updateStoryVisibility()
      scrollStoryToBottom()
    }

    function updatePendingText() {
      if (!pending) return
      const bubble = storyPending.querySelector('[data-streaming-bubble]')
      if (!bubble) {
        renderPending()
        return
      }
      if (pending.type === 'dialogue') {
        if (pending.text) bubble.textContent = pending.text
        else bubble.innerHTML = typingDots()
      } else {
        updateStreamingProse(bubble, pending.text)
      }
      scrollStoryToBottom()
    }

    function cancelPendingReveal(state) {
      const reveal = state && state.reveal
      if (!reveal) return
      reveal.cancelled = true
      if (reveal.timer) {
        window.clearTimeout(reveal.timer)
        reveal.timer = 0
      }
      const waiters = reveal.waiters.splice(0)
      for (const resolve of waiters) resolve()
    }

    function settlePendingReveal(state) {
      const reveal = state && state.reveal
      if (!reveal || reveal.cancelled || !reveal.apiDone) return
      if (reveal.shownCount < reveal.targetChars.length) return
      const waiters = reveal.waiters.splice(0)
      for (const resolve of waiters) resolve()
    }

    function schedulePendingReveal(state) {
      const reveal = state && state.reveal
      if (!reveal || reveal.cancelled || destroyed) return
      if (pending !== state) return
      if (reveal.timer) return
      if (reveal.shownCount >= reveal.targetChars.length) {
        settlePendingReveal(state)
        return
      }
      reveal.timer = window.setTimeout(() => {
        reveal.timer = 0
        if (destroyed || pending !== state || reveal.cancelled) {
          cancelPendingReveal(state)
          return
        }
        reveal.shownCount += 1
        state.text = reveal.targetChars
          .slice(0, reveal.shownCount)
          .join('')
        updatePendingText()
        if (reveal.shownCount < reveal.targetChars.length) {
          schedulePendingReveal(state)
        } else {
          settlePendingReveal(state)
        }
      }, STREAM_REVEAL_INTERVAL_MS)
    }

    function applyPendingTarget(state, target) {
      const reveal = state && state.reveal
      if (!reveal || reveal.cancelled) return
      const targetChars = Array.from(String(target || ''))
      const shownChars = Array.from(state.text || '')
      let common = 0
      while (
        common < shownChars.length &&
        common < targetChars.length &&
        shownChars[common] === targetChars[common]
      ) {
        common += 1
      }
      if (common < shownChars.length) {
        reveal.shownCount = common
        state.text = targetChars.slice(0, common).join('')
        if (pending === state) updatePendingText()
      }
      reveal.targetChars = targetChars
      if (reveal.shownCount > reveal.targetChars.length) {
        reveal.shownCount = reveal.targetChars.length
        state.text = reveal.targetChars.join('')
        if (pending === state) updatePendingText()
      }
      if (reveal.shownCount < reveal.targetChars.length) {
        schedulePendingReveal(state)
      } else {
        settlePendingReveal(state)
      }
    }

    function waitForPendingReveal(state) {
      const reveal = state && state.reveal
      if (!reveal) return Promise.resolve()
      if (
        reveal.cancelled ||
        reveal.shownCount >= reveal.targetChars.length
      ) {
        return Promise.resolve()
      }
      return new Promise((resolve) => {
        reveal.waiters.push(resolve)
      })
    }

    function clearPendingBlock(state) {
      cancelPendingReveal(state)
      if (pending === state) pending = null
      if (!destroyed) renderPending()
    }

    function renderPriorSummary() {
      const text = priorText.replace(/\s+/g, ' ').trim()
      if (!text) {
        priorPreview.textContent = '尚未填写前文概要。点击打开窗口输入。'
        priorPreview.classList.add('is-empty')
        return
      }
      priorPreview.classList.remove('is-empty')
      priorPreview.textContent =
        text.length > 180 ? text.slice(0, 179) + '…' : text
    }

    function renderOutlineSummary() {
      const text = outline.replace(/\s+/g, ' ').trim()
      if (!text) {
        outlinePreview.textContent = '尚未填写小说提纲。点击打开窗口输入。'
        outlinePreview.classList.add('is-empty')
        return
      }
      outlinePreview.classList.remove('is-empty')
      outlinePreview.textContent =
        text.length > 180 ? text.slice(0, 179) + '…' : text
    }

    function renderCastSummary() {
      const cast = selectedCast()
      if (!activeAgents.length) {
        castPreview.innerHTML =
          '<span class="story-pick-card__empty">智能体库还没有角色。</span>'
        return
      }
      if (!cast.length) {
        castPreview.innerHTML =
          '<span class="story-pick-card__empty">尚未选择角色。点击打开窗口多选。</span>'
        return
      }
      castPreview.innerHTML = cast
        .map(
          (agent) =>
            '<span class="story-cast-chip" data-cast-id="' +
            Echo.escapeHtml(agent.id) +
            '">' +
            Echo.avatarMarkup(agent, 'xs') +
            '<span>' +
            Echo.escapeHtml(agent.name || '未命名角色') +
            '</span></span>'
        )
        .join('')
    }

    function syncCastSelection() {
      if (castModalList) {
        castModalList.querySelectorAll('.story-cast').forEach((row) => {
          const id = row.getAttribute('data-cast-row')
          const selected = castIds.includes(id)
          row.classList.toggle('is-selected', selected)
          const checkbox = row.querySelector('.story-cast__check')
          if (checkbox) {
            checkbox.checked = selected
            checkbox.disabled = busy || destroyed
          }
        })
      }
      renderCastSummary()
    }

    function setPriorInvalid(message) {
      Echo.setFieldInvalid(priorTrigger, message)
      if (priorModalInput) Echo.setFieldInvalid(priorModalInput, message)
    }

    function setCastInvalid(message) {
      castField.classList.toggle('is-invalid', Boolean(message))
      if (message) castTrigger.setAttribute('aria-invalid', 'true')
      else castTrigger.removeAttribute('aria-invalid')
      castError.textContent = message || ''
      castError.hidden = !message
      if (castModalField) {
        castModalField.classList.toggle('is-invalid', Boolean(message))
      }
      if (castModalError) {
        castModalError.textContent = message || ''
        castModalError.hidden = !message
      }
    }

    function renderConsoleAlert() {
      const parts = []
      if (!ctx.settings.hasApiKey) {
        parts.push(
          '<div class="inline-banner inline-banner--warn">' +
            Echo.icon('key', 16) +
            '<span>还没有配置 DeepSeek API Key，暂时不能续写。</span>' +
            '<button class="text-btn" type="button" data-inspiration-action="settings">去设置</button>' +
            '</div>'
        )
      }
      if (!activeAgents.length) {
        parts.push(
          '<div class="inline-banner inline-banner--warn">' +
            Echo.icon('agents', 16) +
            '<span>智能体库是空的，先创建角色才能续写故事。</span>' +
            '<button class="text-btn" type="button" data-inspiration-action="create">去创建</button>' +
            '</div>'
        )
      }
      consoleAlert.hidden = parts.length === 0
      consoleAlert.innerHTML = parts.join('')
    }

    function syncControls() {
      const hasKey = Boolean(ctx.settings && ctx.settings.hasApiKey)
      const hasAgents = activeAgents.length > 0
      const hasStoryText =
        Boolean(priorText.trim()) ||
        Boolean(outline.trim()) ||
        segments.length > 0
      const exportDisabled = busy || exporting || destroyed || !hasStoryText
      storyScroll.classList.toggle('is-scroll-locked', busy)
      priorTrigger.disabled = busy || exporting || destroyed
      outlineTrigger.disabled = busy || exporting || destroyed
      castTrigger.disabled = busy || exporting || destroyed
      if (castModalAllowExtra) {
        castModalAllowExtra.checked = allowExtraCast
        castModalAllowExtra.disabled = busy || exporting || destroyed
      }
      generateButton.hidden = busy
      stopButton.hidden = !busy
      generateButton.disabled =
        busy || exporting || destroyed || !hasKey || !hasAgents
      stopButton.disabled = !busy || destroyed
      if (exportButton) exportButton.disabled = exportDisabled
      if (polishedExportButton) {
        polishedExportButton.disabled = exportDisabled
      }
      if (newStoryButton) {
        newStoryButton.disabled = busy || exporting || destroyed
      }
      if (historyButton) historyButton.disabled = busy || exporting || destroyed
      renderPriorSummary()
      renderOutlineSummary()
      syncCastSelection()
      updateRegenerateButtons()
    }

    function clearErrors() {
      setPriorInvalid('')
      setCastInvalid('')
    }

    function validateForGeneration() {
      let priorMessage = ''
      const prior = priorText.trim()
      if (!prior) {
        priorMessage = '请先粘贴前文概要。'
      } else if (priorText.length > MAX_PRIOR_CHARS) {
        priorMessage =
          '前文概要过长（最多 ' +
          MAX_PRIOR_CHARS.toLocaleString('en-US') +
          ' 个字符）。'
      }
      setPriorInvalid(priorMessage)

      const cast = selectedCast()
      const castMessage = cast.length ? '' : '至少选择一个登场角色。'
      setCastInvalid(castMessage)

      if (priorMessage) {
        openPriorModal(priorMessage)
        return null
      }
      if (castMessage) {
        openCastModal(castMessage)
        return null
      }
      return cast
    }

    function commitPendingNewStory() {
      if (!pendingNewStory) return
      pendingNewStory = false
      syncContextDraft()
      dirty = true
    }

    function scheduleSave() {
      syncContextDraft()
      if (pendingNewStory) {
        if (saveTimer) {
          window.clearTimeout(saveTimer)
          saveTimer = null
        }
        dirty = false
        return
      }
      dirty = true
      if (saveTimer) window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(() => {
        saveTimer = null
        void flushSave()
      }, SAVE_DEBOUNCE_MS)
    }

    function flushSave() {
      if (saveTimer) {
        window.clearTimeout(saveTimer)
        saveTimer = null
      }
      if (pendingNewStory) {
        dirty = false
        return saveChain
      }
      if (!dirty) return saveChain
      dirty = false
      const payload = snapshotDraft()
      const historyTargetId = historyId
      const historyPayload = historyTargetId ? snapshotHistory() : null
      saveChain = saveChain
        .then(() => window.echo.inspiration.save(payload))
        .then((saved) => {
          saveFailureShown = false
          return saved
        })
        .catch((error) => {
          if (!saveFailureShown && !destroyed) {
            saveFailureShown = true
            void Echo.notice(
              '草稿保存失败：' + Echo.errorMessage(error),
              'error'
            )
          }
          return null
        })
        .then(async (saved) => {
          if (!historyTargetId || !historyPayload) return saved
          try {
            await Echo.historyStore.saveThread(
              historyTargetId,
              historyPayload
            )
            historySaveFailureShown = false
          } catch (error) {
            if (!historySaveFailureShown && !destroyed) {
              historySaveFailureShown = true
              void Echo.notice(
                '历史记录保存失败：' + Echo.errorMessage(error),
                'error'
              )
            }
          }
          return saved
        })
      return saveChain
    }

    function ensureActiveHistory() {
      if (historyId) return Promise.resolve(historyId)
      if (!hasDraftContent()) return Promise.resolve('')
      if (ensureHistoryPromise) return ensureHistoryPromise
      ensureHistoryPromise = (async () => {
        await flushSave()
        const nextId = Echo.createId('thr')
        const payload = snapshotHistory()
        try {
          await Echo.historyStore.saveThread(nextId, payload)
          historySaveFailureShown = false
        } catch (error) {
          throw new Error('创建历史记录失败：' + Echo.errorMessage(error))
        }
        historyId = nextId
        syncContextDraft()
        dirty = true
        await flushSave()
        return historyId
      })()
      return ensureHistoryPromise.finally(() => {
        ensureHistoryPromise = null
      })
    }

    function requestAi(run, payload, onText) {
      return new Promise((resolve) => {
        let text = ''
        const request = {
          requestId: '',
          settled: false,
          cancel() {
            if (request.settled) return
            request.settled = true
            if (run.active === request) run.active = null
            if (request.requestId) window.echo.ai.abort(request.requestId)
            resolve({ ok: false, aborted: true, text })
          }
        }
        run.active = request
        const handlers = {
          onDelta(delta) {
            if (request.settled) return
            text += String(delta || '')
            if (typeof onText === 'function') onText(text)
          },
          onDone() {
            if (request.settled) return
            request.settled = true
            if (run.active === request) run.active = null
            resolve({ ok: true, text })
          },
          onError(error) {
            if (request.settled) return
            request.settled = true
            if (run.active === request) run.active = null
            if (run.aborted || (error && error.code === 'ABORTED')) {
              resolve({ ok: false, aborted: true, text })
              return
            }
            resolve({
              ok: false,
              text,
              error: Echo.errorMessage(error || '生成失败，请重试。')
            })
          }
        }
        try {
          request.requestId = window.echo.ai.start(payload, handlers)
        } catch (error) {
          request.settled = true
          if (run.active === request) run.active = null
          resolve({
            ok: false,
            text,
            error: Echo.errorMessage(error)
          })
        }
      })
    }

    function stopGeneration() {
      if (!generation) return
      generation.aborted = true
      if (generation.active) generation.active.cancel()
      if (pending) cancelPendingReveal(pending)
    }

    function parseDirectorChoice(text, cast, options) {
      const raw = String(text == null ? '' : text).trim()
      if (!raw) return { end: true }
      if (stripPromptLeak(raw) !== raw) return { end: true }
      if (
        options &&
        options.allowExtra &&
        /临时角色/.test(raw)
      ) {
        return { extra: true }
      }
      if (/\bEND\b/i.test(raw) || raw.includes('结束')) return { end: true }

      const compact = raw
        .replace(/^[\s"'“”‘’「」『』《》\[\]{}()（）]+/, '')
        .replace(/[\s"'“”‘’「」『』《》\[\]{}()（）。.!！?？,，、;；:：]+$/, '')
        .trim()
      if (/^\d+$/.test(compact)) {
        const index = Number(compact)
        if (index >= 1 && index <= cast.length) {
          return { agent: cast[index - 1] }
        }
      }
      const number = raw.match(/\d+/)
      if (number) {
        const index = Number(number[0])
        if (index >= 1 && index <= cast.length) {
          return { agent: cast[index - 1] }
        }
      }
      const candidates = cast
        .filter((agent) => agent && agent.name)
        .slice()
        .sort((a, b) => String(b.name).length - String(a.name).length)
      for (const agent of candidates) {
        if (raw.includes(agent.name)) return { agent }
      }
      return { end: true }
    }

    async function chooseNextActor(
      run,
      cast,
      turnCount,
      contextSegments,
      extraState
    ) {
      if (run.aborted) return null
      const allowExtra = Boolean(extraState && extraState.allowed)
      const extraTurns =
        extraState && Number.isFinite(extraState.used) ? extraState.used : 0
      const result = await requestAi(run, {
        messages: Echo.prompts.buildInspirationDirectorMessages({
          priorText,
          outline,
          segments: contextSegments.slice(),
          cast,
          turnCount,
          maxTurns: MAX_SCENE_DIALOGUE_TURNS,
          allowExtraCast: allowExtra,
          extraTurns,
          maxExtraTurns: MAX_EXTRA_TURNS
        }),
        maxTokens: 512,
        temperature: 0.3,
        timeoutMs: REQUEST_TIMEOUT_MS
      })
      if (run.aborted) return null
      if (!result.ok) {
        throw new Error(result.error || '旁白调度失败，请重试。')
      }
      return parseDirectorChoice(result.text, cast, { allowExtra })
    }

    function buildMessagesFor(type, actor, cast, contextSegments) {
      if (type === 'scene') {
        return Echo.prompts.buildInspirationSceneMessages({
          priorText,
          outline,
          segments: contextSegments.slice(),
          cast,
          allowExtraCast
        })
      }
      if (type === 'narration') {
        return Echo.prompts.buildInspirationNarrationMessages({
          priorText,
          outline,
          segments: contextSegments.slice(),
          cast,
          allowExtraCast
        })
      }
      return Echo.prompts.buildInspirationDialogueMessages({
        agent: actor,
        priorText,
        outline,
        segments: contextSegments.slice(),
        cast
      })
    }

    async function generateBlock(
      run,
      type,
      actor,
      cast,
      contextSegments,
      commit
    ) {
      if (run.aborted) return null
      const state = {
        type,
        agent: actor || null,
        text: '',
        reveal: {
          targetChars: [],
          shownCount: 0,
          timer: 0,
          apiDone: false,
          cancelled: false,
          waiters: []
        }
      }
      pending = state
      renderPending()

      const payload = {
        messages: buildMessagesFor(type, actor, cast, contextSegments),
        maxTokens: 2048,
        temperature: type === 'dialogue' ? 1 : 0.95,
        timeoutMs: REQUEST_TIMEOUT_MS
      }
      const limitDialogue = type === 'dialogue'
      const result = await requestAi(run, payload, (rawText) => {
        if (destroyed || run.aborted || pending !== state) return
        applyPendingTarget(
          state,
          normalizeGeneratedText(type, rawText, { limitDialogue })
        )
      })
      if (run.aborted || destroyed) {
        clearPendingBlock(state)
        return null
      }
      if (!result.ok) {
        clearPendingBlock(state)
        throw new Error(result.error || '续写失败，请重试。')
      }

      const content = normalizeGeneratedText(type, result.text, {
        limitDialogue
      })
      if (!content) {
        clearPendingBlock(state)
        throw new Error(
          result.text && String(result.text).trim()
            ? '模型返回的内容无法展示（可能包含提示词），已中止本次续写。'
            : '模型没有返回内容，请重试。'
        )
      }

      state.reveal.apiDone = true
      applyPendingTarget(state, content)
      await waitForPendingReveal(state)
      if (run.aborted || destroyed) {
        clearPendingBlock(state)
        return null
      }
      clearPendingBlock(state)

      const segment = {
        id: Echo.createId('story'),
        type,
        content,
        createdAt: new Date().toISOString()
      }
      if (type === 'dialogue') {
        segment.agentId = actor.id
        segment.agent = snapshotOfAgent(actor)
      }
      contextSegments.push(segment)
      if (typeof commit === 'function') commit(segment)
      renderGenerated()
      scrollStoryToBottom()
      scheduleSave()
      return segment
    }

    async function generateExtraBlock(run, cast, contextSegments, commit) {
      if (run.aborted) return { aborted: true }
      const state = {
        type: 'dialogue',
        agent: {
          name: '临时角色',
          avatarEmoji: '',
          avatarColor: '#8A7A68',
          avatarDataUrl: null
        },
        text: '',
        reveal: {
          targetChars: [],
          shownCount: 0,
          timer: 0,
          apiDone: false,
          cancelled: false,
          waiters: []
        }
      }
      pending = state
      renderPending()

      const result = await requestAi(run, {
        messages: Echo.prompts.buildInspirationExtraMessages({
          priorText,
          outline,
          segments: contextSegments.slice(),
          cast
        }),
        maxTokens: 2048,
        temperature: 1,
        timeoutMs: REQUEST_TIMEOUT_MS
      })
      if (destroyed || run.aborted) {
        clearPendingBlock(state)
        return { aborted: true }
      }
      if (!result.ok) {
        clearPendingBlock(state)
        throw new Error(result.error || '临时角色生成失败，请重试。')
      }

      const data = extractJsonValue(result.text)
      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        data.skip === true
      ) {
        clearPendingBlock(state)
        return { skipped: true }
      }
      const rawName =
        typeof data.name === 'string'
          ? data.name
          : typeof data.role === 'string'
            ? data.role
            : ''
      const name = normalizeExtraCastName(rawName, cast)
      const rawLine =
        typeof data.line === 'string'
          ? data.line
          : typeof data.content === 'string'
            ? data.content
            : ''
      const content = normalizeGeneratedText('dialogue', rawLine, {
        limitDialogue: true
      })
      if (!name || !content) {
        clearPendingBlock(state)
        return { skipped: true }
      }

      const actor = {
        id: 'extra-' + Echo.createId('extra'),
        name,
        avatarEmoji: '',
        avatarColor: extraAvatarColor(name),
        avatarDataUrl: null
      }
      state.agent = actor
      renderPending()
      state.reveal.apiDone = true
      applyPendingTarget(state, content)
      await waitForPendingReveal(state)
      if (run.aborted || destroyed) {
        clearPendingBlock(state)
        return { aborted: true }
      }
      clearPendingBlock(state)

      const segment = {
        id: Echo.createId('story'),
        type: 'dialogue',
        content,
        createdAt: new Date().toISOString(),
        agentId: actor.id,
        agent: snapshotOfAgent(actor)
      }
      contextSegments.push(segment)
      if (typeof commit === 'function') commit(segment)
      renderGenerated()
      scrollStoryToBottom()
      scheduleSave()
      return segment
    }

    async function generateRound(options) {
      if (busy || destroyed) return
      const regenerateRound =
        options && Number.isInteger(options.regenerateRound)
          ? options.regenerateRound
          : null
      const rounds =
        regenerateRound == null ? [] : storyRoundRanges(segments)
      const target = regenerateRound == null ? null : rounds[regenerateRound]
      if (regenerateRound != null && !target) return
      const cast = validateForGeneration()
      if (!cast) return
      commitPendingNewStory()
      const isRegenerate = Boolean(target)
      let scopeSegments = segments
      let commit = null
      if (isRegenerate) {
        segments.splice(target.start, target.end - target.start)
        scopeSegments = segments.slice(0, target.start)
        let inserted = 0
        commit = (segment) => {
          segments.splice(target.start + inserted, 0, segment)
          inserted += 1
        }
      }
      const run = { aborted: false, active: null }
      generation = run
      busy = true
      clearErrors()
      if (isRegenerate) {
        renderGenerated()
        scheduleSave()
      }
      syncControls()

      let failure = ''
      let actorTurns = 0
      let extraTurns = 0
      let extraAvailable = allowExtraCast
      try {
        await ensureActiveHistory()
        const scene = await generateBlock(
          run,
          'scene',
          null,
          cast,
          scopeSegments,
          commit
        )
        if (scene && !run.aborted) {
          while (!run.aborted) {
            if (actorTurns >= MAX_SCENE_DIALOGUE_TURNS) break
            let choice = await chooseNextActor(
              run,
              cast,
              actorTurns,
              scopeSegments,
              {
                allowed: extraAvailable && extraTurns < MAX_EXTRA_TURNS,
                used: extraTurns
              }
            )
            if (!choice || run.aborted) break
            if (choice.end) {
              if (actorTurns === 0 && cast.length > 0) {
                choice = { agent: cast[0] }
              } else {
                break
              }
            }
            if (choice.extra) {
              if (!extraAvailable || extraTurns >= MAX_EXTRA_TURNS) {
                extraAvailable = false
                continue
              }
              const extra = await generateExtraBlock(
                run,
                cast,
                scopeSegments,
                commit
              )
              if (!extra || extra.aborted) break
              if (extra.skipped) {
                extraAvailable = false
                continue
              }
              actorTurns += 1
              extraTurns += 1
              continue
            }
            if (!choice.agent) break
            const line = await generateBlock(
              run,
              'dialogue',
              choice.agent,
              cast,
              scopeSegments,
              commit
            )
            if (!line) break
            actorTurns += 1
          }
          if (!run.aborted) {
            await generateBlock(
              run,
              'narration',
              null,
              cast,
              scopeSegments,
              commit
            )
          }
        }
      } catch (error) {
        if (!run.aborted) failure = Echo.errorMessage(error)
      } finally {
        const aborted = run.aborted
        generation = null
        if (pending) cancelPendingReveal(pending)
        pending = null
        if (!destroyed) {
          busy = false
          renderPending()
          syncControls()
          scrollStoryToBottom()
          if (failure && !aborted) {
            void Echo.notice('续写中断：' + failure, 'error')
          }
        }
        void flushSave()
      }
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
      const names = (Array.isArray(thread.casts) ? thread.casts : [])
        .map((agent) => agent && agent.name)
        .filter(Boolean)
        .join('、')
      const metaParts = []
      if (thread.id === historyId) metaParts.push('当前故事')
      metaParts.push(names || '创作灵感')
      metaParts.push(
        (Number.isInteger(thread.messageCount) ? thread.messageCount : 0) +
          ' 段'
      )
      const time = historyTimeText(thread.updatedAt)
      if (time) metaParts.push(time)
      return (
        '<div class="history-item">' +
        '<button class="history-item__main" type="button" data-history-open="' +
        Echo.escapeHtml(thread.id) +
        '">' +
        '<strong class="history-item__title">' +
        Echo.escapeHtml(thread.title || '创作灵感') +
        '</strong>' +
        '<span class="history-item__meta">' +
        Echo.escapeHtml(metaParts.join(' · ')) +
        '</span>' +
        (thread.preview
          ? '<span class="history-item__preview">' +
            Echo.escapeHtml(thread.preview) +
            '</span>'
          : '') +
        '</button>' +
        '<button class="icon-btn history-item__delete" type="button" data-history-delete="' +
        Echo.escapeHtml(thread.id) +
        '" aria-label="删除故事">' +
        Echo.icon('trash', 15) +
        '</button>' +
        '</div>'
      )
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

    function resetDraftWorkspace() {
      priorText = ''
      outline = ''
      allowExtraCast = false
      segments = []
      castIds.length = 0
      castModalAllowExtra = null
      if (pending) cancelPendingReveal(pending)
      pending = null
      clearErrors()
      renderPending()
      renderGenerated()
      syncControls()
    }

    function applyHistoryRecord(result) {
      historyId = result.thread.id
      pendingNewStory = false
      if (saveTimer) {
        window.clearTimeout(saveTimer)
        saveTimer = null
      }
      dirty = false
      priorText = typeof result.priorText === 'string' ? result.priorText : ''
      outline = typeof result.outline === 'string' ? result.outline : ''
      allowExtraCast = result.allowExtraCast === true
      segments = normalizeInitialSegments(result.messages)
      castIds.length = 0
      const storedCastIds = Array.isArray(result.castIds)
        ? result.castIds
        : (result.thread.casts || []).map((agent) => agent.id)
      for (const item of storedCastIds) {
        const id = typeof item === 'string' ? item.trim() : ''
        if (id && activeIds.has(id) && !castIds.includes(id)) castIds.push(id)
      }
      sortCastIds()
      if (pending) cancelPendingReveal(pending)
      pending = null
      clearErrors()
      renderPending()
      renderGenerated()
      syncControls()
      scheduleSave()
      if (segments.length) {
        window.requestAnimationFrame(() => {
          if (!destroyed) scrollStoryToBottom()
        })
      } else {
        priorTrigger.focus()
      }
    }

    async function openHistoryPicker() {
      if (
        destroyed ||
        busy ||
        historyOverlay ||
        historyOpening ||
        priorOverlay ||
        outlineOverlay ||
        castOverlay
      ) {
        return
      }
      historyOpening = true
      try {
        await flushSave()
        if (!pendingNewStory && !historyId && hasDraftContent()) {
          await ensureActiveHistory()
        }
        await Echo.historyStore.refresh()
      } catch (error) {
        if (!destroyed) {
          Echo.toast('读取历史记录失败：' + Echo.errorMessage(error), 'error')
        }
        return
      } finally {
        historyOpening = false
      }
      if (destroyed) return

      const modalRoot = document.getElementById('modal-root')
      if (!modalRoot) return
      const entries = Echo.historyStore
        .list()
        .filter((thread) => thread.kind === 'inspiration')
      const body = entries.length
        ? '<div class="history-list">' +
          entries.map(historyItemMarkup).join('') +
          '</div>'
        : '<div class="history-empty">还没有保存的故事。开始续写后会自动出现在这里。</div>'
      const overlay = document.createElement('div')
      overlay.className = 'modal-backdrop'
      overlay.innerHTML =
        '<section class="modal history-modal" role="dialog" aria-modal="true" aria-labelledby="inspiration-history-title">' +
        '  <header class="modal-head">' +
        '    <div>' +
        '      <p class="eyebrow">STORY ARCHIVE</p>' +
        '      <h2 id="inspiration-history-title">历史记录</h2>' +
        '    </div>' +
        '    <button class="icon-btn" type="button" data-history-close aria-label="关闭">' +
        Echo.icon('close') +
        '    </button>' +
        '  </header>' +
        '  <div class="modal-body history-body">' +
        body +
        '  </div>' +
        '  <footer class="modal-foot">' +
        //'    <p class="hint">点击记录会载入当前工作区，可以继续续写；删除后无法恢复。</p>' +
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
          const result = await Echo.historyStore.getThreadRecord(id)
          if (destroyed) return
          if (
            !result ||
            !result.thread ||
            result.thread.kind !== 'inspiration' ||
            !Array.isArray(result.messages)
          ) {
            throw new Error('历史记录文件缺失或损坏。')
          }
          closeHistoryModal()
          applyHistoryRecord(result)
        } catch (error) {
          if (button.isConnected) button.disabled = false
          if (!destroyed) {
            Echo.toast('打开历史记录失败：' + Echo.errorMessage(error), 'error')
          }
        }
      }

      async function deleteEntry(button) {
        const id = button.getAttribute('data-history-delete')
        if (!id || button.disabled) return
        const thread = Echo.historyStore
          .list()
          .find((item) => item.id === id && item.kind === 'inspiration')
        if (!thread) return
        const isCurrent = id === historyId
        const confirmed = await Echo.confirm(
          isCurrent
            ? '删除当前故事「' +
              thread.title +
              '」？\n\n删除会同时清空当前工作区，且无法恢复。'
            : '删除历史记录「' +
              thread.title +
              '」？\n\n这会删除本机保存的这份故事，无法恢复。'
        )
        if (!confirmed || destroyed) return
        button.disabled = true
        try {
          const removed = await Echo.historyStore.removeThread(id)
          if (destroyed) return
          if (!removed) {
            if (button.isConnected) button.disabled = false
            Echo.toast('这条历史记录已经不存在了。', 'error')
            return
          }
          if (isCurrent) {
            historyId = ''
            resetDraftWorkspace()
            scheduleSave()
          }
          const item = button.closest('.history-item')
          if (item) item.remove()
          if (!overlay.querySelector('.history-item')) {
            const body = overlay.querySelector('.history-body')
            if (body) {
              body.innerHTML =
                '<div class="history-empty">还没有保存的故事。开始续写后会自动出现在这里。</div>'
            }
            const closeButton = overlay.querySelector('[data-history-close]')
            if (closeButton) closeButton.focus()
          } else {
            const nextItem = overlay.querySelector('.history-item__main')
            if (nextItem) nextItem.focus()
          }
        } catch (error) {
          if (button.isConnected) button.disabled = false
          if (!destroyed) {
            Echo.toast('删除历史记录失败：' + Echo.errorMessage(error), 'error')
          }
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

    function exportStoryTitle() {
      return (
        '创作灵感' +
        Echo.historyStore.sequenceNumber('inspiration', historyId)
      )
    }

    function storyDialogueCount() {
      let count = 0
      for (const segment of segments) {
        if (!segment || segment.type !== 'dialogue') continue
        if (!String(segment.content == null ? '' : segment.content).trim()) {
          continue
        }
        count += 1
      }
      return count
    }

    function polishPromptSegments() {
      return segments.map((segment) => {
        if (!segment) return segment
        if (segment.type === 'dialogue') {
          return {
            type: 'dialogue',
            content: segment.content,
            agent: { name: storyActorFor(segment, activeAgents).name }
          }
        }
        return { type: segment.type, content: segment.content }
      })
    }

    function validPolishedConnectorCount(connectors) {
      let count = 0
      let index = 0
      for (const segment of segments) {
        if (!segment || segment.type !== 'dialogue') continue
        const content = String(
          segment.content == null ? '' : segment.content
        ).trim()
        if (!content) continue
        index += 1
        const actor = storyActorFor(segment, activeAgents)
        const entry = connectors.get(index)
        const rawConnector =
          entry && typeof entry === 'object' ? entry.connector : entry
        if (normalizePolishConnector(rawConnector, actor.name)) {
          count += 1
        }
      }
      return count
    }

    function setPolishedExportState(active) {
      if (!polishedExportButton) return
      const label = polishedExportButton.querySelector('span')
      if (label) label.textContent = active ? '润色中…' : '润色导出'
      polishedExportButton.setAttribute('aria-busy', active ? 'true' : 'false')
    }

    function buildMarkdownDocument(title, options) {
      const polished = Boolean(options && options.polished)
      const connectors =
        options && options.connectors instanceof Map
          ? options.connectors
          : new Map()
      const parts = ['# ' + (title || '创作灵感')]
      const prior = priorText.trim()
      if (prior) {
        parts.push('## 前文概要')
        parts.push(prior)
      }
      const outlineText = outline.trim()
      if (outlineText) {
        parts.push('## 小说提纲')
        parts.push(outlineText)
      }
      if (segments.length) {
        parts.push('## 续写')
        let dialogueIndex = 0
        for (const segment of segments) {
          if (segment.type === 'dialogue') {
            const actor = storyActorFor(segment, activeAgents)
            if (polished) {
              const content = String(segment.content || '').trim()
              if (!content) continue
              dialogueIndex += 1
              parts.push(
                formatPolishedDialogue(
                  content,
                  actor.name,
                  connectors.get(dialogueIndex)
                )
              )
            } else {
              parts.push(
                escapeMarkdownInline(actor.name) + '：' + segment.content
              )
            }
          } else {
            parts.push(segment.content)
          }
        }
      }
      return parts.join('\n\n') + '\n'
    }

    async function exportMarkdown() {
      if (destroyed || busy || exporting) return
      if (!priorText.trim() && !outline.trim() && !segments.length) return
      const confirmed = await Echo.confirm(
        '导出当前故事的 Markdown？\n\n导出的文件会包含前文概要、小说提纲、登场角色名和全部续写内容，请只保存到安全的位置。'
      )
      if (!confirmed || destroyed) return
      exporting = true
      syncControls()
      try {
        await flushSave()
        const title = exportStoryTitle()
        const markdown = buildMarkdownDocument(title)
        const result = await window.echo.inspiration.exportMarkdown({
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
        if (!destroyed) syncControls()
      }
    }

    async function exportPolishedMarkdown() {
      if (destroyed || busy || exporting) return
      if (!priorText.trim() && !outline.trim() && !segments.length) return
      const dialogueCount = storyDialogueCount()
      if (!dialogueCount) {
        await exportMarkdown()
        return
      }
      if (!ctx.settings || !ctx.settings.hasApiKey) {
        void Echo.notice(
          '润色导出需要先在设置中配置 DeepSeek API Key。',
          'error'
        )
        return
      }
      const confirmed = await Echo.confirm(
        '润色导出会把当前故事发送给 DeepSeek API，识别每条对白，生成小说式衔接语，确定继续吗？'
      )
      if (!confirmed || destroyed) return

      exporting = true
      const run = { aborted: false, active: null }
      exportRun = run
      setPolishedExportState(true)
      syncControls()
      try {
        await flushSave()
        if (destroyed || run.aborted) return
        const result = await requestAi(run, {
          messages: Echo.prompts.buildInspirationPolishMessages({
            segments: polishPromptSegments()
          }),
          maxTokens: 2048,
          temperature: 0.6,
          timeoutMs: REQUEST_TIMEOUT_MS
        })
        if (exportRun === run) exportRun = null
        if (destroyed || run.aborted) return
        if (!result.ok) {
          void Echo.notice(
            '润色失败：' + (result.error || '请稍后再试。'),
            'error'
          )
          return
        }
        const connectors = parsePolishConnectorMap(result.text, dialogueCount)
        if (!connectors.size) {
          void Echo.notice(
            '润色失败：模型没有返回可用的 JSON 衔接语，请重试。',
            'error'
          )
          return
        }
        if (!validPolishedConnectorCount(connectors)) {
          void Echo.notice(
            '润色失败：模型返回的衔接语无法确认说话人，请重试。',
            'error'
          )
          return
        }
        const title = exportStoryTitle()
        const markdown = buildMarkdownDocument(title, {
          polished: true,
          connectors
        })
        const saved = await window.echo.inspiration.exportMarkdown({
          title,
          markdown
        })
        if (!saved || saved.canceled) return
        if (!saved.ok) {
          void Echo.notice(
            '导出失败：' + (saved.error || '请稍后再试。'),
            'error'
          )
          return
        }
        Echo.toast('润色 Markdown 已导出', 'success')
      } catch (error) {
        if (!destroyed) {
          void Echo.notice(
            '润色导出失败：' + Echo.errorMessage(error),
            'error'
          )
        }
      } finally {
        if (exportRun === run) exportRun = null
        exporting = false
        setPolishedExportState(false)
        if (!destroyed) syncControls()
      }
    }

    function closePriorModal() {
      if (priorOverlayKeydown) {
        document.removeEventListener('keydown', priorOverlayKeydown)
        priorOverlayKeydown = null
      }
      if (priorOverlay) {
        priorOverlay.remove()
        priorOverlay = null
      }
      priorModalInput = null
      const appShell = document.querySelector('.app-shell')
      if (appShell) appShell.inert = false
      const previousFocus = priorPreviousFocus
      priorPreviousFocus = null
      if (previousFocus && previousFocus.isConnected) {
        try {
          previousFocus.focus()
        } catch {
          // 忽略恢复焦点失败。
        }
      }
      void flushSave()
    }

    function closeOutlineModal() {
      if (outlineOverlayKeydown) {
        document.removeEventListener('keydown', outlineOverlayKeydown)
        outlineOverlayKeydown = null
      }
      if (outlineOverlay) {
        outlineOverlay.remove()
        outlineOverlay = null
      }
      outlineModalInput = null
      const appShell = document.querySelector('.app-shell')
      if (appShell) appShell.inert = false
      const previousFocus = outlinePreviousFocus
      outlinePreviousFocus = null
      if (previousFocus && previousFocus.isConnected) {
        try {
          previousFocus.focus()
        } catch {
          // 忽略恢复焦点失败。
        }
      }
      void flushSave()
    }

    function openOutlineModal() {
      if (
        destroyed ||
        busy ||
        historyOverlay ||
        priorOverlay ||
        castOverlay ||
        outlineOverlay
      ) {
        return
      }
      const modalRoot = document.getElementById('modal-root')
      if (!modalRoot) return
      const overlay = document.createElement('div')
      overlay.className = 'modal-backdrop'
      overlay.innerHTML =
        '<section class="modal inspiration-outline-modal" role="dialog" aria-modal="true" aria-labelledby="inspiration-outline-title">' +
        '  <header class="modal-head">' +
        '    <div>' +
        '      <p class="eyebrow">OUTLINE</p>' +
        '      <h2 id="inspiration-outline-title">小说提纲</h2>' +
        '    </div>' +
        '    <button class="icon-btn" type="button" data-outline-close aria-label="关闭">' +
        Echo.icon('close') +
        '    </button>' +
        '  </header>' +
        '  <div class="modal-body">' +
        '    <label class="field">' +
        '      <span class="field-label">小说提纲（可选）</span>' +
        '      <textarea id="inspiration-outline-modal-input" maxlength="' +
        MAX_OUTLINE_CHARS +
        '" spellcheck="false" placeholder="写下后续情节走向、人物关系或结局安排……">' +
        Echo.escapeHtml(outline) +
        '</textarea>' +
        '    </label>' +
        '  </div>' +
        '  <footer class="modal-foot">' +
        '    <div class="modal-foot__actions">' +
        '      <button class="btn btn-primary" type="button" data-outline-close>完成</button>' +
        '    </div>' +
        '  </footer>' +
        '</section>'

      outlinePreviousFocus = document.activeElement
      outlineOverlay = overlay
      modalRoot.appendChild(overlay)
      const appShell = document.querySelector('.app-shell')
      if (appShell) appShell.inert = true
      outlineModalInput = overlay.querySelector(
        '#inspiration-outline-modal-input'
      )

      outlineModalInput.addEventListener('input', () => {
        if (destroyed || !outlineModalInput) return
        outline = outlineModalInput.value
        syncControls()
        scheduleSave()
      })

      overlay.addEventListener('click', (event) => {
        if (
          event.target === overlay ||
          event.target.closest('[data-outline-close]')
        ) {
          closeOutlineModal()
        }
      })
      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          closeOutlineModal()
        }
      }
      outlineOverlayKeydown = onKeyDown
      document.addEventListener('keydown', onKeyDown)
      outlineModalInput.focus()
    }

    function openPriorModal(errorMessage) {
      if (
        destroyed ||
        busy ||
        historyOverlay ||
        castOverlay ||
        priorOverlay ||
        outlineOverlay
      ) {
        return
      }
      const modalRoot = document.getElementById('modal-root')
      if (!modalRoot) return
      const overlay = document.createElement('div')
      overlay.className = 'modal-backdrop'
      overlay.innerHTML =
        '<section class="modal inspiration-prior-modal" role="dialog" aria-modal="true" aria-labelledby="inspiration-prior-title">' +
        '  <header class="modal-head">' +
        '    <div>' +
        '      <p class="eyebrow">STORY SOURCE</p>' +
        '      <h2 id="inspiration-prior-title">前文概要</h2>' +
        '    </div>' +
        '    <button class="icon-btn" type="button" data-prior-close aria-label="关闭">' +
        Echo.icon('close') +
        '    </button>' +
        '  </header>' +
        '  <div class="modal-body">' +
        '    <label class="field">' +
        '      <span class="field-label">前文概要</span>' +
        '      <textarea id="inspiration-prior-modal-input" maxlength="' +
        MAX_PRIOR_CHARS +
        '" spellcheck="false" placeholder="把已经写好的前文概要贴在这里……">' +
        Echo.escapeHtml(priorText) +
        '</textarea>' +
        '      <span class="field-error" hidden></span>' +
        '    </label>' +
        '  </div>' +
        '  <footer class="modal-foot">' +
        //'    <p class="hint">前文概要保持原样。完整故事会自动保存到本机历史，之后可以继续续写。</p>' +
        '    <div class="modal-foot__actions">' +
        '      <button class="btn btn-primary" type="button" data-prior-close>完成</button>' +
        '    </div>' +
        '  </footer>' +
        '</section>'

      priorPreviousFocus = document.activeElement
      priorOverlay = overlay
      modalRoot.appendChild(overlay)
      const appShell = document.querySelector('.app-shell')
      if (appShell) appShell.inert = true
      priorModalInput = overlay.querySelector(
        '#inspiration-prior-modal-input'
      )
      const currentError =
        errorMessage ||
        (priorError && !priorError.hidden ? priorError.textContent : '')
      if (currentError) setPriorInvalid(currentError)

      priorModalInput.addEventListener('input', () => {
        if (destroyed || !priorModalInput) return
        priorText = priorModalInput.value
        setPriorInvalid('')
        syncControls()
        scheduleSave()
      })

      overlay.addEventListener('click', (event) => {
        if (
          event.target === overlay ||
          event.target.closest('[data-prior-close]')
        ) {
          closePriorModal()
        }
      })
      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          closePriorModal()
        }
      }
      priorOverlayKeydown = onKeyDown
      document.addEventListener('keydown', onKeyDown)
      priorModalInput.focus()
    }

    function closeCastModal() {
      if (castOverlayKeydown) {
        document.removeEventListener('keydown', castOverlayKeydown)
        castOverlayKeydown = null
      }
      if (castOverlay) {
        castOverlay.remove()
        castOverlay = null
      }
      castModalList = null
      castModalField = null
      castModalError = null
      castModalAllowExtra = null
      const appShell = document.querySelector('.app-shell')
      if (appShell) appShell.inert = false
      const previousFocus = castPreviousFocus
      castPreviousFocus = null
      if (previousFocus && previousFocus.isConnected) {
        try {
          previousFocus.focus()
        } catch {
          // 忽略恢复焦点失败。
        }
      }
      void flushSave()
    }

    function openCastModal(errorMessage) {
      if (
        destroyed ||
        busy ||
        historyOverlay ||
        priorOverlay ||
        outlineOverlay ||
        castOverlay
      ) {
        return
      }
      const modalRoot = document.getElementById('modal-root')
      if (!modalRoot) return
      const rows = activeAgents
        .map((agent) =>
          castOptionMarkup(agent, castIds.includes(agent.id), busy)
        )
        .join('')
      const listMarkup = rows
        ? rows
        : '<div class="story-cast-empty">智能体库是空的。先去创建角色，再回来安排他们登场。</div>'
      const overlay = document.createElement('div')
      overlay.className = 'modal-backdrop'
      overlay.innerHTML =
        '<section class="modal inspiration-cast-modal" role="dialog" aria-modal="true" aria-labelledby="inspiration-cast-title" tabindex="-1">' +
        '  <header class="modal-head">' +
        '    <div>' +
        '      <p class="eyebrow">CAST</p>' +
        '      <h2 id="inspiration-cast-title">选择登场角色</h2>' +
        '    </div>' +
        '    <button class="icon-btn" type="button" data-cast-close aria-label="关闭">' +
        Echo.icon('close') +
        '    </button>' +
        '  </header>' +
        '  <div class="modal-body">' +
        '    <div class="field story-cast-field" id="inspiration-cast-modal-field">' +
        '      <div class="field__head">' +
        '        <span class="field-label">登场角色（可多选）</span>' +
        //'        <span class="hint">可多选</span>' +
        '      </div>' +
        '      <div class="story-cast-list story-cast-list--modal" id="inspiration-cast-modal-list" role="group" aria-label="登场角色">' +
        listMarkup +
        '      </div>' +
        '      <span class="field-error" hidden></span>' +
        '    </div>' +
        '  </div>' +
        '  <footer class="modal-foot">' +
        '    <label class="story-cast-auto">' +
        '      <input type="checkbox" id="inspiration-allow-extra-cast-modal">' +
        '      <span>允许根据场景自动添加临时角色</span>' +
        '    </label>' +
        '    <div class="modal-foot__actions">' +
        '      <button class="btn btn-primary" type="button" data-cast-close>完成</button>' +
        '    </div>' +
        '  </footer>' +
        '</section>'

      castPreviousFocus = document.activeElement
      castOverlay = overlay
      modalRoot.appendChild(overlay)
      const appShell = document.querySelector('.app-shell')
      if (appShell) appShell.inert = true
      castModalList = overlay.querySelector(
        '#inspiration-cast-modal-list'
      )
      castModalField = overlay.querySelector(
        '#inspiration-cast-modal-field'
      )
      castModalError = castModalField.querySelector('.field-error')
      castModalAllowExtra = overlay.querySelector(
        '#inspiration-allow-extra-cast-modal'
      )
      if (castModalAllowExtra) {
        castModalAllowExtra.checked = allowExtraCast
        castModalAllowExtra.disabled = busy || exporting || destroyed
        castModalAllowExtra.addEventListener('change', () => {
          if (busy || exporting || destroyed) return
          allowExtraCast = castModalAllowExtra.checked
          scheduleSave()
          syncControls()
        })
      }
      const currentError =
        errorMessage ||
        (castError && !castError.hidden ? castError.textContent : '')
      if (currentError) setCastInvalid(currentError)
      syncCastSelection()

      castModalList.addEventListener('change', handleCastChange)
      overlay.addEventListener('click', (event) => {
        if (
          event.target === overlay ||
          event.target.closest('[data-cast-close]')
        ) {
          closeCastModal()
        }
      })
      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          closeCastModal()
        }
      }
      castOverlayKeydown = onKeyDown
      document.addEventListener('keydown', onKeyDown)

      const modal = overlay.querySelector('.inspiration-cast-modal')
      if (modal) modal.focus()
      else {
        const closeButton = overlay.querySelector('[data-cast-close]')
        if (closeButton) closeButton.focus()
      }
    }

    function handleCastChange(event) {
      const checkbox = event.target
      if (
        !checkbox ||
        !checkbox.matches ||
        !checkbox.matches('input[data-cast-id]')
      ) {
        return
      }
      const id = checkbox.getAttribute('data-cast-id')
      if (!id) return
      const currentIndex = castIds.indexOf(id)
      if (checkbox.checked && currentIndex === -1) castIds.push(id)
      if (!checkbox.checked && currentIndex !== -1) castIds.splice(currentIndex, 1)
      sortCastIds()
      setCastInvalid('')
      renderPending()
      syncControls()
      scheduleSave()
    }

    async function startNewStory(trigger) {
      if (destroyed || busy) return
      if (trigger) trigger.disabled = true
      if (pendingNewStory) {
        if (saveTimer) {
          window.clearTimeout(saveTimer)
          saveTimer = null
        }
        dirty = false
        if (trigger && trigger.isConnected) trigger.disabled = false
        closeHistoryModal()
        historyId = ''
        resetDraftWorkspace()
        syncContextDraft()
        if (!destroyed) priorTrigger.focus()
        return
      }
      try {
        if (historyId) {
          await flushSave()
        } else if (hasDraftContent()) {
          await ensureActiveHistory()
        }
        await flushSave()
      } catch (error) {
        if (trigger && trigger.isConnected) trigger.disabled = false
        if (!destroyed) {
          Echo.toast('新建故事失败：' + Echo.errorMessage(error), 'error')
        }
        return
      }
      if (destroyed) return
      closeHistoryModal()
      historyId = ''
      resetDraftWorkspace()
      if (saveTimer) {
        window.clearTimeout(saveTimer)
        saveTimer = null
      }
      dirty = false
      pendingNewStory = true
      syncContextDraft()
      if (!destroyed) priorTrigger.focus()
    }

    if (priorTrigger) {
      priorTrigger.addEventListener('click', () => openPriorModal())
    }
    if (outlineTrigger) {
      outlineTrigger.addEventListener('click', () => openOutlineModal())
    }
    if (castTrigger) {
      castTrigger.addEventListener('click', () => openCastModal())
    }

    generateButton.addEventListener('click', () => {
      void generateRound()
    })
    storyGenerated.addEventListener('click', (event) => {
      const target = event.target
      const button =
        target && typeof target.closest === 'function'
          ? target.closest('[data-story-regenerate]')
          : null
      if (!button || button.disabled) return
      const index = Number(button.getAttribute('data-story-regenerate'))
      if (!Number.isInteger(index) || index < 0) return
      void generateRound({ regenerateRound: index })
    })
    stopButton.addEventListener('click', stopGeneration)
    if (newStoryButton) {
      newStoryButton.addEventListener('click', () => {
        void startNewStory(newStoryButton)
      })
    }
    if (historyButton) {
      historyButton.addEventListener('click', () => {
        void openHistoryPicker()
      })
    }
    if (exportButton) {
      exportButton.addEventListener('click', () => {
        void exportMarkdown()
      })
    }
    if (polishedExportButton) {
      polishedExportButton.addEventListener('click', () => {
        void exportPolishedMarkdown()
      })
    }
    consoleAlert.addEventListener('click', (event) => {
      const button = event.target.closest('[data-inspiration-action]')
      if (!button) return
      const action = button.getAttribute('data-inspiration-action')
      if (action === 'settings') {
        void ctx.navigate('settings')
      } else if (action === 'create') {
        if (typeof ctx.openAgentCreator === 'function') {
          ctx.openAgentCreator()
        } else {
          void ctx.navigate('agents')
        }
      }
    })

    renderGenerated()
    renderPending()
    renderConsoleAlert()
    syncControls()
    if (castPruned || historyIdPruned) scheduleSave()
    if (!pendingNewStory && !historyId && segments.length > 0) {
      void ensureActiveHistory().catch((error) => {
        if (!destroyed) Echo.toast(Echo.errorMessage(error), 'error')
      })
    }

    return {
      element,
      mounted() {
        if (castPruned) syncCastSelection()
        if (segments.length > 0) {
          window.requestAnimationFrame(() => {
            if (!destroyed) scrollStoryToBottom()
          })
        } else if (!priorText.trim()) {
          window.requestAnimationFrame(() => {
            if (!destroyed) priorTrigger.focus()
          })
        }
      },
      async beforeLeave() {
        if (exportRun) {
          const confirmed = await Echo.confirm(
            '润色导出还没有完成，离开会取消这次润色。\n\n当前故事不会被修改。确定离开吗？'
          )
          if (!confirmed) return false
          exportRun.aborted = true
          if (exportRun.active) exportRun.active.cancel()
        }
        if (busy) {
          const confirmed = await Echo.confirm(
            '续写还没有完成，离开会停止这次生成。\n\n已经生成的段落会保留，未完成的段落会丢弃。确定离开吗？'
          )
          if (!confirmed) return false
          stopGeneration()
        }
        await flushSave()
        return true
      },
      destroy() {
        destroyed = true
        closeHistoryModal()
        closePriorModal()
        closeOutlineModal()
        closeCastModal()
        if (exportRun) {
          exportRun.aborted = true
          if (exportRun.active) exportRun.active.cancel()
          exportRun = null
        }
        if (generation) {
          generation.aborted = true
          if (generation.active) generation.active.cancel()
        }
        if (pending) {
          cancelPendingReveal(pending)
          pending = null
        }
        if (saveTimer) {
          window.clearTimeout(saveTimer)
          saveTimer = null
        }
        if (dirty) void flushSave()
      }
    }
  }
})()
