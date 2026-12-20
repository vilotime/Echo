'use strict'

/**
 * 启动 Electron 的包装入口。
 *
 * 1. 显式移除 ELECTRON_RUN_AS_NODE，避免从某些终端/自动化环境继承该变量后
 *    Electron 被当成普通 Node 运行时（表现为 `npm start` 什么也不显示或报错）。
 * 2. 当前构建/测试环境的 Chromium OS 沙箱无法初始化，统一以 --no-sandbox 启动。
 *    这只关闭 OS 级沙箱；main.js 中 webPreferences 的 sandbox / contextIsolation
 *    等应用内隔离配置保持不变。
 * 3. 启动前先探测默认 userData（Windows 为 %APPDATA%\echo-agents）能否写入。
 *    AppData 始终优先；只有它不可写时，才通过 --user-data-dir 把 Chromium
 *    的 userData 提前指向项目的 .echo-data，避免 Electron 在加载 main.js
 *    之前就因为无法创建 AppData 目录而退出。也可以用 ECHO_USER_DATA_DIR
 *    显式指定数据目录。
 */
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const electron = require('electron')
const projectDir = path.resolve(__dirname, '..')
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const packageName =
  JSON.parse(fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8')).name ||
  'echo-agents'

function defaultUserDataDir() {
  if (process.platform === 'win32') {
    return process.env.APPDATA ? path.join(process.env.APPDATA, packageName) : null
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', packageName)
  }
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
  return path.join(configHome, packageName)
}

function canWriteDirectory(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true })
    const probe = path.join(dir, `.echo-write-probe-${process.pid}`)
    fs.writeFileSync(probe, 'ok')
    fs.rmSync(probe, { force: true })
    return true
  } catch {
    return false
  }
}

function resolveUserDataOverride() {
  const explicit = String(env.ECHO_USER_DATA_DIR || '').trim()
  if (explicit) {
    const resolved = path.resolve(explicit)
    env.ECHO_USER_DATA_DIR = resolved
    return resolved
  }

  const standard = defaultUserDataDir()
  if (standard && canWriteDirectory(standard)) return null

  const fallback = path.join(projectDir, '.echo-data')
  if (canWriteDirectory(fallback)) {
    env.ECHO_USER_DATA_DIR = fallback
    console.warn(
      `[start] 默认数据目录不可写（${standard || '未知'}），改用 ${fallback}。`
    )
    return fallback
  }

  console.warn('[start] 默认数据目录和回退目录都不可写，Electron 可能会启动失败。')
  return null
}

const userDataDir = resolveUserDataOverride()

// 传项目目录，让 Electron 正确读取 package.json 的应用名与版本（userData 路径、
// 设置页版本号都依赖它）。Electron 33 在 Windows 上通过目录入口会崩溃，
// 项目已升级到 Electron 43 规避该问题。
const args = [projectDir, '--no-sandbox']
if (userDataDir) args.push(`--user-data-dir=${userDataDir}`)
args.push(...process.argv.slice(2))

const child = spawn(electron, args, {
  cwd: projectDir,
  env,
  stdio: 'inherit'
})

child.on('error', (error) => {
  console.error('[start] 无法启动 Electron：' + (error && error.message ? error.message : error))
  process.exitCode = 1
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.exitCode = 1
    return
  }
  process.exitCode = typeof code === 'number' ? code : 1
})
