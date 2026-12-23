(function () {
  'use strict'

  const Echo = (window.Echo = window.Echo || {})
  Echo.views = Echo.views || {}

  const MODEL_OPTIONS = [
    { value: 'deepseek-chat', label: 'deepseek-chat' },
    { value: 'deepseek-reasoner', label: 'deepseek-reasoner' }
  ]

  const THEME_OPTIONS = [
    { value: 'system', label: '跟随系统', icon: 'monitor' },
    { value: 'light', label: '浅色', icon: 'sun' },
    { value: 'dark', label: '深色', icon: 'moon' }
  ]

  // 网络很快时也让“正在测试连接…”停留一下，避免加载态一闪而过。
  const CONNECTION_TEST_MIN_PENDING_MS = 650

  Echo.views.settings = function (ctx) {
    const element = document.createElement('div')
    element.className = 'page page--settings'

    let current = ctx.settings
    let busy = false
    let themeBusy = false

    const encryptionText = function (settings) {
      if (!settings.hasApiKey) {
        return '还没有保存 API Key。请先在 platform.deepseek.com 创建一个，再粘贴到下方。'
      }
      if (settings.apiKeyStorage === 'encrypted') {
        return 'Key 已保存在本机，并由系统安全存储加密。页面脚本无法读取它。'
      }
      return (
        '系统安全存储不可用，Key 目前以 Base64（并非加密）保存在本机数据目录的 secrets.json 中。请保护这台设备和该目录的访问权限。'
      )
    }

    element.innerHTML =
      '<header class="page-head page-head--compact">' +
      '  <div>' +
      '    <p class="eyebrow">SETTINGS · 连接与数据</p>' +
      '    <h1>设置</h1>' +
      '    <p class="page-desc">配置 DeepSeek API 连接。API Key 仅保存在本机，由应用在后台调用模型时使用。</p>' +
      '  </div>' +
      '</header>' +
      '<div class="settings-layout">' +
      '  <div class="settings-main">' +
      '    <section class="panel appearance-panel" id="appearance-panel" aria-labelledby="appearance-title">' +
      '      <div class="appearance-copy">' +
      '        <p class="eyebrow">APPEARANCE</p>' +
      '        <h2 id="appearance-title">外观</h2>' +
      '        <p class="hint">默认跟随系统，选择后立即生效。</p>' +
      '      </div>' +
      '      <div class="theme-options" role="radiogroup" aria-label="外观模式">' +
      THEME_OPTIONS.map(
        (option) =>
          '<button class="theme-option' +
          (option.value === (current.theme || 'system') ? ' is-active' : '') +
          '" type="button" role="radio" aria-checked="' +
          (option.value === (current.theme || 'system')) +
          '" data-theme-option="' +
          option.value +
          '">' +
          Echo.icon(option.icon, 16) +
          '<span>' +
          option.label +
          '</span></button>'
      ).join('') +
      '      </div>' +
      '    </section>' +
      '    <form class="panel settings-panel" id="settings-form" novalidate>' +
      '    <div class="settings-panel__head">' +
      '      <div>' +
      '        <p class="eyebrow">DEEPSEEK API</p>' +
      '        <h2>API 连接</h2>' +
      '      </div>' +
      '      <span class="badge" id="settings-key-badge"></span>' +
      '    </div>' +
      '    <div class="key-status" id="settings-key-status"></div>' +
      '    <label class="field">' +
      '      <span class="field-label">API Key</span>' +
      '      <span class="secret-input">' +
      '        <input id="settings-api-key" type="password" autocomplete="new-password" spellcheck="false" placeholder="sk-…">' +
      '        <button class="icon-btn" type="button" id="settings-toggle-key" aria-label="显示 API Key">' +
      Echo.icon('eye', 18) +
      '        </button>' +
      '      </span>' +
      '    </label>' +
      '    <div class="form-grid">' +
      '      <label class="field">' +
      '        <span class="field-label">模型</span>' +
      '        <span class="select-wrap">' +
      '          <select id="settings-model" aria-describedby="settings-model-hint">' +
      '            <option value="deepseek-chat">deepseek-chat</option>' +
      '            <option value="deepseek-reasoner">deepseek-reasoner</option>' +
      '          </select>' +
      '          <span class="select-wrap__chevron" aria-hidden="true">' +
      Echo.icon('chevronDown', 16) +
      '          </span>' +
      '        </span>' +
      '        <span class="field-error" id="settings-model-error" hidden></span>' +
      '        <span class="hint" id="settings-model-hint">deepseek-chat 响应更快，更适合角色对话；reasoner 更慢，也更费 token。</span>' +
      '      </label>' +
      '      <label class="field">' +
      '        <span class="field-label">API 地址</span>' +
      '        <input id="settings-base-url" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://api.deepseek.com">' +
      '        <span class="field-error" id="settings-base-url-error" hidden></span>' +
      '        <span class="hint">默认 https://api.deepseek.com。使用兼容代理时，可以填写带 /v1 的地址。</span>' +
      '      </label>' +
      '    </div>' +
      '    <div class="settings-actions">' +
      '      <button class="btn btn-primary" type="submit" id="settings-save">保存设置</button>' +
      '      <button class="btn btn-soft" type="button" id="settings-test">测试连接</button>' +
      '      <button class="btn btn-ghost btn-danger-text" type="button" id="settings-clear">清除 API Key</button>' +
      '    </div>' +
      '    </form>' +
      '  </div>' +
      '  <div class="settings-side">' +
      '    <section class="panel info-panel">' +
      '      <p class="eyebrow">PRIVACY</p>' +
      '      <h2>数据去哪了</h2>' +
      '      <ul class="info-list">' +
      '        <li>' +
      Echo.icon('lock', 16) +
      '<span>智能体、身份与人物设定、聊天语料、创作灵感草稿与历史记录、设置保存在本机应用数据目录。</span>' +
      '        </li>' +
      '        <li>' +
      Echo.icon('upload', 16) +
      '<span>对话或续写时，身份与人物设定、相关语料、近期消息，以及创作灵感中的前文概要和小说提纲、已生成的续写内容会发送到当前配置的 DeepSeek API。</span>' +
      '        </li>' +
      '        <li>' +
      Echo.icon('sparkles', 16) +
      '<span>新单人话题在首轮回复后，会把第一条用户消息和第一条助手回复再发送一次给 DeepSeek，用于总结话题标题；生成失败时保留第一条消息作为标题。</span>' +
      '        </li>' +
      '        <li>' +
      Echo.icon('chat', 16) +
      '<span>单人话题和双人场次保存在本机 history 目录，每个记录单独一个文件；创作灵感草稿保存在本机 inspiration.json。</span>' +
      '        </li>' +
      '        <li>' +
      Echo.icon('shield', 16) +
      '<span>应用没有遥测、广告或除 DeepSeek API 外的网络请求；界面不能连接其他网络。</span>' +
      '        </li>' +
      '      </ul>' +
      '    </section>' +
      '    <section class="panel data-panel">' +
      '      <p class="eyebrow">LOCAL DATA</p>' +
      '      <h2>本机数据</h2>' +
      '      <div class="data-row">' +
      '        <span class="field-label">应用版本</span>' +
      '        <code id="settings-version"></code>' +
      '      </div>' +
      '      <div class="data-row">' +
      '        <span class="field-label">数据目录</span>' +
      '        <code class="path-code" id="settings-data-dir"></code>' +
      '      </div>' +
      '      <button class="btn btn-ghost btn-small" type="button" id="settings-open-dir">' +
      Echo.icon('folder', 15) +
      '打开数据目录</button>' +
      '      <p class="hint">agents.json、settings.json、secrets.json、inspiration.json，以及 history/index.json 和 history/threads/ 都在这里。删除前请先退出应用并备份。</p>' +
      '    </section>' +
      '  </div>' +
      '</div>'

    const refs = {
      form: element.querySelector('#settings-form'),
      apiKey: element.querySelector('#settings-api-key'),
      toggleKey: element.querySelector('#settings-toggle-key'),
      model: element.querySelector('#settings-model'),
      baseUrl: element.querySelector('#settings-base-url'),
      save: element.querySelector('#settings-save'),
      test: element.querySelector('#settings-test'),
      clear: element.querySelector('#settings-clear'),
      keyBadge: element.querySelector('#settings-key-badge'),
      keyStatus: element.querySelector('#settings-key-status'),
      version: element.querySelector('#settings-version'),
      dataDir: element.querySelector('#settings-data-dir'),
      openDir: element.querySelector('#settings-open-dir'),
      themeOptions: Array.from(
        element.querySelectorAll('[data-theme-option]')
      )
    }

    function renderModelOptions() {
      const options = MODEL_OPTIONS.slice()
      if (
        current.model &&
        !options.some((option) => option.value === current.model)
      ) {
        // 旧版曾允许手动填写代理模型名；这些已保存的值仍保留为选项，避免丢失。
        options.push({
          value: current.model,
          label: current.model + '（当前已保存）'
        })
      }
      refs.model.innerHTML = options
        .map(
          (option) =>
            '<option value="' +
            Echo.escapeHtml(option.value) +
            '">' +
            Echo.escapeHtml(option.label) +
            '</option>'
        )
        .join('')
      refs.model.value = current.model || MODEL_OPTIONS[0].value
    }

    function renderThemeOptions() {
      const activeTheme = current.theme || 'system'
      refs.themeOptions.forEach((button) => {
        const active =
          button.getAttribute('data-theme-option') === activeTheme
        button.classList.toggle('is-active', active)
        button.setAttribute('aria-checked', active ? 'true' : 'false')
        button.disabled = themeBusy
      })
    }

    async function chooseTheme(theme) {
      if (
        themeBusy ||
        theme === (current.theme || 'system') ||
        !THEME_OPTIONS.some((option) => option.value === theme)
      ) {
        return
      }
      themeBusy = true
      renderThemeOptions()
      try {
        const view = await window.echo.settings.theme(theme)
        if (window.EchoTheme) window.EchoTheme.apply(view.theme)
        current = view
        ctx.setSettings(view)
      } catch (error) {
        void Echo.notice(
          '外观设置保存失败：' + Echo.errorMessage(error),
          'error'
        )
      } finally {
        themeBusy = false
        renderThemeOptions()
      }
    }

    function renderStatus() {
      refs.baseUrl.value = current.baseUrl
      renderModelOptions()
      renderThemeOptions()
      refs.version.textContent = current.version
      refs.dataDir.textContent = current.dataDir

      if (current.hasApiKey) {
        refs.keyBadge.className = 'badge badge--sage'
        refs.keyBadge.textContent = 'Key 已保存'
        refs.apiKey.placeholder = '已保存，留空表示保持不变'
        refs.clear.disabled = busy
      } else {
        refs.keyBadge.className = 'badge badge--warn'
        refs.keyBadge.textContent = '待配置'
        refs.apiKey.placeholder = 'sk-…'
        refs.clear.disabled = true
      }

      refs.keyStatus.innerHTML =
        '<span class="key-status__icon' +
        (current.hasApiKey ? ' is-ready' : '') +
        '">' +
        Echo.icon(current.hasApiKey ? 'check' : 'key', 18) +
        '</span>' +
        '<div><strong>' +
        (current.hasApiKey ? 'DeepSeek API Key 已配置' : '尚未配置 API Key') +
        '</strong><p>' +
        Echo.escapeHtml(encryptionText(current)) +
        '</p></div>'
    }

    function setBusy(nextBusy) {
      busy = nextBusy
      refs.save.disabled = busy
      refs.test.disabled = busy
      refs.clear.disabled = busy || !current.hasApiKey
      refs.save.textContent = busy ? '处理中…' : '保存设置'
    }

    async function saveSettings(event) {
      event.preventDefault()
      if (busy) return

      const baseUrl = refs.baseUrl.value.trim()
      const model = refs.model.value.trim()
      Echo.setFieldInvalid(refs.baseUrl, '')
      Echo.setFieldInvalid(refs.model, '')
      if (!baseUrl || !model) {
        if (!baseUrl) {
          Echo.setFieldInvalid(refs.baseUrl, '请填写 API 地址。')
        }
        if (!model) {
          Echo.setFieldInvalid(refs.model, '请选择模型。')
        }
        ;(!baseUrl ? refs.baseUrl : refs.model).focus()
        return
      }

      setBusy(true)
      try {
        const view = await window.echo.settings.save({
          baseUrl,
          model,
          apiKey: refs.apiKey.value.trim() || undefined
        })
        current = view
        ctx.setSettings(view)
        refs.apiKey.value = ''
        refs.apiKey.type = 'password'
        refs.toggleKey.innerHTML = Echo.icon('eye', 18)
        refs.toggleKey.setAttribute('aria-label', '显示 API Key')
        renderStatus()
        void Echo.notice('设置已保存。', 'success')
      } catch (error) {
        void Echo.notice(Echo.errorMessage(error), 'error')
      } finally {
        setBusy(false)
      }
    }

    async function testConnection() {
      if (busy) return
      setBusy(true)
      const pending = Echo.pendingNotice('正在测试连接…', {
        onCancel() {
          setBusy(false)
        }
      })
      const startedAt = performance.now()
      let message = ''
      let kind = 'error'
      try {
        const result = await window.echo.settings.test({
          apiKey: refs.apiKey.value.trim() || undefined,
          baseUrl: refs.baseUrl.value.trim() || undefined
        })
        if (result.ok) {
          kind = 'success'
          message =
            '连接成功 · 耗时 ' +
            result.latencyMs +
            ' 毫秒' +
            (result.modelCount
              ? ' · 返回 ' + result.modelCount + ' 个模型'
              : '')
        } else {
          message = result.error || '连接失败，请检查 API Key 与地址。'
        }
      } catch (error) {
        message = Echo.errorMessage(error)
      } finally {
        if (pending.canceled) return
        const remaining =
          CONNECTION_TEST_MIN_PENDING_MS - (performance.now() - startedAt)
        if (remaining > 0) {
          await new Promise((resolve) => {
            window.setTimeout(resolve, remaining)
          })
        }
        if (pending.canceled) return
        pending.finish(message, kind)
        setBusy(false)
      }
    }

    async function clearApiKey() {
      if (busy || !current.hasApiKey) return
      if (
        !(await Echo.confirm(
          '清除已保存的 DeepSeek API Key？\n\n清除后需要重新填写才能继续对话。'
        ))
      ) {
        return
      }

      setBusy(true)
      try {
        const view = await window.echo.settings.save({
          baseUrl: current.baseUrl,
          model: current.model,
          clearApiKey: true
        })
        current = view
        ctx.setSettings(view)
        refs.apiKey.value = ''
        renderStatus()
        void Echo.notice('API Key 已清除。', 'success')
      } catch (error) {
        void Echo.notice(Echo.errorMessage(error), 'error')
      } finally {
        setBusy(false)
      }
    }

    refs.baseUrl.addEventListener('input', () =>
      Echo.setFieldInvalid(refs.baseUrl, '')
    )
    refs.model.addEventListener('change', () =>
      Echo.setFieldInvalid(refs.model, '')
    )
    refs.form.addEventListener('submit', saveSettings)
    refs.test.addEventListener('click', () => void testConnection())
    refs.clear.addEventListener('click', () => void clearApiKey())
    refs.themeOptions.forEach((button) => {
      button.addEventListener('click', () => {
        void chooseTheme(button.getAttribute('data-theme-option'))
      })
    })

    refs.toggleKey.addEventListener('click', () => {
      const visible = refs.apiKey.type === 'text'
      refs.apiKey.type = visible ? 'password' : 'text'
      refs.toggleKey.innerHTML = Echo.icon(visible ? 'eye' : 'eyeOff', 18)
      refs.toggleKey.setAttribute(
        'aria-label',
        visible ? '显示 API Key' : '隐藏 API Key'
      )
    })

    refs.openDir.addEventListener('click', async () => {
      try {
        const result = await window.echo.app.openDataDir()
        if (!result || !result.ok) {
          void Echo.notice(
            '无法打开数据目录' +
              (result && result.error ? '：' + result.error : '。'),
            'error'
          )
        }
      } catch (error) {
        void Echo.notice(Echo.errorMessage(error), 'error')
      }
    })

    renderStatus()
    setBusy(false)

    return { element }
  }
})()
