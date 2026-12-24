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
    const lastUser = messages.filter((item) => item.role === 'user').pop()
    const lastUserText = lastUser ? String(lastUser.content || '') : ''
    if (systemText.includes('你是 Echo 小说导出润色助手')) {
      const result = {}
      const labels = Array.from(
        lastUserText.matchAll(/【对话\s*(\d+)\s*｜([^】]+)】/g)
      )
      labels.forEach((match, position) => {
        const index = match[1]
        const name = match[2].trim()
        let mode = 'spoken'
        let connector = name + (position === 0 ? '低声说' : '说')
        if (labels.length >= 3 && position === labels.length - 2) {
          mode = 'self'
          connector = name + '自言自语道'
        }
        if (position === labels.length - 1) {
          mode = 'thought'
          connector = '他心想'
        }
        result[index] = { mode, connector }
      })
      return JSON.stringify(result)
    }
    if (systemText.includes('你是小说续写里的临时配角生成器')) {
      return JSON.stringify({ name: '同学甲', line: '请问这里有人吗？' })
    }
    if (systemText.includes('你是小说旁白')) {
      if (lastUserText.includes('写下一幕的场景与开场旁白')) {
        return (
          '雨夜的旧书店里只亮着一盏暖黄的灯，潮湿的木门在风里轻轻碰了一下。\n\n' +
          '柜台后的影子没有抬头，只把一只旧茶杯推到桌边。'
        )
      }
      return '那封信在灯下露出一角泛黄的纸，窗外忽然传来脚步声。'
    }
    if (systemText.includes('你是小说续写的内部调度')) {
      const storyPart =
        lastUserText
          .split('【已有小说内容】')[1]
          ?.split('【本轮出场角色（使用编号）】')[0] || ''
      const castPart =
        lastUserText
          .split('【本轮出场角色（使用编号）】')[1]
          ?.split('【调度任务】')[0] || ''
      const dialogueCount = storyPart
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => /^【.+】$/.test(line))
        .filter((line) => line !== '【场景】' && line !== '【旁白】').length
      const castCount = (castPart.match(/^\d+\.\s/gm) || []).length
      if (!castCount || dialogueCount >= 2) return '结束'
      if (systemText.includes('临时角色') && dialogueCount === 1) {
        return '临时角色'
      }
      if (dialogueCount === 0) return String(castCount >= 2 ? 2 : 1)
      return '1'
    }
    if (systemText.includes('你正在参与一部小说的续写')) {
      const actorMatch = systemText.match(/扮演小说里的角色「([^」]+)」/)
      const actorName = actorMatch ? actorMatch[1] : '角色'
      return (
        '我是' +
        actorName +
        '。\n\n这件事，\n我得亲自确认。\n\n【角色设定】\n' +
        '这段文字不应该出现在角色台词里。'
      )
    }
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
