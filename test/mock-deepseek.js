'use strict'

/**
 * 测试用 DeepSeek 兼容服务：/models + /chat/completions（SSE）。
 * 通过 /__control 控制后续回复模式，通过 /__state 读取收到的请求。
 */
const http = require('node:http')

const TEST_KEY = 'test-key-123'

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function createMockServer() {
  const state = {
    mode: 'normal', // normal | slow | short | empty | multiline | error | unauthorized
    titleMode: 'normal', // normal | slow | empty | error
    requests: [],
    connections: 0
  }

  function isTitleRequest(body) {
    const messages = Array.isArray(body.messages) ? body.messages : []
    const system = messages.find((item) => item.role === 'system')
    return Boolean(
      system && String(system.content || '').includes('Echo 的话题标题生成器')
    )
  }

  function titleReplyFor(body) {
    const messages = Array.isArray(body.messages) ? body.messages : []
    const user = messages.find((item) => item.role === 'user')
    const content = user ? String(user.content || '') : ''
    if (content.includes('你好，测试一下')) return '初次见面'
    if (content.includes('第二段话题')) return '继续聊第二段'
    if (content.includes('reasoner 测试')) return '推理模式测试'
    return '自动总结标题'
  }

  function replyTextFor(body) {
    if (isTitleRequest(body)) return titleReplyFor(body)
    const messages = Array.isArray(body.messages) ? body.messages : []
    const system = messages.find((item) => item.role === 'system')
    const systemText = system ? String(system.content || '') : ''
    const nameMatch = systemText.match(/你正在扮演一个真实的人：「([^」]+)」/)
    const name = nameMatch ? nameMatch[1] : '测试智能体'
    const isDuet = systemText.includes('进行一场双人对话')
    const count = state.requests.filter((item) => item.mode === 'chat').length
    if (isDuet) {
      return '我是' + name + '，第' + count + '句测试台词。'
    }
    return '（' + name + '）这是第' + count + '条测试回复，收到啦。'
  }

  async function handleChat(req, res, body, titleRequest) {
    const mode = titleRequest ? state.titleMode : state.mode
    if (mode === 'error') {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'mock failure' } }))
      return
    }
    if (mode === 'unauthorized') {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'mock unauthorized' } }))
      return
    }

    const text =
      mode === 'empty'
        ? ''
        : mode === 'short'
          ? '好'
          : mode === 'multiline'
            ? '短句一\n\n短句二\n短句三'
            : replyTextFor(body)
    const slow = mode === 'slow'
    const chunkSize = slow ? 2 : 4
    const delay = slow ? 220 : 25

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    })

    let closed = false
    // 注意：IncomingMessage 的 close 在请求体读完时就会触发，不能用它判断连接断开。
    res.on('close', () => {
      closed = true
    })

    const writeEvent = (payload) => {
      if (closed || res.writableEnded) return false
      res.write('data: ' + JSON.stringify(payload) + '\n\n')
      return true
    }

    for (let index = 0; index < text.length; index += chunkSize) {
      if (!writeEvent({
        id: 'mock-chatcmpl',
        object: 'chat.completion.chunk',
        choices: [{ index: 0, delta: { content: text.slice(index, index + chunkSize) }, finish_reason: null }]
      })) {
        return
      }
      await sleep(delay)
    }

    writeEvent({
      id: 'mock-chatcmpl',
      object: 'chat.completion.chunk',
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }]
    })
    if (!closed && !res.writableEnded) {
      res.write('data: [DONE]\n\n')
      res.end()
    }
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    let raw = ''
    req.setEncoding('utf8')
    req.on('data', (chunk) => {
      raw += chunk
    })
    req.on('end', async () => {
      const authorized = req.headers.authorization === 'Bearer ' + TEST_KEY

      if (url.pathname === '/__control' && req.method === 'POST') {
        let input = {}
        try {
          input = JSON.parse(raw || '{}')
        } catch {
          input = {}
        }
        if (typeof input.mode === 'string') state.mode = input.mode
        if (typeof input.titleMode === 'string') state.titleMode = input.titleMode
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            ok: true,
            mode: state.mode,
            titleMode: state.titleMode
          })
        )
        return
      }

      if (url.pathname === '/__state' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            mode: state.mode,
            titleMode: state.titleMode,
            requests: state.requests
          })
        )
        return
      }

      if (url.pathname === '/__reset' && req.method === 'POST') {
        state.mode = 'normal'
        state.titleMode = 'normal'
        state.requests = []
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true }))
        return
      }

      if (url.pathname === '/models' && req.method === 'GET') {
        // 让测试能稳定观察到“正在测试连接…”的弹窗状态。
        await sleep(350)
        if (!authorized) {
          res.writeHead(401, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: { message: 'mock invalid key' } }))
          return
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({
          object: 'list',
          data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }]
        }))
        return
      }

      if (url.pathname === '/chat/completions' && req.method === 'POST') {
        let body = {}
        try {
          body = JSON.parse(raw || '{}')
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: { message: 'bad json' } }))
          return
        }
        if (!authorized) {
          res.writeHead(401, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: { message: 'mock invalid key' } }))
          return
        }
        const titleRequest = isTitleRequest(body)
        state.requests.push({
          at: Date.now(),
          mode: titleRequest ? 'title' : 'chat',
          model: body.model,
          stream: body.stream,
          max_tokens: body.max_tokens,
          temperature: body.temperature,
          messages: body.messages
        })
        try {
          await handleChat(req, res, body, titleRequest)
        } catch (error) {
          console.error('[mock] chat handler failed:', error)
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'application/json' })
          }
          if (!res.writableEnded) res.end()
        }
        return
      }

      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'not found' } }))
    })
  })

  return {
    state,
    TEST_KEY,
    server,
    start() {
      return new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', () => {
          const address = server.address()
          resolve({ port: address.port, baseUrl: 'http://127.0.0.1:' + address.port })
        })
      })
    },
    close() {
      return new Promise((resolve) => server.close(resolve))
    }
  }
}

module.exports = { createMockServer, TEST_KEY }

if (require.main === module) {
  const mock = createMockServer()
  mock.start().then(({ port }) => {
    console.log(JSON.stringify({ port, key: TEST_KEY }))
  })
}
