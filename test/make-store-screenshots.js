'use strict'

/**
 * 生成 Microsoft Store 用的演示截图（虚构数据）。
 * 使用隔离的 userData，不会读写正式数据；不需要配置真实 API Key。
 * 运行：node test/make-store-screenshots.js
 * 深色展示图：node test/make-store-screenshots.js --dark
 *   --dark 输出四张基础展示图（单人对话、智能体库、智能体编辑、双人剧场）
 *   和一张创作灵感展示图到 store/screenshots-dark/。
 */
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const http = require('node:http')
const path = require('node:path')
const { _electron: electron } = require('playwright-core')
const { installConfirmAutoAcceptOnPage } = require('./confirm-helper')

const projectDir = path.resolve(__dirname, '..')
const electronExe = require('electron')
const wrapper = path.join(__dirname, 'test-main.js')
const runRoot = path.join(__dirname, 'runs', 'store-shots')
const dataDir = path.join(runRoot, 'data')
const darkMode = process.argv.includes('--dark')
const shotsDir = path.join(
  projectDir,
  'store',
  darkMode ? 'screenshots-dark' : 'screenshots'
)

const SCENE_KEY = 'sk-echo-store-demo'

const AGENTS = [
  {
    name: '林编辑',
    emoji: '☕',
    color: '#C8553D',
    personality:
      '32 岁，出版社文字编辑。嘴硬心软，习惯把关心藏在吐槽里；深夜改稿时靠冰美式和便利店关东煮续命。',
    chatLog:
      '我：今天又把标题改了八遍。\n朋友：你每次都这样。\n我：第一版有第一版的倔。\n朋友：那你还改？\n我：编辑的工作，就是陪一句话反复失眠。\n朋友：最后用的第几版？\n我：第一版。\n朋友：……'
  },
  {
    name: '阿野',
    emoji: '🎧',
    color: '#3F6F62',
    personality:
      '独立音乐制作人。话少但细腻，喜欢用奇怪的比喻描述日常；凌晨四点灵感最多，上午十一点前基本失联。',
    chatLog:
      '我：今天这段鼓点太乖了。\n朋友：那你想让它怎样？\n我：像凌晨四点的便利店，灯还亮着，但没什么人。\n朋友：这比喻还挺好。'
  },
  {
    name: '小满',
    emoji: '🌿',
    color: '#C88A3D',
    personality:
      '插画师，慢热，喜欢猫、植物和下雨天。不太会安慰人，但会把你的话认真听完。',
    chatLog:
      '我：今天画到一半，窗外突然下雨了。\n朋友：然后呢？\n我：然后我就不想画了，只想听雨。'
  },
  {
    name: '周工',
    emoji: '⚙️',
    color: '#3F6FA8',
    personality:
      '后端工程师，讲逻辑，冷幽默，喜欢把生活问题拆成一张 bug 单；周末会研究咖啡豆的烘焙曲线。',
    chatLog:
      '我：今天线上又出了一个很蠢的 bug。\n朋友：多蠢？\n我：蠢到我想给它写一段单元测试，又怕它通过。'
  },
  {
    name: '鹿鹿',
    emoji: '🦌',
    color: '#A83F63',
    personality:
      '自由撰稿人，行动派，精力旺盛；爱讲路上的小事，经常从天气聊到宇宙。',
    chatLog:
      '我：今天在地铁口看到一朵长在墙缝里的花。\n朋友：这你也能看半天？\n我：我还要为它写三百字。'
  },
  {
    name: '陈老师',
    emoji: '🌏',
    color: '#4F6178',
    personality:
      '高中语文老师，温柔克制，爱用旧诗和比喻回答年轻人的烦恼；有点老派，但很可靠。',
    chatLog:
      '我：最近总觉得自己走得太慢。\n朋友：慢一点也没什么。\n我：怕来不及。\n朋友：那就先看今天的晚霞。'
  },
  {
    name: '阿眠',
    emoji: '🌙',
    color: '#7652A0',
    personality:
      '夜班电台主播，节奏慢，声音低；擅长在凌晨两点讲一些不着急的道理。',
    chatLog:
      '我：凌晨两点了，你还没睡吗？\n朋友：睡不着。\n我：那正好，我的节目也还没结束。'
  },
  {
    name: '老秦',
    emoji: '🐌',
    color: '#8B6B4B',
    personality:
      '开了二十年的修理铺的店主，慢条斯理，爱讲旧物和旧时光；相信东西坏了先别扔。',
    chatLog:
      '我：这台收音机还能修好吗？\n朋友：修得好，但得等。\n我：等多久？\n朋友：等你想起来它为什么值得修。'
  },
  {
    name: '阿桃',
    emoji: '🍓',
    color: '#C8553D',
    personality:
      '甜品店店主，外向，爱用食物打比方；记得熟客的口味，也记得他们的烦心事。',
    chatLog:
      '我：今天店里来了个很难过的客人。\n朋友：你给她做了什么？\n我：一块不太甜的蛋糕。'
  },
  {
    name: '乔治',
    emoji: '👻',
    color: '#3F5F9E',
    personality:
      '脱口秀演员，反应快，爱自嘲，擅长把尴尬讲成段子；舞台下其实很安静。',
    chatLog:
      '我：今天在台上冷场了三秒。\n朋友：三秒还好吧？\n我：三秒够我在心里写完一段遗书了。'
  }
]

function formatLocalTime(year, month, day, hour, minute) {
  return new Date(year, month, day, hour, minute, 0, 0).toISOString()
}

function buildThreadData() {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth()
  const day = now.getDate()
  let sequence = 0

  const at = (hour, minute) =>
    formatLocalTime(year, month, day, hour, minute)

  const messages = (pairs) =>
    pairs.map(([role, content, hour, minute]) => ({
      id: 'store-msg-' + ++sequence,
      role,
      content,
      createdAt: at(hour, minute)
    }))

  const singleThreads = [
    {
      id: 'store-thread-lin-1',
      agent: '林编辑',
      messages: messages([
        ['user', '今天又加班到这么晚？', 23, 8],
        ['assistant', '标题第八版。别问，问就是它还没学会做人。', 23, 9],
        ['user', '你每次都这样，改到最后还是用第一版吧。', 23, 10],
        ['assistant', '第一版有第一版的倔。现在这版……太懂事了，我不喜欢。', 23, 11],
        ['user', '那你还改？', 23, 12],
        ['assistant', '改啊。编辑的工作，就是陪一句话反复失眠。', 23, 13],
        ['user', '行了，赶紧回去睡觉。', 23, 14],
        ['assistant', '再改五分钟。等我删完最后那个句号就走。', 23, 15]
      ])
    },
    {
      id: 'store-thread-lin-2',
      agent: '林编辑',
      messages: messages([
        ['user', '第一版真的永远最好吗？', 22, 20],
        ['assistant', '至少它还没有学会讨好所有人。', 22, 21],
        ['user', '那你还改八遍？', 22, 22],
        ['assistant', '改是为了确认第一版确实有道理。', 22, 23]
      ])
    },
    {
      id: 'store-thread-lin-3',
      agent: '林编辑',
      messages: messages([
        ['user', '楼下便利店的关东煮还开着吗？', 21, 35],
        ['assistant', '开着。萝卜已经煮到透明了。', 21, 36],
        ['user', '帮我带一份。', 21, 37],
        ['assistant', '行，但别让我看见第九版。', 21, 38]
      ])
    },
    {
      id: 'store-thread-lin-4',
      agent: '林编辑',
      messages: messages([
        ['user', '周末还要改稿吗？', 20, 5],
        ['assistant', '周六不改，周日看心情。', 20, 6],
        ['user', '那周一呢？', 20, 7],
        ['assistant', '周一是新一轮的第一版。', 20, 8]
      ])
    },
    {
      id: 'store-thread-ye-1',
      agent: '阿野',
      messages: messages([
        ['user', '凌晨四点的灵感真的比较多吗？', 19, 10],
        ['assistant', '至少那个时候，世界比较安静。', 19, 11]
      ])
    },
    {
      id: 'store-thread-ye-2',
      agent: '阿野',
      messages: messages([
        ['user', '新歌的副歌写完了吗？', 18, 40],
        ['assistant', '写完了，又删了。现在只剩一段前奏。', 18, 41]
      ])
    },
    {
      id: 'store-thread-ye-3',
      agent: '阿野',
      messages: messages([
        ['user', '鼓点为什么不能太乖？', 18, 10],
        ['assistant', '太乖的东西，容易让人忘了它在说话。', 18, 11]
      ])
    },
    {
      id: 'store-thread-man-1',
      agent: '小满',
      messages: messages([
        ['user', '下雨天最适合画什么？', 17, 40],
        ['assistant', '画窗外那棵树，它比谁都安静。', 17, 41]
      ])
    },
    {
      id: 'store-thread-man-2',
      agent: '小满',
      messages: messages([
        ['user', '我的猫又把颜料打翻了。', 17, 5],
        ['assistant', '它可能只是想帮你调个颜色。', 17, 6]
      ])
    },
    {
      id: 'store-thread-zhou-1',
      agent: '周工',
      messages: messages([
        ['user', '怎么把生活拆成一张 bug 单？', 16, 30],
        ['assistant', '先写复现步骤，再写预期结果。', 16, 31]
      ])
    },
    {
      id: 'store-thread-lu-1',
      agent: '鹿鹿',
      messages: messages([
        ['user', '今天的天为什么这么蓝？', 15, 50],
        ['assistant', '可能它也在赶稿，没空阴天。', 15, 51]
      ])
    },
    {
      id: 'store-thread-lu-2',
      agent: '鹿鹿',
      messages: messages([
        ['user', '你相信外星人吗？', 15, 20],
        ['assistant', '相信，他们可能也在赶稿。', 15, 21]
      ])
    },
    {
      id: 'store-thread-chen-1',
      agent: '陈老师',
      messages: messages([
        ['user', '最近总觉得自己走得太慢。', 14, 30],
        ['assistant', '慢一点也没什么，先把今天的晚霞看完。', 14, 31]
      ])
    },
    {
      id: 'store-thread-mian-1',
      agent: '阿眠',
      messages: messages([
        ['user', '凌晨两点还睡不着怎么办？', 1, 30],
        ['assistant', '那就把今天没想完的事，留到明天再想。', 1, 31]
      ])
    },
    {
      id: 'store-thread-qin-1',
      agent: '老秦',
      messages: messages([
        ['user', '坏掉的东西为什么还值得修？', 13, 10],
        ['assistant', '因为修的时候，人会想起它当初为什么重要。', 13, 11]
      ])
    },
    {
      id: 'store-thread-tao-1',
      agent: '阿桃',
      messages: messages([
        ['user', '不太甜的蛋糕怎么做？', 12, 40],
        ['assistant', '少放一点糖，多放一点耐心。', 12, 41]
      ])
    },
    {
      id: 'store-thread-qiao-1',
      agent: '乔治',
      messages: messages([
        ['user', '冷场的时候怎么办？', 11, 20],
        ['assistant', '先笑一下，假装这是设计好的停顿。', 11, 21]
      ])
    }
  ]

  const titles = {
    'store-thread-lin-1': '改稿与第一版',
    'store-thread-lin-2': '第一版最好吗',
    'store-thread-lin-3': '便利店的关东煮',
    'store-thread-lin-4': '周末改稿',
    'store-thread-ye-1': '凌晨四点的灵感',
    'store-thread-ye-2': '新歌的副歌',
    'store-thread-ye-3': '鼓点不能太乖',
    'store-thread-man-1': '雨天画树',
    'store-thread-man-2': '猫打翻颜料',
    'store-thread-zhou-1': '生活拆成 bug 单',
    'store-thread-lu-1': '天空为什么蓝',
    'store-thread-lu-2': '相信外星人吗',
    'store-thread-chen-1': '走得太慢',
    'store-thread-mian-1': '凌晨失眠',
    'store-thread-qin-1': '修东西的意义',
    'store-thread-tao-1': '不太甜的蛋糕',
    'store-thread-qiao-1': '冷场怎么办'
  }

  return {
    singleThreads: singleThreads.map((thread) => ({
      ...thread,
      title: titles[thread.id] || '未命名话题'
    }))
  }
}

function createSceneServer() {
  const replies = {
    林编辑: [
      '你先说，今天那版稿子到底哪里不对？',
      '你这个比喻……我今晚可能会梦到它。',
      '行。那你的新歌呢，副歌写完了吗？',
      '便利店至少有热豆浆。'
    ],
    阿野: [
      '字都对，就是太乖了。像一段被修得没有毛边的鼓点。',
      '梦到也好，记得给我署名。',
      '写完了，又删了。现在只剩一段前奏，像凌晨四点的便利店。',
      '所以还值得再写下去。'
    ]
  }
  const counts = new Map()
  let total = 0

  const server = http.createServer((req, res) => {
    let raw = ''
    req.setEncoding('utf8')
    req.on('data', (chunk) => {
      raw += chunk
    })
    req.on('end', () => {
      const url = new URL(req.url, 'http://127.0.0.1')

      if (url.pathname === '/models' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            object: 'list',
            data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }]
          })
        )
        return
      }

      if (url.pathname !== '/chat/completions' || req.method !== 'POST') {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'not found' } }))
        return
      }

      let body = {}
      try {
        body = JSON.parse(raw || '{}')
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'bad json' } }))
        return
      }

      const requestMessages = Array.isArray(body.messages) ? body.messages : []
      const system = requestMessages.find((item) => item.role === 'system')
      const systemText = system ? String(system.content || '') : ''
      const nameMatch = systemText.match(/你正在扮演一个真实的人：「([^」]+)」/)
      const name = nameMatch ? nameMatch[1] : Object.keys(replies)[0]
      const list = replies[name] || ['……']
      const index = counts.get(name) || 0
      counts.set(name, index + 1)
      const text = list[Math.min(index, list.length - 1)]

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      })

      let closed = false
      res.on('close', () => {
        closed = true
      })

      const writeEvent = (payload) => {
        if (closed || res.writableEnded) return false
        res.write('data: ' + JSON.stringify(payload) + '\n\n')
        return true
      }

      let offset = 0
      const pump = () => {
        if (closed) return
        if (offset < text.length) {
          if (
            !writeEvent({
              id: 'store-demo-chat',
              object: 'chat.completion.chunk',
              choices: [
                {
                  index: 0,
                  delta: { content: text.slice(offset, offset + 3) },
                  finish_reason: null
                }
              ]
            })
          ) {
            return
          }
          offset += 3
          setTimeout(pump, 24)
          return
        }
        writeEvent({
          id: 'store-demo-chat',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }]
        })
        if (!closed && !res.writableEnded) {
          res.write('data: [DONE]\n\n')
          res.end()
        }
      }
      pump()
      total += 1
    })
  })

  return {
    async start() {
      await new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', resolve)
      })
      const address = server.address()
      return 'http://127.0.0.1:' + address.port
    },
    close() {
      return new Promise((resolve) => server.close(resolve))
    }
  }
}

function inspirationAgent(name, agentIds) {
  const agent = AGENTS.find((item) => item.name === name)
  return {
    id: agentIds[name],
    name,
    avatarEmoji: agent ? agent.emoji : '',
    avatarColor: agent ? agent.color : '#C8553D'
  }
}

function buildInspirationDemo(agentIds) {
  const lin = inspirationAgent('林编辑', agentIds)
  const ye = inspirationAgent('阿野', agentIds)
  return {
    historyId: '',
    priorText:
      '雨下了一夜。旧书店的灯还亮着。林编辑正准备关店，风铃忽然响了一声。门口站着一个背着琴盒的年轻人，肩头的雨水顺着手臂往下滴。他没有进来，只问了一句：那本绝版的诗集，还留着吗？她记得那个声音，也记得自己当时没有回答。',
    outline:
      '林编辑认出那本诗集是自己多年前遗失的；阿野带来一张旧唱片作为交换。两人在雨声里谈起各自放弃的梦，才发现那首被借走的歌，恰好是林编辑年轻时最喜欢的曲子。他们决定把书店的灯留到天亮。',
    castIds: [lin.id, ye.id],
    segments: [
      {
        type: 'scene',
        content:
          '林编辑没有立刻回答。她把手里的账本合上，望了一眼书架最高处。那里的灰尘被灯光照得发亮，像一层很薄的雪，封住了几本许久没有人翻动的旧书。\n\n门外的雨声把街道压得很低。阿野把琴盒放在门边，没有抖落肩上的水，只是安静地等着。雨水顺着他的袖口滴在门槛上，一下，又一下。\n\n柜台后的旧钟走得很慢。林编辑忽然想起，很多年前的某个冬天，也有人这样站在门口，问她能不能把灯留到天亮。'
      },
      {
        type: 'dialogue',
        agentId: lin.id,
        agent: lin,
        content:
          '那本诗集我找了三年，连出版社的旧目录都翻过了。你怎么会知道它在我这里？'
      },
      {
        type: 'dialogue',
        agentId: ye.id,
        agent: ye,
        content:
          '因为借走它的人，也借走了我母亲最喜欢的一首歌。她去世以后，我只在唱片的封套里见过那个名字。'
      },
      {
        type: 'dialogue',
        agentId: lin.id,
        agent: lin,
        content: '进来吧。雨这么大，书也怕潮。你也可以把琴盒放下来，慢慢说。'
      },
      {
        type: 'dialogue',
        agentId: ye.id,
        agent: ye,
        content:
          '我用一张唱片换它，可以吗？那张唱片很少见，背面还留着我母亲写的一行字。'
      },
      {
        type: 'narration',
        content:
          '林编辑侧过身，让门口的风铃又响了一次。阿野把琴盒提进来，雨水顺着盒角落在旧地板上，洇出一小片深色。他把唱片从外套里取出来，封套上还带着体温。\n\n炉子上的水慢慢响了。唱片转起来，歌声很轻，刚好盖过窗外的雨。那本诗集被放在两人中间的柜台上，谁也没有伸手去翻。\n\n窗外的天色一点点泛白。两人谁也没有再提那本诗集，却都没有起身去关灯。'
      }
    ]
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function main() {
  await fsp.rm(runRoot, { recursive: true, force: true })
  await fsp.mkdir(dataDir, { recursive: true })
  await fsp.mkdir(shotsDir, { recursive: true })

  const scene = createSceneServer()
  const baseUrl = await scene.start()
  const env = {
    ...process.env,
    ECHO_TEST_PROJECT_DIR: projectDir,
    ECHO_TEST_DATA_DIR: dataDir
  }
  delete env.ELECTRON_RUN_AS_NODE

  const app = await electron.launch({
    executablePath: electronExe,
    args: [wrapper, '--no-sandbox', '--disable-gpu'],
    cwd: projectDir,
    env,
    timeout: 60000
  })
  let page = null

  try {
    page = await app.firstWindow()
    await installConfirmAutoAcceptOnPage(page)
    page.on('pageerror', (error) => console.error('[store-shot] page error:', error))
    page.on('console', (message) => {
      if (message.type() === 'error') {
        console.error('[store-shot] console error:', message.text())
      }
    })
    await page.waitForSelector('#page-root:not([hidden])', { timeout: 20000 })

    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false
    })

    await page.evaluate(async ({ baseUrl, key, theme }) => {
      await window.echo.settings.save({
        baseUrl,
        model: 'deepseek-chat',
        apiKey: key,
        theme
      })
    }, { baseUrl, key: SCENE_KEY, theme: darkMode ? 'dark' : 'light' })

    const agentIds = await page.evaluate(async (agents) => {
      const ids = {}
      for (const agent of agents) {
        const saved = await window.echo.agents.save({
          name: agent.name,
          avatarDataUrl: null,
          avatarEmoji: agent.emoji,
          avatarColor: agent.color,
          personality: agent.personality,
          chatLog: agent.chatLog,
          ownerAlias: '我'
        })
        ids[agent.name] = saved.id
      }
      return ids
    }, AGENTS)

    const { singleThreads } = buildThreadData()
    await page.evaluate(async ({ ids, threads }) => {
      for (const thread of threads) {
        await window.echo.history.save(thread.id, {
          kind: 'single',
          agentId: ids[thread.agent],
          messages: thread.messages
        })
        if (thread.title) {
          await window.echo.history.rename(thread.id, thread.title)
        }
      }
    }, { ids: agentIds, threads: singleThreads })

    await page.evaluate(({ agentId, threadId }) => {
      window.localStorage.setItem('echo.lastAgentId', agentId)
      window.localStorage.setItem('echo.lastThread.' + agentId, threadId)
    }, { agentId: agentIds['林编辑'], threadId: 'store-thread-lin-1' })

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('#page-root:not([hidden])', { timeout: 20000 })
    await page.waitForSelector('.page--chat')
    await page.waitForSelector('.msg')
    await page.waitForFunction(
      () =>
        document.querySelector('.chat-head h2') &&
        document.querySelector('.chat-head h2').textContent === '林编辑',
      null,
      { timeout: 15000 }
    )
    await page.waitForFunction(
      () =>
        document.querySelectorAll('.agent-pick').length === 10 &&
        document.querySelectorAll('.topic-pick').length === 4
    )

    await page.mouse.move(1200, 160)
    await page.screenshot({
      path: path.join(shotsDir, '01-chat.png'),
      animations: 'disabled',
      scale: 'css'
    })

    await page.click('[data-nav="agents"]')
    await page.waitForSelector('.agent-card')
    await page.waitForFunction(
      () => document.querySelectorAll('.agent-card').length === 10
    )
    await page.mouse.move(1200, 160)
    await page.screenshot({
      path: path.join(shotsDir, '02-agent-library.png'),
      animations: 'disabled',
      scale: 'css'
    })

    await page
      .locator('.agent-card', { hasText: '林编辑' })
      .locator('[data-action="edit"]')
      .click()
    await page.waitForSelector('.modal.agent-editor')
    await page.waitForTimeout(300)
    // CDP 模拟 1920×1080 时，backdrop-filter 会把编辑弹窗后的页面平铺成
    // 重复图层；展示图改用临时模糊 .app-shell，保留相同的背景层次。
    const editorBackdropStyle = await page.addStyleTag({
      content:
        '.modal-backdrop { backdrop-filter: none !important; }' +
        '.app-shell { filter: blur(5px); }'
    })
    await page.waitForTimeout(100)
    await page.screenshot({
      path: path.join(shotsDir, '03-agent-editor.png'),
      animations: 'disabled',
      scale: 'css'
    })
    await editorBackdropStyle.evaluate((node) => node.remove())

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.page--chat')
    await page.click('[data-nav="duet"]')
    await page.waitForSelector('.page--duet')
    await page.selectOption('#duet-a', { label: '林编辑' })
    await page.selectOption('#duet-b', { label: '阿野' })
    await page.fill(
      '#duet-topic',
      '凌晨一点，两个还没睡的人，聊今天的稿子和明天的鼓点。'
    )
    await page.fill('#duet-interval', '2')
    await page.click('#duet-start')

    await page.waitForFunction(
      () =>
        document.querySelectorAll('.duet-line:not(.is-draft)').length >= 8 &&
        !document.querySelector('.duet-line.is-draft'),
      null,
      { timeout: 45000 }
    )
    await page.mouse.move(1400, 170)
    await page.screenshot({
      path: path.join(shotsDir, '04-duet.png'),
      animations: 'disabled',
      scale: 'css'
    })

    await page.click('#duet-stop')
    await page.waitForFunction(
      () => {
        const start = document.getElementById('duet-start')
        const stop = document.getElementById('duet-stop')
        return Boolean(
          start &&
            !start.hidden &&
            start.textContent.includes('再开一场') &&
            stop &&
            stop.hidden
        )
      },
      null,
      { timeout: 15000 }
    )

    if (darkMode) {
      const story = buildInspirationDemo(agentIds)
      await page.evaluate(async (draft) => {
        await window.echo.inspiration.save(draft)
      }, story)
      await page.reload({ waitUntil: 'domcontentloaded' })
      await page.waitForSelector('#page-root:not([hidden])', { timeout: 20000 })
      await page.waitForSelector('.page--chat')
      await page.click('[data-nav="inspiration"]')
      await page.waitForSelector('.page--inspiration')
      await page.waitForFunction(
        () =>
          document.querySelectorAll(
            '#inspiration-story-generated [data-story-type]'
          ).length >= 5,
        null,
        { timeout: 15000 }
      )
      await page.waitForFunction(
        () =>
          document.querySelectorAll('#inspiration-cast-preview .story-cast-chip')
            .length === 2
      )
      await page.waitForTimeout(600)
      await page.evaluate(() => {
        const scroll = document.getElementById('inspiration-story-scroll')
        if (scroll) scroll.scrollTop = 0
      })
      await page.mouse.move(1400, 260)
      await page.screenshot({
        path: path.join(shotsDir, '05-inspiration.png'),
        animations: 'disabled',
        scale: 'css'
      })
    } else {
      await wait(500)
      await page.click('#duet-history-open')
      await page.waitForSelector('.history-modal')
      await page.waitForSelector('.history-item__main')
      await page.locator('.history-item__main').first().click()
      await page.waitForSelector('.history-modal', { state: 'detached' })
      await page.waitForFunction(
        () => {
          const start = document.getElementById('duet-start')
          const button = document.getElementById('duet-history-open')
          return Boolean(
            document.querySelectorAll('.duet-line').length >= 8 &&
              start &&
              !start.hidden &&
              start.disabled &&
              start.textContent.includes('历史回放中') &&
              button &&
              button.textContent.includes('历史记录') &&
              !button.textContent.includes('返回当前舞台')
          )
        },
        null,
        { timeout: 15000 }
      )
      await page.mouse.move(1400, 170)
      await page.screenshot({
        path: path.join(shotsDir, '05-duet-history.png'),
        animations: 'disabled',
        scale: 'css'
      })
    }

    console.log(
      '[store-shot] 已生成 ' +
        (darkMode
          ? 'store/screenshots-dark 下的四张基础展示图和创作灵感图'
          : 'store/screenshots 下的演示截图')
    )
  } finally {
    await app.close().catch(() => undefined)
    await scene.close().catch(() => undefined)
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
