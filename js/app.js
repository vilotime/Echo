(function () {
  'use strict'

  // Windows / Linux 的无框标题栏使用 Window Controls Overlay：
  // 系统图标和标题文字都不显示，只保留右上角原生窗口按钮；
  // 渲染层用 .window-drag 提供顶部透明拖拽区域。
  if (navigator.windowControlsOverlay) {
    document.documentElement.classList.add('has-window-controls-overlay')
  }

  const Echo = (window.Echo = window.Echo || {})

  const state = {
    agents: [],
    settings: null,
    inspiration: null,
    duet: null,
    page: 'chat',
    view: null,
    pendingCreateAgent: false
  }

  let booting = false

  function makeContext() {
    return {
      get agents() {
        return state.agents
      },
      get settings() {
        return state.settings
      },
      get inspiration() {
        return state.inspiration
      },
      setInspiration(inspiration) {
        state.inspiration = inspiration
      },
      get duet() {
        return state.duet
      },
      setDuet(duet) {
        state.duet = duet
      },
      setAgents(agents) {
        state.agents = Array.isArray(agents) ? agents : []
      },
      setSettings(settings) {
        state.settings = settings
        updateSidebar()
      },
      navigate(page) {
        return navigateTo(page)
      },
      openAgentCreator() {
        return navigateTo('agents', { openAgentCreator: true })
      },
      consumeOpenAgentEditor() {
        const shouldOpen = state.pendingCreateAgent
        state.pendingCreateAgent = false
        return shouldOpen
      }
    }
  }

  function updateSidebar() {
    const pageRoot = document.getElementById('page-root')
    if (pageRoot) pageRoot.dataset.page = state.page

    document.querySelectorAll('.nav-item').forEach((button) => {
      const active = button.getAttribute('data-nav') === state.page
      button.classList.toggle('is-active', active)
      if (active) button.setAttribute('aria-current', 'page')
      else button.removeAttribute('aria-current')
    })

    const pill = document.getElementById('api-pill')
    const pillText = document.getElementById('api-pill-text')
    if (!pill || !pillText) return

    if (!state.settings) {
      pill.classList.remove('is-ready')
      pillText.textContent = '正在检查 API…'
    } else if (state.settings.hasApiKey) {
      pill.classList.add('is-ready')
      pillText.textContent = 'DeepSeek API 已就绪'
    } else {
      pill.classList.remove('is-ready')
      pillText.textContent = '等待配置 API Key'
    }
  }

  function showLoading(show) {
    const loading = document.getElementById('app-loading')
    const pageRoot = document.getElementById('page-root')
    if (loading) loading.hidden = !show
    if (pageRoot && show) pageRoot.hidden = true
  }

  function hideFatal() {
    const fatal = document.getElementById('fatal-root')
    if (fatal) {
      fatal.hidden = true
      fatal.innerHTML = ''
    }
  }

  function showFatal(title, message, onRetry) {
    const pageRoot = document.getElementById('page-root')
    const fatal = document.getElementById('fatal-root')
    if (!fatal) return
    if (pageRoot) pageRoot.hidden = true
    showLoading(false)
    fatal.hidden = false
    fatal.innerHTML =
      '<div class="fatal-card card">' +
      '<div class="fatal-card__mark" aria-hidden="true">' +
      Echo.icon('alert', 28) +
      '</div>' +
      '<p class="eyebrow">SOMETHING WENT WRONG</p>' +
      '<h1>' +
      Echo.escapeHtml(title) +
      '</h1>' +
      '<p>' +
      Echo.escapeHtml(message) +
      '</p>' +
      (onRetry
        ? '<button class="btn btn-primary" type="button" id="fatal-retry">再试一次</button>'
        : '') +
      '</div>'
    const retry = fatal.querySelector('#fatal-retry')
    if (retry && onRetry) retry.addEventListener('click', onRetry)
  }

  function showPageError(error) {
    const pageRoot = document.getElementById('page-root')
    if (!pageRoot) return
    const message = Echo.errorMessage(error)
    pageRoot.hidden = false
    pageRoot.innerHTML =
      '<div class="page">' +
      '<div class="empty-state card">' +
      '<div class="empty-state__mark" aria-hidden="true">' +
      Echo.icon('alert', 26) +
      '</div>' +
      '<p class="eyebrow">PAGE FAILED TO LOAD</p>' +
      '<h2>这个页面暂时没有打开</h2>' +
      '<p>' +
      Echo.escapeHtml(message) +
      '</p>' +
      '<div class="empty-state__actions">' +
      '<button class="btn btn-primary" type="button" id="page-retry">重试</button>' +
      '</div>' +
      '</div>' +
      '</div>'
    const retry = pageRoot.querySelector('#page-retry')
    retry.addEventListener('click', () => mountPage(state.page))
  }

  function mountPage(page) {
    const pageRoot = document.getElementById('page-root')
    if (!pageRoot) return false
    hideFatal()
    pageRoot.hidden = false

    try {
      const view = Echo.views[page](makeContext())
      if (!view || !view.element) throw new Error('页面没有返回可渲染的内容。')
      state.view = view
      pageRoot.replaceChildren(view.element)
      if (typeof view.mounted === 'function') view.mounted()
      return true
    } catch (error) {
      console.error('[echo] 页面渲染失败：', error)
      state.view = null
      state.pendingCreateAgent = false
      showPageError(error)
      return false
    }
  }

  async function navigateTo(page, options) {
    if (!Echo.views[page]) return false
    if (page === state.page && state.view) return false

    const currentView = state.view
    if (currentView && typeof currentView.beforeLeave === 'function') {
      const allowed = await currentView.beforeLeave()
      if (!allowed) return false
      // 等待确认框期间如果页面已经被其他导航替换，就不要继续切换。
      if (state.view !== currentView) return false
    }

    if (state.view && typeof state.view.destroy === 'function') {
      state.view.destroy()
    }
    state.view = null
    state.page = page
    state.pendingCreateAgent = Boolean(options && options.openAgentCreator)
    document.getElementById('modal-root')?.replaceChildren()
    updateSidebar()
    const pageRoot = document.getElementById('page-root')
    if (pageRoot) pageRoot.scrollTop = 0
    return mountPage(page)
  }

  async function boot() {
    if (booting) return
    booting = true
    hideFatal()
    showLoading(true)

    if (!window.echo) {
      booting = false
      showFatal(
        '没有检测到 Electron 桥接',
        '请通过 npm start 启动应用。直接用浏览器打开 index.html 时，页面无法访问本机文件与 DeepSeek 设置。',
        null
      )
      return
    }

    try {
      const [agents, settings, threads, inspiration] = await Promise.all([
        window.echo.agents.list(),
        window.echo.settings.get(),
        window.echo.history.list(),
        window.echo.inspiration.get()
      ])
      state.agents = Array.isArray(agents) ? agents : []
      state.settings = settings
      state.inspiration = inspiration || null
      if (window.EchoTheme) window.EchoTheme.apply(settings.theme)
      Echo.historyStore.init(threads)
      state.page = 'chat'
      state.view = null
      state.pendingCreateAgent = false
      showLoading(false)
      updateSidebar()
      navigateTo('chat')
    } catch (error) {
      console.error('[echo] 启动失败：', error)
      showFatal('加载本机数据失败', Echo.errorMessage(error), () => {
        void boot()
      })
    } finally {
      booting = false
    }
  }

  function bindShellEvents() {
    document.querySelectorAll('[data-nav]').forEach((button) => {
      button.addEventListener('click', () => {
        const page = button.getAttribute('data-nav')
        if (page) navigateTo(page)
      })
    })

    const pill = document.getElementById('api-pill')
    if (pill) {
      pill.addEventListener('click', () => navigateTo('settings'))
    }
  }

  window.addEventListener('unhandledrejection', (event) => {
    console.error('[echo] 未处理的异步错误：', event.reason)
    Echo.toast(
      '发生了一个未处理的错误：' + Echo.errorMessage(event.reason),
      'error'
    )
  })

  function start() {
    Echo.fillIcons(document)
    bindShellEvents()
    updateSidebar()
    void boot()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start)
  } else {
    start()
  }
})()
