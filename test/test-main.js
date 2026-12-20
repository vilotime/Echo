'use strict'

/**
 * 测试入口：先设置隔离的 userData 目录，再加载项目真实的 main.js。
 * 仅用于自动化测试，不会被打包。
 */
const path = require('node:path')
const { app } = require('electron')

const projectDir = process.env.ECHO_TEST_PROJECT_DIR
if (!projectDir) throw new Error('缺少 ECHO_TEST_PROJECT_DIR')

if (process.env.ECHO_TEST_DATA_DIR) {
  app.setPath('userData', process.env.ECHO_TEST_DATA_DIR)
}

require(path.join(projectDir, 'main.js'))
