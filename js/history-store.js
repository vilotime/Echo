(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})

  /**
   * 渲染层的历史缓存：只常驻话题/场次的索引，消息按需从主进程读取。
   * 实际记录保存在 userData/history/index.json 与 history/threads/<id>.json。
   */
  let threads = []
  let messageCache = new Map()
  let loadingThreads = new Map()
  let writeQueues = new Map()

  function cloneValue(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value))
  }

  function cloneMessages(messages) {
    if (!Array.isArray(messages)) return []
    return messages.map((message) => {
      const copy = {
        id: message.id,
        content: message.content,
        createdAt: message.createdAt
      }
      if (message.role) copy.role = message.role
      if (message.agentId) copy.agentId = message.agentId
      if (message.type) copy.type = message.type
      if (message.agent) copy.agent = { ...message.agent }
      return copy
    })
  }

  function normalizeThreadList(value) {
    if (!Array.isArray(value)) return []
    return value.filter(
      (thread) =>
        thread &&
        typeof thread.id === 'string' &&
        (thread.kind === 'single' ||
          thread.kind === 'duet' ||
          thread.kind === 'inspiration')
    )
  }

  function init(value) {
    threads = normalizeThreadList(value).map(cloneValue)
    messageCache = new Map()
    loadingThreads = new Map()
    writeQueues = new Map()
  }

  function list() {
    return threads.map(cloneValue)
  }

  function upsert(thread) {
    if (!thread || typeof thread.id !== 'string') return
    const index = threads.findIndex((item) => item.id === thread.id)
    const copy = cloneValue(thread)
    if (index >= 0) threads[index] = copy
    else threads.push(copy)
  }

  async function whenIdle(id) {
    const pending = id
      ? [writeQueues.get(id)].filter(Boolean)
      : Array.from(writeQueues.values())
    if (!pending.length) return
    await Promise.all(pending.map((task) => task.catch(() => undefined)))
  }

  /**
   * 同一条话题的写入串行执行，并且每次写入的都是完整消息快照，
   * 避免较晚到达的旧快照覆盖新消息。
   */
  function enqueue(id, task) {
    const previous = writeQueues.get(id) || Promise.resolve()
    const run = previous.catch(() => undefined).then(task)
    writeQueues.set(id, run)
    const cleanup = () => {
      if (writeQueues.get(id) === run) writeQueues.delete(id)
    }
    run.then(cleanup, cleanup)
    return run
  }

  /** 已读过的消息直接同步返回，切换话题时可以先渲染，不必闪一下加载占位。 */
  function peekThread(id) {
    if (typeof id !== 'string' || !messageCache.has(id)) return null
    return cloneMessages(messageCache.get(id))
  }

  async function getThread(id) {
    if (typeof id !== 'string' || !id) throw new Error('话题 id 无效。')
    if (messageCache.has(id)) return cloneMessages(messageCache.get(id))
    if (loadingThreads.has(id)) {
      return cloneMessages(await loadingThreads.get(id))
    }

    const loading = (async () => {
      const result = await window.echo.history.get(id)
      if (result && result.thread) upsert(result.thread)
      const messages = cloneMessages(result && result.messages)
      messageCache.set(id, messages)
      return messages
    })()

    loadingThreads.set(id, loading)
    try {
      return cloneMessages(await loading)
    } finally {
      loadingThreads.delete(id)
    }
  }

  async function getThreadRecord(id) {
    if (typeof id !== 'string' || !id) throw new Error('话题 id 无效。')
    const result = await window.echo.history.get(id)
    if (result && result.thread) upsert(result.thread)
    if (Array.isArray(result && result.messages)) {
      messageCache.set(id, cloneMessages(result.messages))
    }
    return result
  }

  /** 新建或更新话题；第一次单聊保存会从空索引里创建话题。 */
  function saveThread(id, payload) {
    const nextPayload = Object.assign({}, payload)
    if (Array.isArray(payload && payload.messages)) {
      const snapshot = cloneMessages(payload.messages)
      nextPayload.messages = snapshot
      // 立即更新内存，切换话题时不用等待磁盘写入完成。
      messageCache.set(id, cloneMessages(snapshot))
    }

    return enqueue(id, async () => {
      const saved = await window.echo.history.save(id, nextPayload)
      upsert(saved)
      return saved
    })
  }

  function renameThread(id, title) {
    return enqueue(id, async () => {
      const saved = await window.echo.history.rename(id, title)
      upsert(saved)
      return saved
    })
  }

  async function autoTitleThread(id) {
    const saved = await window.echo.history.autoTitle(id)
    // 自动标题可能在后台请求期间被用户删除，不能把已删除的话题重新塞回列表。
    if (saved && threads.some((thread) => thread.id === id)) upsert(saved)
    return saved
  }

  function removeThread(id) {
    return enqueue(id, async () => {
      const removed = await window.echo.history.remove(id)
      if (removed) {
        threads = threads.filter((thread) => thread.id !== id)
        messageCache.delete(id)
      }
      return removed
    })
  }

  async function refresh() {
    await whenIdle()
    const next = await window.echo.history.list()
    threads = normalizeThreadList(next).map(cloneValue)
    return list()
  }

  /**
   * 按创建顺序返回某类历史记录的 1 起始编号；传入的 id 不在缓存中时返回下一个编号。
   * 用于导出文件的短标题（创作灵感 1、双人剧场 2 等）。
   */
  function sequenceNumber(kind, id) {
    const entries = threads
      .filter((thread) => thread.kind === kind)
      .map((thread, index) => ({ thread, index }))
      .sort((left, right) => {
        const leftTime = Date.parse(left.thread.createdAt)
        const rightTime = Date.parse(right.thread.createdAt)
        const leftValue = Number.isFinite(leftTime) ? leftTime : 0
        const rightValue = Number.isFinite(rightTime) ? rightTime : 0
        return leftValue - rightValue || left.index - right.index
      })
    const found = id
      ? entries.findIndex((entry) => entry.thread.id === id)
      : -1
    return found >= 0 ? found + 1 : entries.length + 1
  }

  Echo.historyStore = {
    init,
    list,
    getThread,
    getThreadRecord,
    peekThread,
    saveThread,
    renameThread,
    autoTitleThread,
    removeThread,
    refresh,
    whenIdle,
    sequenceNumber
  }
})()
