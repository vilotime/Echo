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
    // Electron 原生确认框不会触发 Playwright 的 dialog 事件，按主进程接口兜底自动确认。
    await instance.evaluate(({ dialog }) => {
      dialog.showMessageBoxSync = (...args) => {
        const options = args.length > 1 ? args[1] : args[0]
        globalThis.__echoConfirmCalls = globalThis.__echoConfirmCalls || []
        globalThis.__echoConfirmCalls.push(options)
        return 0
      }
    })
    const first = await instance.firstWindow()
    first.on('pageerror', (error) => pageErrors.push(String((error && error.stack) || error)))
    first.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    return first
  }

  try {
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
      await page.click('#settings-save')
      await page.waitForFunction(() =>
        document.getElementById('settings-feedback').textContent.includes('设置已保存')
      )
    })

    await step('reasoner 不发送 temperature；对话记录写入 chats.json', async () => {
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
      const chats = readJson(path.join(dataDir, 'chats.json'))
      assert.equal(chats[agentA.id].length, 2)
    })

    await step('删除智能体时同步清除它的单人对话', async () => {
      const agentsBefore = readJson(path.join(dataDir, 'agents.json'))
      const removedId = agentsBefore[0].id
      await page.click('[data-nav="agents"]')
      await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 2)
      await page.click('.agent-card:nth-child(1) [data-action="delete"]')
      await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 1)
      const agentsAfter = readJson(path.join(dataDir, 'agents.json'))
      assert.equal(agentsAfter.length, 1)
      assert.equal(agentsAfter[0].id, agentsBefore[1].id)
      const chats = readJson(path.join(dataDir, 'chats.json'))
      assert.equal(Object.prototype.hasOwnProperty.call(chats, removedId), false)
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

      const badJsonPath = path.join(runRoot, 'bad.json')
      await fsp.writeFile(badJsonPath, '{ not json', 'utf8')
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
      }, badJsonPath)
      await page.click('#import-agent-btn')
      await page.waitForSelector('#agents-alert:not([hidden])')
      assert.match(await page.textContent('#agents-alert'), /不是有效的 JSON/)
      assert.equal(await page.locator('.agent-card').count(), 2)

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
      await page.waitForFunction(() =>
        document.getElementById('agents-alert').textContent.includes('不支持的智能体文件版本')
      )
      assert.equal(await page.locator('.agent-card').count(), 2)
    })

    await step('清除 Key 后双人剧场禁用开始并提示', async () => {
      await page.click('[data-nav="settings"]')
      await page.waitForSelector('#settings-clear:not([disabled])')
      await page.click('#settings-clear')
      await page.waitForFunction(() =>
        document.getElementById('settings-feedback').textContent.includes('API Key 已清除')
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
