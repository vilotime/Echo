'use strict'

/**
 * electron-builder 包装入口。
 *
 * electron-builder 生成 Windows NSIS 安装包时，会先编译一个只含卸载器的中间
 * 安装器，再“运行”它来生成卸载器。这个运行步骤在受限环境里会失败（NSIS 报
 * “Error writing temporary file. Make sure your temp folder is valid.”）。
 * 这里改为用 electron-builder 自带的 UninstallerReader 直接解析中间安装器并
 * 提取卸载器，跳过运行步骤；这是 electron-builder 在 macOS Catalina 上本来就
 * 使用的路径，产出的卸载器和最终安装包结构不变。
 *
 * 用法：`npm run dist`、`npm run dist:dir`；其余参数原样传给 electron-builder。
 */
const fs = require('node:fs')
const path = require('node:path')

const projectDir = path.resolve(__dirname, '..')
const builderCli = path.join(
  projectDir,
  'node_modules',
  'electron-builder',
  'out',
  'cli',
  'cli.js'
)

process.env.NO_UPDATE_NOTIFIER = '1'
delete process.env.ELECTRON_RUN_AS_NODE

if (process.platform === 'win32') {
  const wine = require('app-builder-lib/out/wine')
  const { UninstallerReader } = require('app-builder-lib/out/targets/nsis/nsisUtil')
  const { sanitizeFileName } = require('app-builder-lib/out/util/filename')
  const name = JSON.parse(
    fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8')
  ).name
  const uninstallerName = `__uninstaller-nsis-${sanitizeFileName(name)}.exe`
  const originalExecWine = wine.execWine

  wine.execWine = function execWineWithUninstallerReader(
    file,
    file64 = null,
    appArgs = [],
    options = {}
  ) {
    // 只有 NSIS 生成卸载器这一处调用会传 __COMPAT_LAYER（rcedit 等调用不传）。
    if (options && options.env && options.env.__COMPAT_LAYER === 'RunAsInvoker') {
      const uninstallerPath = path.join(path.dirname(file), uninstallerName)
      return UninstallerReader.exec(file, uninstallerPath)
    }
    return originalExecWine.call(this, file, file64, appArgs, options)
  }
}

process.chdir(projectDir)
// electron-builder 的 cli.js 在被 require 时会直接解析 process.argv 并执行构建。
process.argv = [process.argv[0], builderCli, ...process.argv.slice(2)]
require(builderCli)
