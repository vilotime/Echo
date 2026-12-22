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
      assert.equal(await page.isDisabled('#duet-start'), true)
      const alertText = await page.textContent('#duet-console-alert')
      assert.match(alertText, /还没有配置 DeepSeek API Key/)
      assert.equal(alertText.includes('还差一位'), false)
      await page.click('[data-nav="chat"]')
      await page.waitForSelector('#chat-input')
      assert.equal(await page.isDisabled('#chat-input'), true)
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
