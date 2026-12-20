'use strict'

const fs = require('node:fs/promises')
const path = require('node:path')

/**
 * 打包后清理。Echo 是纯 2D/Canvas 界面，不使用 WebGPU；
 * Windows 版 Electron 自带的 DirectX 着色器编译器（dxcompiler.dll / dxil.dll，
 * 约 26 MB）与应用无关，删掉可以缩小安装包。若将来使用 WebGPU，请移除这里的清理。
 */
const UNUSED_WINDOWS_FILES = ['dxcompiler.dll', 'dxil.dll']

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return

  await Promise.all(
    UNUSED_WINDOWS_FILES.map((name) =>
      fs.rm(path.join(context.appOutDir, name), { force: true }).catch(() => undefined)
    )
  )
}
