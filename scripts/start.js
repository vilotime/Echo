'use strict'

/**
 * 启动 Electron 的包装入口。
 *
 * 1. 显式移除 ELECTRON_RUN_AS_NODE，避免从某些终端/自动化环境继承该变量后
 *    Electron 被当成普通 Node 运行时（表现为 `npm start` 什么也不显示或报错）。
 * 2. 当前构建/测试环境的 Chromium OS 沙箱无法初始化，统一以 --no-sandbox 启动。
 *    这只关闭 OS 级沙箱；main.js 中 webPreferences 的 sandbox / contextIsolation
 *    等应用内隔离配置保持不变。
 */
const { spawn } = require('node:child_process')
const path = require('node:path')

const electron = require('electron')
const projectDir = path.resolve(__dirname, '..')
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

// 传项目目录，让 Electron 正确读取 package.json 的应用名与版本（userData 路径、
// 设置页版本号都依赖它）。Electron 33 在 Windows 上通过目录入口会崩溃，
// 项目已升级到 Electron 43 规避该问题。
const child = spawn(electron, [projectDir, '--no-sandbox', ...process.argv.slice(2)], {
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
