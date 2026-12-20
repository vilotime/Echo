(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})

  /**
   * 单人对白记录的渲染层缓存。
   * 真正的持久化在主进程的 userData/chats.json，条数不设上限。
   * 该缓存在 app.js 启动时通过 Echo.chatStore.init(chats) 灌入。
   */
  let chats = {}

  function cloneMessages(messages) {
    if (!Array.isArray(messages)) return []
    return messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      createdAt: message.createdAt
    }))
  }

  function init(value) {
    const next = {}
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [agentId, messages] of Object.entries(value)) {
        if (agentId && Array.isArray(messages)) {
          next[agentId] = cloneMessages(messages)
        }
      }
    }
    chats = next
  }

  /** 返回独立副本，避免视图直接改到缓存。 */
  function load() {
    const copy = {}
    for (const [agentId, messages] of Object.entries(chats)) {
      copy[agentId] = cloneMessages(messages)
    }
    return copy
  }

  /**
   * 先更新缓存，再落盘。返回 Promise，调用方可以显示保存失败提示。
   * 不限制 messages 长度。
   */
  function saveAgent(agentId, messages) {
    const snapshot = cloneMessages(messages)
    chats[agentId] = snapshot
    return window.echo.chats.saveAgent(agentId, cloneMessages(snapshot))
  }

  /**
   * 删除智能体时主进程会同步删除 chats.json 中的记录，
   * 这里只清理渲染层缓存。
   */
  function removeAgent(agentId) {
    delete chats[agentId]
  }

  Echo.chatStore = {
    init,
    load,
    saveAgent,
    removeAgent
  }
})()
