'use strict'

/**
 * 测试中自动点击应用内确认框的「确定」和结果提示框的「知道了」。
 * 它只点击真实渲染出的 <dialog>，不绕过 Echo.confirm / Echo.notice 和界面逻辑。
 */
function installConfirmAutoAccept() {
  if (window.__echoConfirmAutoAcceptInstalled) return
  window.__echoConfirmAutoAcceptInstalled = true
  if (typeof window.__echoConfirmAutoAccept !== 'boolean') {
    window.__echoConfirmAutoAccept = true
  }
  if (typeof window.__echoNoticeAutoAccept !== 'boolean') {
    window.__echoNoticeAutoAccept = true
  }
  if (!Array.isArray(window.__echoNotices)) {
    window.__echoNotices = []
  }

  const accept = () => {
    const notice = document.querySelector('dialog.notice-dialog[open]')
    if (notice) {
      if (!window.__echoNoticeAutoAccept) return
      const button = notice.querySelector('[data-notice-ok]')
      if (button && !button.disabled) {
        window.__echoNotices.push({
          title:
            (notice.querySelector('h2') || {}).textContent || '',
          message:
            (notice.querySelector('.confirm-message') || {}).textContent || ''
        })
        button.click()
      }
      return
    }
    if (!window.__echoConfirmAutoAccept) return
    const dialog = document.querySelector('dialog.confirm-dialog[open]')
    if (!dialog) return
    const button = dialog.querySelector('[data-confirm-ok]')
    if (button && !button.disabled) button.click()
  }

  const start = () => {
    if (window.__echoConfirmAutoAcceptObserver) return
    const target = document.documentElement || document
    if (!target || typeof target.nodeType !== 'number') return
    const observer = new MutationObserver(accept)
    observer.observe(target, { childList: true, subtree: true })
    window.__echoConfirmAutoAcceptObserver = observer
    accept()
  }

  // addInitScript 可能在 DOM 尚未创建好时执行；等 DOM 可观察后再挂监听。
  if (document.readyState === 'loading' || !document.documentElement) {
    window.addEventListener('DOMContentLoaded', start, { once: true })
  } else {
    start()
  }
}

async function installConfirmAutoAcceptOnPage(page) {
  await page.addInitScript(installConfirmAutoAccept)
  await page.evaluate(installConfirmAutoAccept)
}

module.exports = { installConfirmAutoAcceptOnPage }
