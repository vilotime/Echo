'use strict'

/**
 * 补充端到端测试：空状态入口、头像上传、reasoner 参数、删除清理对话、
 * 非法导入、无 Key 双人剧场、阻止外部导航。
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')
const { _electron: electron } = require('playwright-core')
const { createMockServer, TEST_KEY } = require('./mock-deepseek')
const { installConfirmAutoAcceptOnPage } = require('./confirm-helper')

const projectDir = path.resolve(__dirname, '..')
// 在普通 Node 进程里 require('electron') 返回已安装的 Electron 可执行文件路径。
const electronExe = require('electron')
const wrapper = path.join(__dirname, 'test-main.js')
const runRoot = path.join(__dirname, 'runs-extra')
const dataDir = path.join(runRoot, 'data')
const shotsDir = path.join(__dirname, 'shots')
const avatarSource = path.join(runRoot, 'avatar-source.png')

const results = []
let currentStep = ''

function log(message) {
  console.log('[extra] ' + message)
}

async function step(name, fn) {
  currentStep = name
  const started = Date.now()
  log('BEGIN ' + name)
  await fn()
  results.push({ name, ok: true, ms: Date.now() - started })
  log('PASS  ' + name + ' (' + (Date.now() - started) + ' ms)')
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function historyIndex() {
  return readJson(path.join(dataDir, 'history', 'index.json'))
}

function readThreadDocument(id) {
  return readJson(path.join(dataDir, 'history', 'threads', id + '.json'))
}

async function waitFor(predicate, description, timeout = 10000, interval = 100) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (await predicate()) return
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
  throw new Error('等待超时：' + description)
}

async function main() {
  await fsp.rm(runRoot, { recursive: true, force: true })
  await fsp.mkdir(dataDir, { recursive: true })
  await fsp.mkdir(shotsDir, { recursive: true })

  const mock = createMockServer()
  const { baseUrl } = await mock.start()
  mock.baseUrl = baseUrl

  const env = {
    ...process.env,
    ECHO_TEST_PROJECT_DIR: projectDir,
    ECHO_TEST_DATA_DIR: dataDir
  }
  delete env.ELECTRON_RUN_AS_NODE

  let app
  let page
  const pageErrors = []
  const consoleErrors = []

  async function attach(instance) {
    const first = await instance.firstWindow()
    await installConfirmAutoAcceptOnPage(first)
    first.on('pageerror', (error) => pageErrors.push(String((error && error.stack) || error)))
    first.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    return first
  }

  try {
    await step('旧版单人对话自动迁移为话题', async () => {
      const legacyDir = path.join(runRoot, 'legacy-data')
      await fsp.mkdir(legacyDir, { recursive: true })
      const legacyAgent = {
        id: 'legacy-agent-001',
        name: '迁移测试',
        avatarDataUrl: null,
        avatarEmoji: '📦',
        avatarColor: '#C8553D',
        personality: '旧数据的身份与人物设定。',
        chatLog: '我：旧语料。',
        ownerAlias: '我',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z'
      }
      const legacyMessages = [
        {
          id: 'legacy-msg-1',
          role: 'user',
          content: '旧话题第一句',
          createdAt: '2026-01-01T00:01:00.000Z'
        },
        {
          id: 'legacy-msg-2',
          role: 'assistant',
          content: '旧话题回复',
          createdAt: '2026-01-01T00:02:00.000Z'
        }
      ]
      await fsp.writeFile(
        path.join(legacyDir, 'agents.json'),
        JSON.stringify([legacyAgent], null, 2),
        'utf8'
      )
      await fsp.writeFile(
        path.join(legacyDir, 'chats.json'),
        JSON.stringify({ [legacyAgent.id]: legacyMessages }, null, 2),
        'utf8'
      )

      const legacyApp = await electron.launch({
        executablePath: electronExe,
        args: [wrapper, '--no-sandbox', '--disable-gpu'],
        cwd: projectDir,
        env: Object.assign({}, env, { ECHO_TEST_DATA_DIR: legacyDir }),
        timeout: 60000
      })
      try {
        const legacyPage = await legacyApp.firstWindow()
        await installConfirmAutoAcceptOnPage(legacyPage)
        await legacyPage.waitForSelector('#page-root:not([hidden])', {
          timeout: 20000
        })
        await legacyPage.waitForSelector('.msg')
        const state = await legacyPage.evaluate(() => ({
          agent: (document.querySelector('.chat-head h2') || {}).textContent || '',
          topic: (document.querySelector('.chat-head__topic') || {}).textContent || '',
          titles: Array.from(document.querySelectorAll('.topic-pick__title')).map(
            (node) => node.textContent
          ),
          messages: Array.from(document.querySelectorAll('.msg .bubble')).map(
            (node) => node.textContent
          )
        }))
        assert.equal(state.agent, '迁移测试')
        assert.equal(state.topic, '旧话题第一句')
        assert.deepEqual(state.titles, ['旧话题第一句'])
        assert.deepEqual(state.messages, ['旧话题第一句', '旧话题回复'])

        const migratedIndex = readJson(
          path.join(legacyDir, 'history', 'index.json')
        )
        assert.equal(migratedIndex.threads.length, 1)
        const migrated = migratedIndex.threads[0]
        assert.equal(migrated.kind, 'single')
        assert.equal(migrated.agentId, legacyAgent.id)
        assert.equal(migrated.agent.name, '迁移测试')
        assert.equal(migrated.title, '旧话题第一句')
        const migratedDocument = readJson(
          path.join(legacyDir, 'history', 'threads', migrated.id + '.json')
        )
        assert.equal(migratedDocument.messages.length, 2)
        assert.equal(migratedDocument.messages[0].content, '旧话题第一句')
        assert.equal(migratedDocument.messages[1].content, '旧话题回复')
      } finally {
        await legacyApp.close().catch(() => undefined)
      }
    })

    app = await electron.launch({
      executablePath: electronExe,
      args: [wrapper, '--no-sandbox', '--disable-gpu'],
      cwd: projectDir,
      env,
      timeout: 60000
    })
    page = await attach(app)
    await page.waitForSelector('#page-root:not([hidden])', { timeout: 20000 })

    await step('空状态「去智能体库」直接打开新建弹窗', async () => {
      await page.waitForSelector('#chat-empty-create')
      assert.match(await page.textContent('#chat-empty-create'), /去智能体库|智能体库/)
      const emptyCopy = await page.textContent('.page--chat .empty-state')
      assert.match(emptyCopy, /智能体库/)
      assert.equal(emptyCopy.includes('档案库'), false)
      // 用当前界面截图作为后续头像上传测试的合法 PNG 源文件。
      await page.screenshot({ path: avatarSource })
      await page.click('#chat-empty-create')
      await page.waitForSelector('.agent-editor')
      const editorState = await page.evaluate(() => ({
        page: document.querySelector('.page--agents') ? 'agents' : 'other',
        heading: document.getElementById('agent-editor-title').textContent,
        scrollTop: document.querySelector('.modal-body').scrollTop,
        activeId: document.activeElement && document.activeElement.id
      }))
      assert.equal(editorState.page, 'agents')
      assert.equal(editorState.heading, '创建智能体')
      assert.equal(editorState.scrollTop, 0, '打开编辑器时不应把头像预览滚出视野')
      assert.equal(editorState.activeId, 'editor-name')
      await page.screenshot({ path: path.join(shotsDir, '07-editor-top.png') })
    })

    await step('头像上传失败：结果弹窗且不显示红色内联错误', async () => {
      const badFile = path.join(runRoot, 'not-image.txt')
      await fsp.writeFile(badFile, 'not an image', 'utf8')
      await page.evaluate(() => {
        window.__echoNoticeAutoAccept = false
        window.__echoNotices = []
      })
      await page.setInputFiles('#editor-file', badFile)
      await page.waitForFunction(() => {
        const dialog = document.querySelector('dialog.notice-dialog[open]')
        return Boolean(
          dialog &&
            dialog.querySelector('.notice-card--error') &&
            /PNG|JPEG|WebP/.test(dialog.textContent)
        )
      })
      assert.match(
        await page.textContent('dialog.notice-dialog[open] .confirm-message'),
        /PNG|JPEG|WebP/
      )
      const avatarHint = await page.evaluate(() => {
        const hint = document.getElementById('editor-avatar-hint')
        return {
          className: hint.className,
          text: hint.textContent
        }
      })
      assert.equal(
        avatarHint.className.includes('hint--danger'),
        false,
        '头像上传失败时不应保留红色内联提示'
      )
      assert.match(avatarHint.text, /当前头像保持不变/)
      await page.click('dialog.notice-dialog[open] [data-notice-ok]')
      await page.waitForSelector('dialog.notice-dialog[open]', {
        state: 'detached'
      })
      await page.evaluate(() => {
        window.__echoNoticeAutoAccept = true
      })
    })

    await step('头像上传：裁切并压缩为 WebP', async () => {
      await page.fill('#editor-name', '头像测试')
      await page.fill('#editor-owner', '我')
      await page.fill('#editor-personality', '喜欢用图片当头像。')
      await page.click('#editor-sample')
      await page.setInputFiles('#editor-file', avatarSource)
      await page.waitForFunction(() =>
        document.getElementById('editor-avatar-hint').textContent.includes('图片已处理')
      )
      const previewSrc = await page.getAttribute('#editor-avatar-preview img', 'src')
      assert.match(previewSrc, /^data:image\/webp;base64,/)
      assert.equal(await page.isVisible('#editor-remove-image'), true)
      await page.click('#editor-save')
      await page.waitForSelector('.agent-editor', { state: 'detached' })
      await page.waitForSelector('.agent-card')
      const agents = readJson(path.join(dataDir, 'agents.json'))
      assert.equal(agents.length, 1)
      assert.match(agents[0].avatarDataUrl, /^data:image\/webp;base64,/)
      assert.ok(agents[0].avatarDataUrl.length < 2_000_000)
      assert.equal(await page.locator('.agent-card .avatar--image img').count(), 1)
    })

    await step('创建第二个智能体并配置 reasoner', async () => {
      await page.click('#new-agent-btn')
      await page.waitForSelector('.agent-editor')
      await page.fill('#editor-name', '普通测试')
      await page.fill('#editor-personality', '冷静。')
      await page.click('#editor-sample')
      await page.click('#editor-save')
      await page.waitForSelector('.agent-editor', { state: 'detached' })
      await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 2)

      await page.click('[data-nav="settings"]')
      await page.waitForSelector('#settings-form')
      await page.fill('#settings-base-url', baseUrl)
      await page.selectOption('#settings-model', 'deepseek-reasoner')
      await page.fill('#settings-api-key', TEST_KEY)
      await page.evaluate(() => {
        window.__echoNotices = []
      })
      await page.click('#settings-save')
      await page.waitForFunction(() =>
        (window.__echoNotices || []).some((notice) =>
          notice.message.includes('设置已保存')
        )
      )
    })

    await step('reasoner 不发送 temperature；对话记录写入历史话题', async () => {
      await page.click('[data-nav="chat"]')
      await page.waitForSelector('#chat-input')
      await page.fill('#chat-input', 'reasoner 测试')
      await page.click('#chat-send')
      await page.waitForFunction(() =>
        !document.querySelector('.msg--streaming') &&
        document.querySelectorAll('.msg--assistant').length === 1
      )
      const state = await (await fetch(baseUrl + '/__state')).json()
      const lastRequest = state.requests.filter((item) => item.mode === 'chat').pop()
      assert.equal(lastRequest.model, 'deepseek-reasoner')
      assert.equal(Object.prototype.hasOwnProperty.call(lastRequest, 'temperature'), false)
      assert.equal(lastRequest.max_tokens, 700)
      const agentA = readJson(path.join(dataDir, 'agents.json'))[0]
      await waitFor(() => {
        const threads = historyIndex().threads.filter(
          (thread) => thread.kind === 'single' && thread.agentId === agentA.id
        )
        return threads.some((thread) => thread.messageCount >= 2)
      }, '单人话题写入历史')
      await waitFor(() => {
        const threads = historyIndex().threads.filter(
          (thread) => thread.kind === 'single' && thread.agentId === agentA.id
        )
        return threads.some((thread) => thread.title === '推理模式测试')
      }, 'reasoner 话题标题总结写入历史')
      const thread = historyIndex().threads.find(
        (item) => item.kind === 'single' && item.agentId === agentA.id
      )
      assert.ok(thread)
      assert.equal(thread.title, '推理模式测试')
      assert.equal(readThreadDocument(thread.id).messages.length, 2)
      const titleState = await (await fetch(baseUrl + '/__state')).json()
      const titleRequest = titleState.requests
        .filter((item) => item.mode === 'title')
        .pop()
      assert.ok(titleRequest)
      assert.equal(titleRequest.model, 'deepseek-reasoner')
      assert.equal(
        Object.prototype.hasOwnProperty.call(titleRequest, 'temperature'),
        false
      )
      assert.equal(titleRequest.max_tokens, 128)
    })

    await step('创作灵感：填写前文概要与小说提纲、选角、自动续写并保存历史', async () => {
      const agents = readJson(path.join(dataDir, 'agents.json'))
      assert.ok(agents.length >= 2)
      const firstAgent = agents[0]
      const secondAgent = agents[1]
      const priorText =
        '雨下了一夜。林晚推开旧书店的门，柜台后的人影抬起头，把一封没有署名的信推向她。'
      const outlineText =
        '林晚在旧书店发现一封没有署名的信。信里提到她失踪多年的父亲，以及地下室那扇从未打开的铁门。她决定先弄清信是谁写的，再决定是否打开地下室。'

      await page.click('[data-nav="inspiration"]')
      await page.waitForSelector('.page--inspiration')
      await page.waitForSelector('#inspiration-prior-trigger')
      assert.equal(await page.locator('.story-cast').count(), 0)
      assert.equal(
        await page.locator('.inspiration-console .console-footnote').count(),
        0
      )
      assert.equal(
        await page.locator('.story-prior-field .hint').count(),
        0
      )
      assert.match(
        await page.textContent('#inspiration-prior-field .field-label'),
        /前文概要/
      )
      assert.match(
        await page.textContent('#inspiration-outline-field .field-label'),
        /小说提纲（可选）/
      )
      assert.match(
        await page.textContent('.page--inspiration .page-desc'),
        /前文概要与小说提纲/
      )
      assert.equal(await page.locator('#inspiration-outline-trigger').count(), 1)
      assert.match(
        await page.textContent('#inspiration-outline-preview'),
        /点击打开窗口输入/
      )
      assert.equal(
        await page.locator('.story-cast-field .field__head .hint').count(),
        0,
        '登场角色字段不应再显示自动决定发言顺序的提示'
      )
      const inspirationConsoleCopy = await page.textContent(
        '.inspiration-console'
      )
      assert.equal(inspirationConsoleCopy.includes('只在左侧显示'), false)
      assert.equal(
        inspirationConsoleCopy.includes('谁先开口由场景自动决定'),
        false
      )
      assert.equal(
        inspirationConsoleCopy.includes('旁白只在续写过程中插入'),
        false
      )
      assert.equal(inspirationConsoleCopy.includes('大窗口'), false)
      assert.match(
        await page.textContent('#inspiration-prior-preview'),
        /点击打开窗口输入/
      )
      assert.match(
        await page.textContent('#inspiration-cast-preview'),
        /点击打开窗口多选/
      )
      assert.equal(await page.locator('#inspiration-reset').count(), 0)
      assert.equal(await page.locator('#inspiration-new-story').count(), 1)
      assert.equal(await page.locator('#inspiration-history-open').count(), 1)
      assert.equal(await page.locator('#inspiration-export').count(), 1)
      assert.equal(
        await page.locator('#inspiration-export-polished').count(),
        1,
        '创作灵感应提供单独的润色导出入口'
      )
      assert.deepEqual(
        await page.evaluate(() =>
          Array.from(
            document.querySelectorAll('.page--inspiration .page-actions > button')
          ).map((button) => button.id)
        ),
        [
          'inspiration-new-story',
          'inspiration-history-open',
          'inspiration-export',
          'inspiration-export-polished'
        ]
      )
      assert.ok(
        (
          await page.evaluate(() =>
            Array.from(
              document.querySelectorAll('.page--inspiration .page-actions > button')
            ).map((button) => button.className)
          )
        ).every((name) => name === 'btn btn-ghost btn-small'),
        '新建故事应与历史记录、普通导出、润色导出按钮样式一致'
      )
      assert.equal(
        await page.locator('.inspiration-console .field-label em').count(),
        0,
        '创作灵感的必填字样应与其他界面统一为不显示'
      )

      await page.click('#inspiration-generate')
      await page.waitForSelector('.inspiration-prior-modal')
      assert.equal(
        await page.textContent('.inspiration-prior-modal h2'),
        '前文概要'
      )
      assert.equal(
        await page.locator('.inspiration-prior-modal .field-label em').count(),
        0,
        '前文概要弹窗不应显示必填字样'
      )
      assert.match(
        await page.textContent('.inspiration-prior-modal .field-label'),
        /前文概要/
      )
      assert.equal(
        (await page.textContent('.inspiration-prior-modal')).includes(
          '只在左侧显示'
        ),
        false
      )
      assert.equal(
        await page.locator('.story-prior-field.is-invalid').count(),
        1,
        '前文为空时应直接在字段上标记'
      )
      assert.equal(
        await page.locator('.story-cast-field.is-invalid').count(),
        1,
        '未选择角色时应直接在角色字段上标记'
      )
      assert.equal(
        await page.locator('.story-outline-field.is-invalid').count(),
        0,
        '小说提纲应为可选，不参与必填校验'
      )
      assert.match(
        await page.textContent('.story-prior-field .field-error'),
        /请先粘贴/
      )
      assert.match(
        await page.textContent('.story-cast-field .field-error'),
        /至少选择一个/
      )
      assert.match(
        await page.textContent('.inspiration-prior-modal .field-error'),
        /请先粘贴/
      )
      await page.fill('#inspiration-prior-modal-input', priorText)
      assert.equal(
        await page.locator('.story-prior-field.is-invalid').count(),
        0
      )
      await page.click(
        '.inspiration-prior-modal .modal-foot [data-prior-close]'
      )
      await page.waitForSelector('.inspiration-prior-modal', {
        state: 'detached'
      })
      assert.equal(
        await page.locator('#inspiration-source').count(),
        0,
        '前文不应在右侧重复展示'
      )

      await page.click('#inspiration-outline-trigger')
      await page.waitForSelector('.inspiration-outline-modal')
      assert.equal(
        await page.textContent('.inspiration-outline-modal h2'),
        '小说提纲'
      )
      await page.fill('#inspiration-outline-modal-input', outlineText)
      await page.click(
        '.inspiration-outline-modal .modal-foot [data-outline-close]'
      )
      await page.waitForSelector('.inspiration-outline-modal', {
        state: 'detached'
      })
      assert.ok(
        (await page.textContent('#inspiration-outline-preview')).includes(
          '林晚在旧书店发现一封'
        )
      )

      await page.click('#inspiration-cast-trigger')
      await page.waitForSelector('.inspiration-cast-modal')
      assert.equal(
        await page.locator('.inspiration-cast-modal .field-label em').count(),
        0,
        '登场角色弹窗不应显示必填字样'
      )
      assert.equal(
        await page
          .locator('.inspiration-cast-modal .story-cast:focus-within')
          .count(),
        0,
        '打开角色弹窗时不应默认高亮第一个角色'
      )
      const castModalCopy = await page.textContent(
        '.inspiration-cast-modal'
      )
      assert.equal(castModalCopy.includes('谁先开口由场景自动决定'), false)
      assert.equal(castModalCopy.includes('旁白只在续写过程中插入'), false)
      assert.equal(castModalCopy.includes('不参与前文'), false)
      assert.equal(
        castModalCopy.includes('选择顺序不影响发言顺序'),
        false,
        '角色选择弹窗底部不应再显示旧的发言顺序提示'
      )
      assert.match(
        castModalCopy,
        /允许根据场景自动添加临时角色/,
        '角色选择弹窗底部应提供自动补充临时角色选项'
      )
      assert.equal(
        await page.locator('#inspiration-allow-extra-cast-modal').count(),
        1
      )
      assert.equal(
        await page.isChecked('#inspiration-allow-extra-cast-modal'),
        false,
        '自动补充临时角色选项应默认关闭'
      )
      await page.check('#inspiration-allow-extra-cast-modal')
      assert.equal(
        await page.isChecked('#inspiration-allow-extra-cast-modal'),
        true
      )
      await page.uncheck('#inspiration-allow-extra-cast-modal')
      assert.equal(
        await page.isChecked('#inspiration-allow-extra-cast-modal'),
        false
      )
      assert.equal(
        await page.locator('.inspiration-cast-modal .story-cast').count(),
        2
      )
      await page
        .locator(
          '.inspiration-cast-modal .story-cast[data-cast-row="' +
            firstAgent.id +
            '"] .story-cast__check'
        )
        .check()
      await page
        .locator(
          '.inspiration-cast-modal .story-cast[data-cast-row="' +
            secondAgent.id +
            '"] .story-cast__check'
        )
        .check()
      assert.equal(
        await page.locator(
          '.inspiration-cast-modal .story-cast.is-selected'
        ).count(),
        2
      )
      await page.click(
        '.inspiration-cast-modal .modal-foot [data-cast-close]'
      )
      await page.waitForSelector('.inspiration-cast-modal', {
        state: 'detached'
      })
      assert.equal(
        await page.locator('#inspiration-cast-preview .story-cast-chip').count(),
        2
      )
      assert.equal(
        await page.locator('.story-cast-field.is-invalid').count(),
        0
      )

      const beforeState = await (await fetch(baseUrl + '/__state')).json()
      const beforeRequestCount = beforeState.requests.length
      await page.click('#inspiration-generate')
      await page.waitForFunction(
        () => {
          const bubble = document.querySelector(
            '#inspiration-pending .story-prose[data-streaming-bubble]'
          )
          const generate = document.getElementById('inspiration-generate')
          return Boolean(
            bubble &&
              bubble.querySelectorAll('[data-streaming-paragraph]').length >=
                2 &&
              bubble.textContent.trim() &&
              generate &&
              generate.hidden
          )
        },
        null,
        { timeout: 15000 }
      )
      const streamingProse = await page.evaluate(() => {
        const bubble = document.querySelector(
          '#inspiration-pending .story-prose--paragraphs'
        )
        const scroll = document.getElementById('inspiration-story-scroll')
        const wheel = new WheelEvent('wheel', {
          deltaY: -120,
          bubbles: true,
          cancelable: true
        })
        return {
          locked: scroll.classList.contains('is-scroll-locked'),
          wheelPrevented: !scroll.dispatchEvent(wheel),
          gap: bubble ? getComputedStyle(bubble).rowGap : '',
          paragraphs: bubble
            ? bubble.querySelectorAll('[data-streaming-paragraph]').length
            : 0,
          labelCount: document.querySelectorAll(
            '#inspiration-pending .story-label'
          ).length,
          blockHeadCount: document.querySelectorAll(
            '#inspiration-pending .story-block__head'
          ).length,
          dividerCount: document.querySelectorAll(
            '#inspiration-pending .story-divider'
          ).length,
          cursor: bubble ? getComputedStyle(bubble).cursor : '',
          indent:
            bubble && bubble.querySelector('.story-paragraph')
              ? getComputedStyle(
                  bubble.querySelector('.story-paragraph')
                ).textIndent
              : ''
        }
      })
      assert.ok(
        Number.parseFloat(streamingProse.gap) > 0 &&
          Number.parseFloat(streamingProse.gap) < 12,
        '输出过程中旁白段与段之间应保留间距'
      )
      assert.ok(streamingProse.paragraphs >= 2, '流式旁白应按段落渲染')
      assert.equal(streamingProse.labelCount, 0, '流式旁白不应显示标签')
      assert.equal(streamingProse.blockHeadCount, 0, '流式旁白不应显示头部提示')
      assert.equal(streamingProse.dividerCount, 0, '第一幕前不应显示分隔线')
      assert.equal(streamingProse.cursor, 'text', '旁白文字上应显示文本光标')
      assert.ok(
        Number.parseFloat(streamingProse.indent) >= 20,
        '旁白段首应缩进两格'
      )
      assert.equal(streamingProse.locked, true, '每一幕生成期间应锁定滚动')
      assert.equal(
        streamingProse.wheelPrevented,
        true,
        '生成期间应阻止用户滚轮滚动'
      )
      await page.waitForFunction(
        () => {
          const bubble = document.querySelector(
            '#inspiration-pending .story-dialogue .bubble--stream'
          )
          return Boolean(bubble && bubble.textContent.trim())
        },
        null,
        { timeout: 15000 }
      )
      await page.waitForFunction(
        () => {
          const generate = document.getElementById('inspiration-generate')
          const stop = document.getElementById('inspiration-stop')
          const blocks = document.querySelectorAll(
            '#inspiration-story-generated [data-story-type]'
          )
          return Boolean(
            generate &&
              !generate.hidden &&
              stop &&
              stop.hidden &&
              blocks.length === 4
          )
        },
        null,
        { timeout: 30000 }
      )

      const rendered = await page.evaluate(() => {
        const scene = document.querySelector(
          '#inspiration-story-generated .story-block--scene'
        )
        const narration = document.querySelector(
          '#inspiration-story-generated .story-block--narration'
        )
        return {
          types: Array.from(
            document.querySelectorAll(
              '#inspiration-story-generated [data-story-type]'
            )
          ).map((node) => node.getAttribute('data-story-type')),
          dialogues: Array.from(
            document.querySelectorAll(
              '#inspiration-story-generated .story-dialogue'
            )
          ).map((node) => ({
            agentId: node.getAttribute('data-agent-id'),
            name: node.querySelector('.msg__meta span').textContent.trim(),
            bubble: node.querySelector('.bubble').textContent,
            hasBubble: Boolean(node.querySelector('.bubble'))
          })),
          sceneParagraphs: scene
            ? scene.querySelectorAll('.story-prose > p').length
            : 0,
          sceneParagraphGap: scene
            ? getComputedStyle(scene.querySelector('.story-prose')).rowGap
            : '',
          labelCount: document.querySelectorAll(
            '#inspiration-story-generated .story-label'
          ).length,
          blockHeadCount: document.querySelectorAll(
            '#inspiration-story-generated .story-block__head'
          ).length,
          statusExists: Boolean(
            document.getElementById('inspiration-status') ||
              document.querySelector('.story-status')
          ),
          dividerCount: document.querySelectorAll(
            '#inspiration-story-generated .story-divider'
          ).length,
          proseCursor: scene
            ? getComputedStyle(scene.querySelector('.story-prose')).cursor
            : '',
          sceneIndent:
            scene && scene.querySelector('.story-paragraph')
              ? getComputedStyle(
                  scene.querySelector('.story-paragraph')
                ).textIndent
              : '',
          scrollbarGutter: getComputedStyle(
            document.getElementById('inspiration-story-scroll')
          ).scrollbarGutter,
          storyScrollGap: getComputedStyle(
            document.getElementById('inspiration-story-scroll')
          ).rowGap,
          generatedGap: getComputedStyle(
            document.getElementById('inspiration-story-generated')
          ).rowGap,
          scrollLocked: document
            .getElementById('inspiration-story-scroll')
            .classList.contains('is-scroll-locked'),
          sceneText: scene
            ? scene.querySelector('.story-prose').textContent
            : '',
          sceneHasBubble: Boolean(scene && scene.querySelector('.bubble')),
          narrationText: narration
            ? narration.querySelector('.story-prose').textContent
            : '',
          narrationHasBubble: Boolean(
            narration && narration.querySelector('.bubble')
          )
        }
      })
      assert.deepEqual(rendered.types, [
        'scene',
        'dialogue',
        'dialogue',
        'narration'
      ])
      assert.equal(rendered.labelCount, 0, '旁白段落不应再显示「旁白」标签')
      assert.equal(rendered.blockHeadCount, 0, '旁白段落不应再显示头部提示')
      assert.equal(rendered.statusExists, false, '右上角不应显示生成状态提示')
      assert.equal(rendered.dividerCount, 0, '只有一幕时不应显示幕间分隔线')
      assert.equal(rendered.proseCursor, 'text', '旁白文字上应显示文本光标')
      assert.ok(
        Number.parseFloat(rendered.sceneIndent) >= 20,
        '旁白段首应缩进两格'
      )
      assert.equal(
        rendered.scrollbarGutter,
        'stable',
        '创作灵感滚动区应预留固定滚动条空间'
      )
      assert.equal(
        rendered.storyScrollGap,
        rendered.generatedGap,
        '待生成幕与正式幕的分隔线间距应一致'
      )
      assert.equal(rendered.scrollLocked, false, '生成结束后应解除滚动锁定')
      assert.equal(rendered.sceneParagraphs, 2, '旁白应按段落渲染')
      assert.ok(
        Number.parseFloat(rendered.sceneParagraphGap) > 0 &&
          Number.parseFloat(rendered.sceneParagraphGap) < 12,
        '旁白段与段之间的距离应更紧凑'
      )
      assert.equal(rendered.sceneHasBubble, false)
      assert.equal(rendered.narrationHasBubble, false)
      assert.match(rendered.sceneText, /雨夜的旧书店/)
      assert.match(rendered.narrationText, /那封信在灯下/)
      assert.deepEqual(
        rendered.dialogues.map((item) => item.agentId),
        [secondAgent.id, firstAgent.id]
      )
      assert.deepEqual(
        rendered.dialogues.map((item) => item.name),
        [secondAgent.name, firstAgent.name]
      )
      assert.equal(rendered.dialogues.every((item) => item.hasBubble), true)
      assert.equal(
        rendered.dialogues.every((item) => !item.bubble.includes('\n')),
        true,
        '角色台词不应保留换行或空行'
      )
      assert.equal(
        rendered.dialogues.every(
          (item) =>
            !item.bubble.includes('【角色设定】') &&
            !item.bubble.includes('这段文字不应该')
        ),
        true,
        '角色台词不应泄漏系统提示'
      )
      assert.equal(
        rendered.dialogues[0].bubble,
        '我是' + secondAgent.name,
        '角色台词只应保留第一句并省略末尾句号'
      )
      assert.equal(
        rendered.dialogues[1].bubble,
        '我是' + firstAgent.name
      )
      assert.equal(
        rendered.dialogues.every(
          (item) => !item.bubble.trim().endsWith('。')
        ),
        true,
        '角色台词不应在末尾保留句号'
      )

      const inspirationPath = path.join(dataDir, 'inspiration.json')
      await waitFor(
        () =>
          fs.existsSync(inspirationPath) &&
          readJson(inspirationPath).segments.length === 4,
        '创作灵感草稿写入本机'
      )
      const saved = readJson(inspirationPath)
      assert.equal(saved.priorText, priorText)
      assert.equal(saved.outline, outlineText)
      assert.deepEqual(saved.castIds, [firstAgent.id, secondAgent.id])
      assert.deepEqual(
        saved.segments.map((segment) => segment.type),
        ['scene', 'dialogue', 'dialogue', 'narration']
      )
      assert.deepEqual(
        saved.segments
          .filter((segment) => segment.type === 'dialogue')
          .map((segment) => segment.agentId),
        [secondAgent.id, firstAgent.id]
      )
      assert.equal(saved.segments[1].agent.name, secondAgent.name)
      assert.equal(
        saved.segments
          .filter((segment) => segment.type === 'dialogue')
          .every(
            (segment) =>
              !segment.content.includes('\n') &&
              !segment.content.includes('【角色设定】') &&
              !segment.content.includes('这段文字不应该') &&
              !segment.content.trim().endsWith('。')
          ),
        true,
        '保存的角色台词应为单句、无泄漏且末尾不含句号'
      )
      assert.equal(saved.segments[1].content, '我是' + secondAgent.name)
      assert.equal(saved.segments[2].content, '我是' + firstAgent.name)
      assert.ok(saved.updatedAt)

      await waitFor(
        () =>
          historyIndex().threads.some(
            (thread) =>
              thread.kind === 'inspiration' && thread.messageCount === 4
          ),
        '创作灵感历史记录写入'
      )
      const inspirationThreads = historyIndex().threads.filter(
        (thread) => thread.kind === 'inspiration'
      )
      assert.equal(inspirationThreads.length, 1)
      const inspirationThread = inspirationThreads[0]
      assert.equal(saved.historyId, inspirationThread.id)
      assert.ok(inspirationThread.title.startsWith('雨下了一夜'))
      assert.equal(inspirationThread.messageCount, 4)
      assert.deepEqual(
        inspirationThread.casts.map((cast) => cast.name),
        [firstAgent.name, secondAgent.name]
      )
      const inspirationDocument = readThreadDocument(inspirationThread.id)
      assert.equal(inspirationDocument.kind, 'inspiration')
      assert.equal(inspirationDocument.priorText, priorText)
      assert.equal(inspirationDocument.outline, outlineText)
      assert.deepEqual(inspirationDocument.castIds, [
        firstAgent.id,
        secondAgent.id
      ])
      assert.deepEqual(
        inspirationDocument.messages.map((segment) => segment.type),
        ['scene', 'dialogue', 'dialogue', 'narration']
      )

      const afterState = await (await fetch(baseUrl + '/__state')).json()
      const novelRequests = afterState.requests
        .slice(beforeRequestCount)
        .filter((item) => item.mode === 'chat')
      assert.equal(novelRequests.length, 7)
      assert.equal(novelRequests[0].messages[0].role, 'system')
      assert.match(novelRequests[0].messages[0].content, /你是小说旁白/)
      assert.match(
        novelRequests[0].messages[0].content,
        /与用户前文文风一致/
      )
      assert.ok(novelRequests[0].messages[1].content.includes(priorText))
      assert.match(novelRequests[0].messages[0].content, /【小说提纲】/)
      assert.match(novelRequests[0].messages[1].content, /【小说提纲】/)
      assert.ok(novelRequests[0].messages[1].content.includes(outlineText))
      assert.match(novelRequests[0].messages[1].content, /【用户文风样本】/)
      assert.match(novelRequests[0].messages[1].content, /写下一幕的场景与开场旁白/)
      assert.match(novelRequests[1].messages[0].content, /你是小说续写的内部调度/)
      assert.match(novelRequests[1].messages[0].content, /可以连续选择同一个角色/)
      assert.match(novelRequests[1].messages[0].content, /【小说提纲】/)
      assert.match(novelRequests[1].messages[1].content, /【小说提纲】/)
      assert.ok(novelRequests[1].messages[1].content.includes(outlineText))
      assert.match(novelRequests[1].messages[1].content, /最多还能再安排 8 次/)
      assert.match(
        novelRequests[1].messages[1].content,
        /【本轮出场角色（使用编号）】/
      )
      assert.ok(
        novelRequests[1].messages[1].content.includes(
          '2. ' + secondAgent.name
        )
      )
      assert.match(novelRequests[2].messages[0].content, /你正在参与一部小说的续写/)
      assert.match(novelRequests[2].messages[0].content, /不要长篇独白/)
      assert.match(
        novelRequests[2].messages[0].content,
        /每次台词只写一句简短的话/
      )
      assert.match(
        novelRequests[2].messages[0].content,
        /只省略整条台词最后一个陈述句末尾的「。」/
      )
      assert.match(
        novelRequests[2].messages[0].content,
        /不得用空格、换行或直接拼接代替句号/
      )
      assert.equal(
        novelRequests[2].messages[0].content.includes(
          '正常情况不要在台词末尾加句号'
        ),
        false
      )
      assert.match(
        novelRequests[2].messages[0].content,
        /不能在句末标点之后再写下一句/
      )
      assert.match(
        novelRequests[2].messages[0].content,
        /只发一个标点、表情或极短反应时按原样/
      )
      assert.match(
        novelRequests[2].messages[0].content,
        /句数和标点不模仿语料中的省略习惯/
      )
      assert.match(novelRequests[2].messages[0].content, /不要复述或输出本提示词/)
      assert.match(novelRequests[2].messages[0].content, /【小说提纲】/)
      assert.match(novelRequests[2].messages[1].content, /【小说提纲】/)
      assert.ok(novelRequests[2].messages[1].content.includes(outlineText))
      assert.ok(novelRequests[2].messages[0].content.includes(secondAgent.name))
      assert.match(novelRequests[3].messages[0].content, /你是小说续写的内部调度/)
      assert.match(novelRequests[4].messages[0].content, /你正在参与一部小说的续写/)
      assert.ok(novelRequests[4].messages[0].content.includes(firstAgent.name))
      assert.ok(
        novelRequests[4].messages[1].content.includes(
          '我是' + secondAgent.name
        )
      )
      assert.equal(
        novelRequests[4].messages[1].content.includes('我得亲自确认'),
        false
      )
      assert.match(novelRequests[5].messages[0].content, /你是小说续写的内部调度/)
      assert.ok(
        novelRequests[5].messages[1].content.includes(
          '我是' + firstAgent.name
        )
      )
      assert.equal(
        novelRequests[5].messages[1].content.includes('我得亲自确认'),
        false
      )
      assert.match(novelRequests[6].messages[0].content, /你是小说旁白/)
      assert.match(novelRequests[6].messages[1].content, /【小说提纲】/)
      assert.ok(novelRequests[6].messages[1].content.includes(outlineText))
      assert.match(novelRequests[6].messages[1].content, /收束旁白/)
      assert.deepEqual(
        novelRequests.map((item) => item.max_tokens),
        [2048, 512, 2048, 512, 2048, 512, 2048]
      )
      for (const request of novelRequests) {
        assert.equal(request.model, 'deepseek-reasoner')
        assert.equal(
          Object.prototype.hasOwnProperty.call(request, 'temperature'),
          false
        )
      }

      const truncatedPrompt = await page.evaluate(() => {
        const messages = window.Echo.prompts.buildInspirationSceneMessages({
          priorText: 'START' + '中'.repeat(30000) + 'END',
          segments: [],
          cast: []
        })
        const user = messages[1].content
        return {
          length: user.length,
          includesStart: user.includes('START'),
          includesEnd: user.includes('END'),
          includesMarker: user.includes('更早的内容已省略')
        }
      })
      assert.equal(truncatedPrompt.includesStart, false)
      assert.equal(truncatedPrompt.includesEnd, true)
      assert.equal(truncatedPrompt.includesMarker, true)
      assert.ok(truncatedPrompt.length < 19000)

      const turnGuard = await page.evaluate(() => {
        const prompts = window.Echo.prompts
        const messages = prompts.buildInspirationDirectorMessages({
          priorText: '前文。',
          segments: [],
          cast: [],
          turnCount: 6,
          maxTurns: prompts.INSPIRATION_MAX_DIALOGUE_TURNS
        })
        return {
          maxTurns: prompts.INSPIRATION_MAX_DIALOGUE_TURNS,
          user: messages[1].content
        }
      })
      assert.equal(turnGuard.maxTurns, 8)
      assert.match(turnGuard.user, /最多还能再安排 2 次/)

      const extraPrompts = await page.evaluate(() => {
        const prompts = window.Echo.prompts
        const cast = [{ id: 'agent-a', name: '甲' }]
        const segments = [{ type: 'scene', content: '雨夜，一个同学站在门口。' }]
        const sceneDefault =
          prompts.buildInspirationSceneMessages({
            priorText: '前文。',
            segments,
            cast
          })[0].content
        const sceneExtra =
          prompts.buildInspirationSceneMessages({
            priorText: '前文。',
            segments,
            cast,
            allowExtraCast: true
          })[0].content
        const directorDefault = prompts.buildInspirationDirectorMessages({
          priorText: '前文。',
          segments,
          cast
        })
        const directorExtra = prompts.buildInspirationDirectorMessages({
          priorText: '前文。',
          segments,
          cast,
          allowExtraCast: true,
          extraTurns: 0,
          maxExtraTurns: prompts.INSPIRATION_MAX_EXTRA_TURNS
        })
        const directorExtraAtLimit = prompts.buildInspirationDirectorMessages({
          priorText: '前文。',
          segments,
          cast,
          allowExtraCast: true,
          extraTurns: prompts.INSPIRATION_MAX_EXTRA_TURNS,
          maxExtraTurns: prompts.INSPIRATION_MAX_EXTRA_TURNS
        })
        const extraMessages = prompts.buildInspirationExtraMessages({
          priorText: '前文。',
          segments,
          cast
        })
        return {
          maxExtra: prompts.INSPIRATION_MAX_EXTRA_TURNS,
          sceneDefault,
          sceneExtra,
          directorDefault: directorDefault[0].content,
          directorDefaultUser: directorDefault[1].content,
          directorExtra: directorExtra[0].content,
          directorExtraUser: directorExtra[1].content,
          directorExtraAtLimit: directorExtraAtLimit[0].content,
          extraSystem: extraMessages[0].content,
          extraUser: extraMessages[1].content
        }
      })
      assert.equal(extraPrompts.maxExtra, 2)
      assert.match(extraPrompts.sceneDefault, /不要突然引入无关的新角色/)
      assert.match(extraPrompts.sceneExtra, /临时人物/)
      assert.equal(extraPrompts.directorDefault.includes('临时角色'), false)
      assert.equal(
        extraPrompts.directorDefaultUser.includes('临时角色'),
        false
      )
      assert.match(extraPrompts.directorExtra, /临时角色/)
      assert.match(extraPrompts.directorExtraUser, /【临时角色】/)
      assert.equal(
        extraPrompts.directorExtraAtLimit.includes('临时角色'),
        false
      )
      assert.match(extraPrompts.extraSystem, /临时配角生成器/)
      assert.match(extraPrompts.extraSystem, /只输出一个 JSON 对象/)
      assert.ok(extraPrompts.extraUser.includes('一个同学站在门口'))

      await page.reload()
      await page.waitForSelector('#page-root:not([hidden])', { timeout: 20000 })
      await page.click('[data-nav="inspiration"]')
      await page.waitForSelector('.page--inspiration')
      await page.waitForSelector('#inspiration-prior-trigger')
      await page.waitForFunction(
        () =>
          document.querySelectorAll(
            '#inspiration-story-generated [data-story-type]'
          ).length === 4
      )
      const reloaded = await page.evaluate(() => ({
        prior: document
          .getElementById('inspiration-prior-preview')
          .textContent.trim(),
        outline: document
          .getElementById('inspiration-outline-preview')
          .textContent.trim(),
        types: Array.from(
          document.querySelectorAll(
            '#inspiration-story-generated [data-story-type]'
          )
        ).map((node) => node.getAttribute('data-story-type')),
        casts: Array.from(
          document.querySelectorAll(
            '#inspiration-cast-preview .story-cast-chip'
          )
        ).map((node) => node.getAttribute('data-cast-id'))
      }))
      assert.equal(reloaded.prior, priorText)
      assert.ok(reloaded.outline.includes('林晚在旧书店发现一封'))
      assert.deepEqual(reloaded.types, [
        'scene',
        'dialogue',
        'dialogue',
        'narration'
      ])
      assert.deepEqual(reloaded.casts, [firstAgent.id, secondAgent.id])

      await page.click('#inspiration-history-open')
      await page.waitForSelector('.history-modal')
      assert.ok((await page.locator('.history-item').count()) >= 1)
      const historyUi = await page.evaluate(() => {
        const item = document.querySelector('.history-item')
        return {
          title:
            (item.querySelector('.history-item__title') || {}).textContent ||
            '',
          meta:
            (item.querySelector('.history-item__meta') || {}).textContent || ''
        }
      })
      assert.match(historyUi.title, /^雨下了一夜/)
      assert.ok(historyUi.meta.includes('当前故事'))
      assert.ok(historyUi.meta.includes(firstAgent.name))
      assert.ok(historyUi.meta.includes(secondAgent.name))
      assert.equal(
        await page.locator('.history-modal [data-history-new]').count(),
        0,
        '历史记录弹窗不应再包含新建故事按钮'
      )

      await page.click('.history-modal .modal-foot [data-history-close]')
      await page.waitForSelector('.history-modal', { state: 'detached' })
      await page.click('#inspiration-new-story')
      await page.waitForFunction(() => {
        const preview = document.getElementById('inspiration-prior-preview')
        const outlinePreview = document.getElementById(
          'inspiration-outline-preview'
        )
        const blocks = document.querySelectorAll(
          '#inspiration-story-generated [data-story-type]'
        )
        return Boolean(
          preview &&
            preview.textContent.includes('尚未填写前文') &&
            outlinePreview &&
            outlinePreview.textContent.includes('尚未填写小说提纲') &&
            blocks.length === 0
        )
      })
      await page.waitForFunction(() => {
        const button = document.getElementById('inspiration-new-story')
        return Boolean(button && !button.disabled)
      })
      assert.ok(
        historyIndex().threads.some(
          (thread) => thread.kind === 'inspiration'
        ),
        '新建故事后历史记录应保留'
      )

      await page.click('#inspiration-prior-trigger')
      await page.waitForSelector('.inspiration-prior-modal')
      await page.fill(
        '#inspiration-prior-modal-input',
        '未开始的新故事前文'
      )
      await page.click(
        '.inspiration-prior-modal .modal-foot [data-prior-close]'
      )
      await page.waitForSelector('.inspiration-prior-modal', {
        state: 'detached'
      })
      assert.match(
        await page.textContent('#inspiration-prior-preview'),
        /未开始的新故事前文/
      )
      const diskAfterNewStory = await page.evaluate(() =>
        window.echo.inspiration.get()
      )
      assert.equal(diskAfterNewStory.historyId, saved.historyId)
      assert.equal(
        diskAfterNewStory.priorText,
        priorText,
        '未开始的新故事不应覆盖上一次保存的工作区'
      )
      assert.equal(diskAfterNewStory.segments.length, 4)

      await page.reload()
      await page.waitForSelector('#page-root:not([hidden])', { timeout: 20000 })
      await page.click('[data-nav="inspiration"]')
      await page.waitForSelector('.page--inspiration')
      await page.waitForSelector('#inspiration-prior-trigger')
      await page.waitForFunction(() => {
        const preview = document.getElementById('inspiration-prior-preview')
        const blocks = document.querySelectorAll(
          '#inspiration-story-generated [data-story-type]'
        )
        return Boolean(
          preview &&
            preview.textContent.includes('雨下了一夜') &&
            blocks.length === 4
        )
      })

      await page.click('#inspiration-history-open')
      await page.waitForSelector('.history-modal')
      assert.ok((await page.locator('.history-item').count()) >= 1)
      await page.locator('.history-modal .history-item__main').first().click()
      await page.waitForSelector('.history-modal', { state: 'detached' })
      await page.waitForFunction(() => {
        const preview = document.getElementById('inspiration-prior-preview')
        const outlinePreview = document.getElementById(
          'inspiration-outline-preview'
        )
        return Boolean(
          preview &&
            preview.textContent.includes('雨下了一夜') &&
            outlinePreview &&
            outlinePreview.textContent.includes('林晚在旧书店发现一封') &&
            document.querySelectorAll(
              '#inspiration-story-generated [data-story-type]'
            ).length === 4
        )
      })
      assert.equal(await page.isDisabled('#inspiration-generate'), false)
      assert.deepEqual(
        await page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              '#inspiration-cast-preview .story-cast-chip'
            )
          ).map((node) => node.getAttribute('data-cast-id'))
        ),
        [firstAgent.id, secondAgent.id]
      )

      const segmentsBeforeNextRound = await page.locator(
        '#inspiration-story-generated [data-story-type]'
      ).count()
      await page.click('#inspiration-generate')
      await page.waitForFunction(
        () => {
          const pending = document.getElementById('inspiration-pending')
          const rounds = document.querySelectorAll(
            '#inspiration-story-generated [data-story-round]'
          )
          return Boolean(
            pending &&
              !pending.hidden &&
              pending.querySelector('.story-prose[data-streaming-bubble]') &&
              pending.querySelector('.story-divider') &&
              rounds.length === 1
          )
        },
        null,
        { timeout: 15000 }
      )
      await page.waitForFunction(
        (before) => {
          const generate = document.getElementById('inspiration-generate')
          const stop = document.getElementById('inspiration-stop')
          const blocks = document.querySelectorAll(
            '#inspiration-story-generated [data-story-type]'
          ).length
          return Boolean(
            generate &&
              !generate.hidden &&
              generate.disabled === false &&
              stop &&
              stop.hidden &&
              blocks > before
          )
        },
        segmentsBeforeNextRound,
        { timeout: 20000 }
      )
      await waitFor(
        () => {
          const entry = historyIndex().threads.find(
            (thread) => thread.id === saved.historyId
          )
          return entry && entry.messageCount > 4
        },
        '继续续写更新同一条历史记录'
      )
      const continuedThreads = historyIndex().threads.filter(
        (thread) => thread.kind === 'inspiration'
      )
      assert.equal(continuedThreads.length, 1)
      assert.equal(continuedThreads[0].id, saved.historyId)
      assert.ok(continuedThreads[0].messageCount > 4)

      await page.waitForFunction(() => {
        const rounds = document.querySelectorAll(
          '#inspiration-story-generated [data-story-round]'
        )
        const buttons = Array.from(
          document.querySelectorAll(
            '#inspiration-story-generated [data-story-regenerate]'
          )
        )
        return Boolean(
          rounds.length === 2 &&
            buttons.length === 1 &&
            rounds[1].contains(buttons[0]) &&
            buttons.every(
              (button) =>
                !button.disabled &&
                !button.hidden &&
                button.textContent.trim() === '重新生成续写'
            )
        )
      })
      const dividerLayout = await page.evaluate(() => {
        const container = document.getElementById('inspiration-story-generated')
        const children = Array.from(container.children)
        const dividerIndex = children.findIndex((child) =>
          child.classList.contains('story-divider')
        )
        return {
          count: children.filter((child) =>
            child.classList.contains('story-divider')
          ).length,
          between: Boolean(
            dividerIndex > 0 &&
              children[dividerIndex - 1].matches('[data-story-round]') &&
              children[dividerIndex + 1] &&
              children[dividerIndex + 1].matches('[data-story-round]')
          )
        }
      })
      assert.equal(dividerLayout.count, 1, '两幕之间应只有一条分隔线')
      assert.equal(dividerLayout.between, true, '分隔线应位于两幕之间')
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(resolve))
          })
      )
      const scrollAfterGeneration = await page.evaluate(() => {
        const area = document.getElementById('inspiration-story-scroll')
        return {
          top: area.scrollTop,
          clientHeight: area.clientHeight,
          scrollHeight: area.scrollHeight
        }
      })
      if (
        scrollAfterGeneration.scrollHeight >
        scrollAfterGeneration.clientHeight + 2
      ) {
        assert.ok(
          scrollAfterGeneration.scrollHeight -
            scrollAfterGeneration.top -
            scrollAfterGeneration.clientHeight <=
            2,
          '续写结束后滚动条应停在最底部'
        )
      }
      const beforeRegenerate = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            '#inspiration-story-generated [data-story-round]'
          )
        ).map((round) =>
          Array.from(round.querySelectorAll('[data-story-type]')).map((node) =>
            node.getAttribute('data-story-id')
          )
        )
      )
      assert.equal(beforeRegenerate.length, 2)
      await page
        .locator('#inspiration-story-generated [data-story-regenerate]')
        .first()
        .click()
      await page.waitForFunction(
        () => {
          const pending = document.getElementById('inspiration-pending')
          const rounds = document.querySelectorAll(
            '#inspiration-story-generated [data-story-round]'
          )
          return Boolean(
            pending &&
              !pending.hidden &&
              pending.querySelector('.story-prose[data-streaming-bubble]') &&
              pending.querySelector('.story-divider') &&
              rounds.length === 1
          )
        },
        null,
        { timeout: 15000 }
      )
      await page.waitForSelector('#inspiration-stop:not([hidden])')
      assert.equal(
        await page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              '#inspiration-story-generated [data-story-regenerate]'
            )
          ).every((button) => button.hidden)
        ),
        true,
        '重新生成进行中时按钮应隐藏'
      )
      const busySegmentIds = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            '#inspiration-story-generated [data-story-type]'
          )
        ).map((node) => node.getAttribute('data-story-id'))
      )
      assert.ok(
        beforeRegenerate[0].every((id) => busySegmentIds.includes(id)),
        '重新生成不应清空前面的幕'
      )
      assert.ok(
        beforeRegenerate[1].every((id) => !busySegmentIds.includes(id)),
        '点击重新生成后最新幕内容应立即清空'
      )
      await page.waitForFunction(
        () => {
          const generate = document.getElementById('inspiration-generate')
          const stop = document.getElementById('inspiration-stop')
          const rounds = document.querySelectorAll(
            '#inspiration-story-generated [data-story-round]'
          )
          return Boolean(
            generate &&
              !generate.hidden &&
              !generate.disabled &&
              stop &&
              stop.hidden &&
              rounds.length === 2
          )
        },
        null,
        { timeout: 30000 }
      )
      assert.equal(
        await page.evaluate(() => {
          const buttons = Array.from(
            document.querySelectorAll(
              '#inspiration-story-generated [data-story-regenerate]'
            )
          )
          const rounds = document.querySelectorAll(
            '#inspiration-story-generated [data-story-round]'
          )
          return (
            buttons.length === 1 &&
            rounds.length === 2 &&
            rounds[1].contains(buttons[0]) &&
            buttons.every(
              (button) =>
                !button.disabled &&
                !button.hidden &&
                button.textContent.trim() === '重新生成续写'
            )
          )
        }),
        true,
        '重新生成结束后按钮应重新显示且只保留最新一幕的按钮'
      )
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(resolve))
          })
      )
      const scrollAfterRegenerate = await page.evaluate(() => {
        const area = document.getElementById('inspiration-story-scroll')
        return {
          top: area.scrollTop,
          clientHeight: area.clientHeight,
          scrollHeight: area.scrollHeight
        }
      })
      if (
        scrollAfterRegenerate.scrollHeight >
        scrollAfterRegenerate.clientHeight + 2
      ) {
        assert.ok(
          scrollAfterRegenerate.scrollHeight -
            scrollAfterRegenerate.top -
            scrollAfterRegenerate.clientHeight <=
            2,
          '重新生成结束后滚动条应停在最底部'
        )
      }
      const afterRegenerate = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            '#inspiration-story-generated [data-story-round]'
          )
        ).map((round) =>
          Array.from(round.querySelectorAll('[data-story-type]')).map((node) =>
            node.getAttribute('data-story-id')
          )
        )
      )
      assert.equal(afterRegenerate.length, 2)
      assert.deepEqual(
        afterRegenerate[0],
        beforeRegenerate[0],
        '重新生成不应改动前面的幕'
      )
      assert.notDeepEqual(
        afterRegenerate[1],
        beforeRegenerate[1],
        '最新幕应被重新生成的续写替换'
      )
      assert.equal(
        await page.evaluate(
          () =>
            document.querySelectorAll(
              '#inspiration-story-generated .story-divider'
            ).length
        ),
        1,
        '重新生成后两幕之间仍应保留分隔线'
      )

      const markdownPath = path.join(runRoot, 'inspiration-story.md')
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath })
      }, markdownPath)
      await page.click('#inspiration-export')
      await waitFor(
        () => fs.existsSync(markdownPath) && fs.statSync(markdownPath).size > 0,
        '创作灵感 Markdown 导出'
      )
      const markdown = fs.readFileSync(markdownPath, 'utf8')
      const titleMatch = markdown.match(/^# 创作灵感(\d+)$/m)
      assert.ok(titleMatch, '导出标题应为「创作灵感编号」')
      assert.ok(Number(titleMatch[1]) >= 1)
      assert.match(markdown, /## 前文概要/)
      assert.ok(markdown.includes(priorText))
      assert.match(markdown, /## 小说提纲/)
      assert.ok(markdown.includes(outlineText))
      assert.match(markdown, /## 续写/)
      assert.ok(markdown.includes('雨夜的旧书店'))
      assert.ok(markdown.includes(firstAgent.name))
      assert.ok(markdown.includes(secondAgent.name))
      assert.equal(
        /^\*\*[^\n]+\*\*：/m.test(markdown),
        false,
        'Markdown 中的角色名不应加粗'
      )
      assert.ok(markdown.includes(firstAgent.name + '：'))
      assert.ok(markdown.includes(secondAgent.name + '：'))
      assert.ok(markdown.includes('那封信在灯下'))

      const storyBeforePolish = readJson(inspirationPath)
      const polishedMarkdownPath = path.join(
        runRoot,
        'inspiration-story-polished.md'
      )
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath })
      }, polishedMarkdownPath)
      await page.click('#inspiration-export-polished')
      await waitFor(
        () =>
          fs.existsSync(polishedMarkdownPath) &&
          fs.statSync(polishedMarkdownPath).size > 0,
        '创作灵感润色 Markdown 导出'
      )
      const polishedMarkdown = fs.readFileSync(polishedMarkdownPath, 'utf8')
      const polishedDialogues = storyBeforePolish.segments.filter(
        (segment) => segment.type === 'dialogue'
      )
      assert.ok(polishedDialogues.length >= 1)
      assert.match(polishedMarkdown, /## 前文概要/)
      assert.ok(polishedMarkdown.includes(priorText))
      assert.match(polishedMarkdown, /## 小说提纲/)
      assert.ok(polishedMarkdown.includes(outlineText))
      assert.match(polishedMarkdown, /## 续写/)
      for (const segment of storyBeforePolish.segments) {
        if (segment.type !== 'dialogue') {
          assert.ok(
            polishedMarkdown.includes(segment.content),
            '润色导出不应改写旁白或场景'
          )
        }
      }
      const expectedPolishedLines = polishedDialogues.map(
        (segment, index) => {
          const name = segment.agent.name
          const total = polishedDialogues.length
          const isThought = index === total - 1
          const isSelf = total >= 3 && index === total - 2
          const connector = isThought
            ? '他心想'
            : isSelf
              ? name + '自言自语道'
              : name + (index === 0 ? '低声说' : '说')
          const quoted =
            /[。！？!?…]$/.test(segment.content.trim())
              ? segment.content.trim()
              : segment.content.trim() + '。'
          return isThought
            ? connector + '：' + '“' + quoted + '”'
            : '“' + quoted + '”' + connector + '。'
        }
      )
      for (const line of expectedPolishedLines) {
        assert.ok(
          polishedMarkdown.includes(line),
          '润色台词应保留原台词并加上小说式引号与衔接'
        )
      }
      assert.equal(
        polishedMarkdown.includes(firstAgent.name + '：'),
        false,
        '润色导出不应保留普通导出的角色名前缀'
      )
      assert.equal(
        polishedMarkdown.includes(secondAgent.name + '：'),
        false,
        '润色导出不应保留普通导出的角色名前缀'
      )
      assert.ok(polishedMarkdown.includes('低声说'))
      assert.ok(
        polishedMarkdown.includes('自言自语道'),
        '润色导出应支持自言自语衔接'
      )
      assert.ok(
        polishedMarkdown.includes('他心想：“'),
        '润色导出应把心里想用前置衔接而不是“说”'
      )
      assert.equal(
        polishedMarkdown.includes('那封信在灯下'),
        true,
        '润色导出应保留原旁白内容'
      )

      const polishState = await (await fetch(baseUrl + '/__state')).json()
      const polishRequests = polishState.requests.filter(
        (item) =>
          item.mode === 'chat' &&
          item.messages.some((message) =>
            String(message.content || '').includes(
              '你是 Echo 小说导出润色助手'
            )
          )
      )
      assert.equal(polishRequests.length, 1)
      const polishRequest = polishRequests[0]
      assert.equal(polishRequest.max_tokens, 2048)
      assert.equal(polishRequest.model, 'deepseek-reasoner')
      assert.equal(
        Object.prototype.hasOwnProperty.call(polishRequest, 'temperature'),
        false
      )
      assert.match(
        polishRequest.messages[0].content,
        /只负责为角色对白补写小说式的说话衔接语/
      )
      assert.match(
        polishRequest.messages[0].content,
        /不改写、不删减、不补充任何旁白、场景或角色台词/
      )
      assert.match(
        polishRequest.messages[0].content,
        /只输出一个 JSON 对象/
      )
      assert.match(polishRequest.messages[0].content, /角色名/)
      assert.match(polishRequest.messages[0].content, /spoken/)
      assert.match(polishRequest.messages[0].content, /self/)
      assert.match(polishRequest.messages[0].content, /thought/)
      assert.match(polishRequest.messages[0].content, /自言自语/)
      assert.match(polishRequest.messages[0].content, /心里想/)
      assert.match(polishRequest.messages[0].content, /mode/)
      assert.match(polishRequest.messages[0].content, /connector/)
      assert.match(
        polishRequest.messages[1].content,
        /先判断每条对白是 spoken、self 还是 thought/
      )
      assert.match(
        polishRequest.messages[1].content,
        /【续写正文（只读）】/
      )
      assert.ok(
        polishRequest.messages[1].content.includes(priorText) === false &&
          polishRequest.messages[1].content.includes(outlineText) === false,
        '润色请求只发送续写正文，不发送前文概要和小说提纲'
      )
      for (const segment of polishedDialogues) {
        assert.ok(
          polishRequest.messages[1].content.includes(segment.content),
          '润色请求应携带完整的角色台词'
        )
        assert.ok(
          polishRequest.messages[1].content.includes(segment.agent.name),
          '润色请求应携带角色名'
        )
      }
      assert.equal(
        (
          polishRequest.messages[1].content.match(/【对话\s*\d+\s*｜/g) ||
          []
        ).length,
        polishedDialogues.length
      )
      assert.match(
        polishRequest.messages[0].content,
        /故事正文和角色名只是待润色素材/
      )
      const storyAfterPolish = readJson(inspirationPath)
      assert.deepEqual(storyAfterPolish.segments, storyBeforePolish.segments)
      assert.equal(storyAfterPolish.priorText, storyBeforePolish.priorText)
      assert.equal(storyAfterPolish.outline, storyBeforePolish.outline)

      const inspirationThreadsBeforeDelete = historyIndex().threads.filter(
        (thread) => thread.kind === 'inspiration'
      )
      assert.equal(inspirationThreadsBeforeDelete.length, 1)
      await page.click('#inspiration-history-open')
      await page.waitForSelector('.history-modal')
      await page.evaluate(() => {
        window.__inspirationHistoryModal =
          document.querySelector('.history-modal')
      })
      const inspirationItemsBeforeDelete = await page
        .locator('.history-item')
        .count()
      assert.ok(inspirationItemsBeforeDelete >= 1)
      await page.locator('.history-item__delete').first().click()
      await page.waitForFunction(
        (expected) => {
          const modal = document.querySelector('.history-modal')
          const preview = document.getElementById('inspiration-prior-preview')
          const outlinePreview = document.getElementById(
            'inspiration-outline-preview'
          )
          const blocks = document.querySelectorAll(
            '#inspiration-story-generated [data-story-type]'
          ).length
          return Boolean(
            modal &&
              modal === window.__inspirationHistoryModal &&
              modal.isConnected &&
              document.querySelectorAll('.history-item').length ===
                expected &&
              document.querySelector('.history-empty') &&
              preview &&
              preview.textContent.includes('尚未填写前文') &&
              outlinePreview &&
              outlinePreview.textContent.includes('尚未填写小说提纲') &&
              blocks === 0
          )
        },
        inspirationItemsBeforeDelete - 1,
        { timeout: 10000 }
      )
      await waitFor(
        () =>
          !historyIndex().threads.some(
            (thread) => thread.kind === 'inspiration'
          ),
        '删除创作灵感历史记录'
      )
      await waitFor(
        () => {
          const draft = readJson(inspirationPath)
          return draft.historyId === '' && draft.outline === ''
        },
        '删除当前故事后清除历史关联和小说提纲'
      )
      await page.click('.history-modal [data-history-close]')
      await page.waitForSelector('.history-modal', { state: 'detached' })
    })

    await step('创作灵感：开启自动补充临时角色后按场景生成并保存', async () => {
      const agents = readJson(path.join(dataDir, 'agents.json'))
      const firstAgent = agents[0]
      const secondAgent = agents[1]
      const priorText =
        '傍晚的教室里只剩几盏灯，主角正在收拾书包。走廊尽头传来脚步声，一个抱着作业本的同学站在门口，像是在等谁。'
      const inspirationPath = path.join(dataDir, 'inspiration.json')

      await page.waitForSelector('.page--inspiration')
      await page.click('#inspiration-prior-trigger')
      await page.waitForSelector('.inspiration-prior-modal')
      await page.fill('#inspiration-prior-modal-input', priorText)
      await page.click(
        '.inspiration-prior-modal .modal-foot [data-prior-close]'
      )
      await page.waitForSelector('.inspiration-prior-modal', {
        state: 'detached'
      })

      await page.click('#inspiration-cast-trigger')
      await page.waitForSelector('.inspiration-cast-modal')
      await page
        .locator(
          '.inspiration-cast-modal .story-cast[data-cast-row="' +
            firstAgent.id +
            '"] .story-cast__check'
        )
        .check()
      await page
        .locator(
          '.inspiration-cast-modal .story-cast[data-cast-row="' +
            secondAgent.id +
            '"] .story-cast__check'
        )
        .check()
      await page.check('#inspiration-allow-extra-cast-modal')
      await page.click(
        '.inspiration-cast-modal .modal-foot [data-cast-close]'
      )
      await page.waitForSelector('.inspiration-cast-modal', {
        state: 'detached'
      })
      assert.equal(
        await page.locator('#inspiration-cast-preview .story-cast-chip').count(),
        2
      )

      const beforeState = await (await fetch(baseUrl + '/__state')).json()
      await page.click('#inspiration-generate')
      await page.waitForFunction(
        () => {
          const generate = document.getElementById('inspiration-generate')
          const stop = document.getElementById('inspiration-stop')
          const blocks = document.querySelectorAll(
            '#inspiration-story-generated [data-story-type]'
          )
          return Boolean(
            generate &&
              !generate.hidden &&
              stop &&
              stop.hidden &&
              blocks.length === 4
          )
        },
        null,
        { timeout: 30000 }
      )

      const rendered = await page.evaluate(() => ({
        types: Array.from(
          document.querySelectorAll(
            '#inspiration-story-generated [data-story-type]'
          )
        ).map((node) => node.getAttribute('data-story-type')),
        dialogues: Array.from(
          document.querySelectorAll(
            '#inspiration-story-generated .story-dialogue'
          )
        ).map((node) => ({
          agentId: node.getAttribute('data-agent-id'),
          name: node.querySelector('.msg__meta span').textContent.trim(),
          bubble: node.querySelector('.bubble').textContent
        })),
        castChips: document.querySelectorAll(
          '#inspiration-cast-preview .story-cast-chip'
        ).length
      }))
      assert.deepEqual(rendered.types, [
        'scene',
        'dialogue',
        'dialogue',
        'narration'
      ])
      assert.equal(rendered.dialogues.length, 2)
      assert.equal(rendered.dialogues[0].agentId, secondAgent.id)
      assert.match(rendered.dialogues[1].agentId, /^extra-/)
      assert.equal(rendered.dialogues[1].name, '同学甲')
      assert.equal(rendered.dialogues[1].bubble, '请问这里有人吗？')
      assert.equal(rendered.castChips, 2, '临时角色不应进入登场角色多选摘要')

      await waitFor(
        () => {
          if (!fs.existsSync(inspirationPath)) return false
          const draft = readJson(inspirationPath)
          return draft.allowExtraCast === true && draft.segments.length === 4
        },
        '自动补充临时角色草稿写入本机'
      )
      const saved = readJson(inspirationPath)
      assert.equal(saved.allowExtraCast, true)
      assert.deepEqual(saved.castIds, [firstAgent.id, secondAgent.id])
      assert.deepEqual(
        saved.segments.map((segment) => segment.type),
        ['scene', 'dialogue', 'dialogue', 'narration']
      )
      const savedDialogues = saved.segments.filter(
        (segment) => segment.type === 'dialogue'
      )
      assert.equal(savedDialogues.length, 2)
      assert.equal(savedDialogues[0].agentId, secondAgent.id)
      assert.match(savedDialogues[1].agentId, /^extra-/)
      assert.equal(savedDialogues[1].agent.name, '同学甲')
      assert.equal(savedDialogues[1].content, '请问这里有人吗？')
      assert.equal(savedDialogues[1].agent.id, savedDialogues[1].agentId)
      assert.equal(savedDialogues[1].agent.avatarEmoji, '')

      await waitFor(
        () => {
          const threads = historyIndex().threads.filter(
            (thread) => thread.kind === 'inspiration'
          )
          return (
            threads.length === 1 &&
            threads[0].id === saved.historyId &&
            threads[0].messageCount === 4
          )
        },
        '临时角色故事写入历史记录'
      )
      const thread = historyIndex().threads.find(
        (item) => item.kind === 'inspiration'
      )
      const threadDocument = readThreadDocument(thread.id)
      assert.equal(threadDocument.allowExtraCast, true)
      assert.deepEqual(threadDocument.castIds, [firstAgent.id, secondAgent.id])
      assert.equal(threadDocument.messages.length, 4)
      assert.match(
        threadDocument.messages[2].agentId,
        /^extra-/
      )
      assert.equal(threadDocument.messages[2].agent.name, '同学甲')

      const afterState = await (await fetch(baseUrl + '/__state')).json()
      const stepRequests = afterState.requests.slice(
        beforeState.requests.length
      )
      assert.equal(stepRequests.length, 7)
      const extraRequests = stepRequests.filter(
        (request) =>
          request.messages &&
          /临时配角生成器/.test(request.messages[0].content || '')
      )
      assert.equal(extraRequests.length, 1)
      assert.equal(extraRequests[0].max_tokens, 2048)
      assert.match(
        extraRequests[0].messages[1].content,
        /雨夜的旧书店/
      )
      assert.ok(
        extraRequests[0].messages[1].content.includes(
          '我是' + secondAgent.name
        ),
        '临时配角请求应带上当前场景已经写出的对话'
      )
      assert.ok(
        extraRequests[0].messages[1].content.includes(priorText),
        '临时配角请求应带上当前故事的前文概要'
      )
      const directorRequests = stepRequests.filter(
        (request) =>
          request.messages &&
          /你是小说续写的内部调度/.test(request.messages[0].content || '')
      )
      assert.ok(directorRequests.length >= 2)
      assert.ok(
        directorRequests.some((request) =>
          /临时角色/.test(request.messages[0].content || '')
        ),
        '内部调度应获得临时角色选项'
      )
    })

    await step('删除智能体时保留历史话题', async () => {
      const agentsBefore = readJson(path.join(dataDir, 'agents.json'))
      const removedId = agentsBefore[0].id
      await page.click('[data-nav="agents"]')
      await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 2)
      await page.click('.agent-card:nth-child(1) [data-action="delete"]')
      await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 1)
      const agentsAfter = readJson(path.join(dataDir, 'agents.json'))
      assert.equal(agentsAfter.length, 1)
      assert.equal(agentsAfter[0].id, agentsBefore[1].id)
      const retained = historyIndex().threads.find(
        (thread) => thread.kind === 'single' && thread.agentId === removedId
      )
      assert.ok(retained, '删除智能体后，它的历史话题应保留')
      assert.equal(retained.agent.name, agentsBefore[0].name)
      assert.equal(readThreadDocument(retained.id).messages.length, 2)

      await page.click('[data-nav="chat"]')
      await page.waitForSelector('.page--chat')
      await page.waitForFunction(
        () => {
          const head = document.querySelector('.chat-head h2')
          return head && head.textContent === '头像测试'
        }
      )
      const deletedChat = await page.evaluate(() => ({
        head: document.querySelector('.chat-head h2').textContent,
        banner: document.getElementById('chat-banners').textContent,
        inputDisabled: document.getElementById('chat-input').disabled,
        newTopicDisabled: document.getElementById('chat-new-topic').disabled,
        titles: Array.from(document.querySelectorAll('.topic-pick__title')).map(
          (node) => node.textContent
        )
      }))
      assert.equal(deletedChat.head, '头像测试')
      assert.match(deletedChat.banner, /已被删除/)
      assert.equal(deletedChat.inputDisabled, true)
      assert.equal(deletedChat.newTopicDisabled, true)
      assert.deepEqual(deletedChat.titles, ['推理模式测试'])
      await page.click('[data-nav="agents"]')
      await page.waitForFunction(
        () => document.querySelectorAll('.agent-card').length === 1
      )
    })

    await step('非法 JSON 导入被拒绝且不改变列表', async () => {
      // 重新创建第二个智能体，后续无 Key 双人剧场需要两位。
      await page.click('#new-agent-btn')
      await page.waitForSelector('.agent-editor')
      await page.fill('#editor-name', '第三位')
      await page.fill('#editor-personality', '活泼。')
      await page.click('#editor-sample')
      await page.click('#editor-save')
      await page.waitForSelector('.agent-editor', { state: 'detached' })
      await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 2)

      await page.evaluate(() => {
        window.__echoNoticeAutoAccept = false
        window.__echoNotices = []
      })
      const badJsonPath = path.join(runRoot, 'bad.json')
      await fsp.writeFile(badJsonPath, '{ not json', 'utf8')
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
      }, badJsonPath)
      await page.click('#import-agent-btn')
      await page.waitForFunction(() => {
        const dialog = document.querySelector('dialog.notice-dialog[open]')
        return Boolean(dialog && dialog.textContent.includes('不是有效的 JSON'))
      })
      assert.match(
        await page.textContent(
          'dialog.notice-dialog[open] .confirm-message'
        ),
        /不是有效的 JSON/
      )
      assert.equal(await page.locator('.agent-card').count(), 2)
      await page.click('dialog.notice-dialog[open] [data-notice-ok]')
      await page.waitForSelector('dialog.notice-dialog[open]', {
        state: 'detached'
      })

      const badVersionPath = path.join(runRoot, 'bad-version.json')
      await fsp.writeFile(
        badVersionPath,
        JSON.stringify({ format: 'echo-agent', version: 2, agent: {} }),
        'utf8'
      )
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
      }, badVersionPath)
      await page.click('#import-agent-btn')
      await page.waitForFunction(() => {
        const dialog = document.querySelector('dialog.notice-dialog[open]')
        return Boolean(
          dialog && dialog.textContent.includes('不支持的智能体文件版本')
        )
      })
      assert.equal(await page.locator('.agent-card').count(), 2)
      await page.click('dialog.notice-dialog[open] [data-notice-ok]')
      await page.waitForSelector('dialog.notice-dialog[open]', {
        state: 'detached'
      })
      await page.evaluate(() => {
        window.__echoNoticeAutoAccept = true
      })
    })

    await step('清除 Key 后双人剧场禁用开始并提示', async () => {
      await page.click('[data-nav="settings"]')
      await page.waitForSelector('#settings-clear:not([disabled])')
      await page.evaluate(() => {
        window.__echoNotices = []
      })
      await page.click('#settings-clear')
      await page.waitForFunction(() =>
        (window.__echoNotices || []).some((notice) =>
          notice.message.includes('API Key 已清除')
        )
      )
      await page.click('[data-nav="duet"]')
      await page.waitForSelector('#duet-start')
      const duetConsoleWidth = await page
        .locator('.duet-console')
        .evaluate((node) => node.getBoundingClientRect().width)
      assert.equal(await page.isDisabled('#duet-start'), true)
      const alertText = await page.textContent('#duet-console-alert')
      assert.match(alertText, /还没有配置 DeepSeek API Key/)
      assert.equal(alertText.includes('还差一位'), false)
      await page.click('[data-nav="chat"]')
      await page.waitForSelector('#chat-input')
      assert.equal(await page.isDisabled('#chat-input'), true)

      await page.click('[data-nav="inspiration"]')
      await page.waitForSelector('.page--inspiration')
      await page.waitForSelector('#inspiration-prior-trigger')
      const inspirationConsoleWidth = await page
        .locator('.inspiration-console')
        .evaluate((node) => node.getBoundingClientRect().width)
      assert.ok(
        Math.abs(inspirationConsoleWidth - duetConsoleWidth) <= 1,
        '创作灵感左侧故事起点的宽度应与双人剧场导演台一致'
      )
      assert.equal(await page.isDisabled('#inspiration-generate'), true)
      assert.match(
        await page.textContent('#inspiration-console-alert'),
        /还没有配置 DeepSeek API Key/
      )
    })

    await step('阻止顶层导航到外部页面', async () => {
      const evilPath = path.join(runRoot, 'evil.html')
      await fsp.writeFile(
        evilPath,
        '<!doctype html><meta charset="utf-8"><title>EVIL</title><h1 id="evil">EVIL</h1>',
        'utf8'
      )
      const before = page.url()
      await page.evaluate((fileUrl) => {
        window.location.href = fileUrl
      }, 'file:///' + evilPath.replace(/\\/g, '/'))
      await page.waitForTimeout(800)
      assert.equal(page.url(), before)
      assert.equal(await page.locator('#evil').count(), 0)
      assert.equal(await page.locator('#page-root').count(), 1)
      assert.equal(consoleErrors.some((text) => text.includes('EVIL')), false)
    })

    await step('关闭后重启数据仍在', async () => {
      const activeAgents = readJson(path.join(dataDir, 'agents.json'))
      await page.evaluate(async (agents) => {
        await window.echo.history.save('thr-interrupted-test', {
          kind: 'duet',
          agentIds: [agents[0].id, agents[1].id],
          scenario: '中断恢复测试',
          durationMinutes: 1,
          intervalSeconds: 1,
          status: 'running',
          messages: []
        })
      }, activeAgents)
      await app.close()
      app = await electron.launch({
        executablePath: electronExe,
        args: [wrapper, '--no-sandbox', '--disable-gpu'],
        cwd: projectDir,
        env,
        timeout: 60000
      })
      page = await attach(app)
      await page.waitForSelector('#page-root:not([hidden])', { timeout: 20000 })
      await page.click('[data-nav="agents"]')
      await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 2)
      assert.equal(await page.locator('.agent-card .avatar--image img').count(), 0)
      assert.ok(
        historyIndex().threads.some((thread) => thread.kind === 'single'),
        '重启后历史话题仍在'
      )
      const recovered = historyIndex().threads.find(
        (thread) => thread.id === 'thr-interrupted-test'
      )
      assert.ok(recovered)
      assert.equal(recovered.status, 'done')
      assert.equal(recovered.finishReason, 'interrupted')
      assert.ok(recovered.endedAt)
    })
  } finally {
    if (app) await app.close().catch(() => undefined)
    await mock.close().catch(() => undefined)
  }

  const unexpected = consoleErrors.filter(
    (text) => !text.includes('Refused to connect') && !text.includes('Content Security Policy')
  )
  assert.deepEqual(pageErrors, [])
  assert.deepEqual(unexpected, [], '非预期的控制台错误：' + unexpected.join('\n'))
}

main().then(
  () => {
    console.log('\n[EXTRA RESULT] ALL PASS')
    for (const item of results) console.log(`  PASS  ${item.name}  ${item.ms}ms`)
    process.exit(0)
  },
  (error) => {
    console.error('\n[EXTRA RESULT] FAILED at step: ' + currentStep)
    console.error(error && error.stack ? error.stack : error)
    process.exit(1)
  }
)
