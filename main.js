'use strict'

const { app, BrowserWindow, nativeTheme, session } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { registerIpcHandlers } = require('./main/ipc')
const store = require('./main/store')

// 界面与安装产品名改为 Echo智能体，但内部应用名保持不变，
// 这样已有 userData（%APPDATA%\echo-agents）和数据目录不会被切换到新路径。
app.setName('echo-agents')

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

/**
 * 确定 userData 目录。
 *
 * 在受限终端/沙箱里（例如我们的自动化环境），Electron 子进程可能无权写
 * %APPDATA%\echo-agents，导致保存设置时报 EPERM。这里先验证默认目录是否
 * 可写；不可写时回退到项目/工作目录下的 .echo-data，或临时目录。
 * 也可以用环境变量 ECHO_USER_DATA_DIR 显式指定数据目录。
 */
function trySetUserData(dir) {
  try {
    app.setPath('userData', dir)
    return true
  } catch (error) {
    console.warn(
      `[echo] 无法设置数据目录（${dir}）：${error && error.message ? error.message : error}`
    )
    return false
  }
}

function configureDataDirectory() {
  const explicit = String(process.env.ECHO_USER_DATA_DIR || '').trim()
  if (explicit) {
    trySetUserData(path.resolve(explicit))
    return
  }

  let current = ''
  try {
    current = app.getPath('userData')
  } catch (error) {
    console.warn(
      `[echo] 无法读取默认数据目录：${error && error.message ? error.message : error}`
    )
    return
  }
  if (canWriteDirectory(current)) return

  const candidates = []
  if (app.isPackaged) {
    candidates.push(path.join(process.cwd(), '.echo-data'))
    try {
      candidates.push(path.join(app.getPath('temp'), 'echo-agents'))
    } catch {
      // 无法读取临时目录时跳过。
    }
  } else {
    try {
      candidates.push(path.join(app.getAppPath(), '.echo-data'))
    } catch {
      // 无法读取应用目录时跳过。
    }
  }

  for (const candidate of candidates) {
    if (canWriteDirectory(candidate) && trySetUserData(candidate)) {
      console.warn(
        `[echo] 默认数据目录不可写（${current}），已改用 ${candidate}。`
      )
      return
    }
  }

  console.error(
    `[echo] 数据目录不可写（${current}），回退目录也不可用；保存设置会失败。可用 ECHO_USER_DATA_DIR 指定可写目录。`
  )
}

try {
  configureDataDirectory()
} catch (error) {
  console.warn(
    `[echo] 数据目录探测失败，继续使用 Electron 默认目录：${error && error.message ? error.message : error}`
  )
}

let mainWindow = null

const WINDOW_BACKGROUND = {
  light: '#EBE4D8',
  dark: '#14110E'
}

// Windows / Linux 使用无文字、无图标的无框标题栏，并在右上角保留原生窗口按钮。
// 顶部 32px 由渲染层的 .window-drag 提供透明拖拽区域，透明覆盖层不遮挡页面背景。
const WINDOW_CONTROLS_HEIGHT = 32
const useWindowControlsOverlay =
  process.platform === 'win32' || process.platform === 'linux'

function effectiveWindowBackground() {
  return nativeTheme.shouldUseDarkColors
    ? WINDOW_BACKGROUND.dark
    : WINDOW_BACKGROUND.light
}

function windowControlsOverlay() {
  return {
    color: '#00000000',
    symbolColor: nativeTheme.shouldUseDarkColors ? '#f0e9dc' : '#2c251e',
    height: WINDOW_CONTROLS_HEIGHT
  }
}

function syncWindowChrome() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.setBackgroundColor(effectiveWindowBackground())
  if (useWindowControlsOverlay) {
    mainWindow.setTitleBarOverlay(windowControlsOverlay())
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: 'Echo智能体',
    backgroundColor: effectiveWindowBackground(),
    ...(useWindowControlsOverlay
      ? {
          titleBarStyle: 'hidden',
          titleBarOverlay: windowControlsOverlay()
        }
      : {}),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false
    }
  })

  // 系统标题栏隐藏，但窗口标题固定为「Echo智能体」，供任务栏和 Alt+Tab 显示；
  // 页面切换也不能把「Echo智能体 · 页面名」写回窗口标题。
  mainWindow.webContents.on('page-title-updated', (event) => {
    event.preventDefault()
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setTitle('Echo智能体')
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (process.env.ECHO_DEVTOOLS === '1') {
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  }

  mainWindow.loadFile(path.join(__dirname, 'index.html'))
}

app.whenReady().then(async () => {
  app.setAppUserModelId('com.echo.agents')

  // 在创建窗口前恢复外观设置，避免启动时先闪一下默认主题。
  try {
    const storedSettings = await store.getStoredSettings()
    nativeTheme.themeSource = storedSettings.theme
  } catch {
    nativeTheme.themeSource = 'system'
  }
  nativeTheme.on('updated', syncWindowChrome)

  // 本应用不需要任何系统权限；所有文件读写都由主进程完成。
  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, _permission, callback) => callback(false)
  )

  registerIpcHandlers()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.on('will-navigate', (event) => {
    // 应用是单页界面，不需要任何顶层页面导航。
    // file:// 页面的 origin 都是 "null"，按 origin 比较会放过拖入本地文件等导航，
    // 导致外部页面继承 preload 暴露的 API，所以这里一律阻止。
    event.preventDefault()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
