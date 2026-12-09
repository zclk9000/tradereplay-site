// The account control at the top right of every page.
//
// The site and the web version share one sign-in, done on the web
// version's page (/app/, session in `tradereplay:web-account:v1`; see
// /app/account.js). There is no other sign-in on the site.
//
// - Signed out: 登录 opens that sign-in, which comes back to the page the
//   visitor was on (/app/?return=<this page>).
// - Every link into the web version opens it in this page's language
//   (/app/?lang=en|zh); the web version takes that once, for this browser.
// - Signed in: the control shows the account email and opens a small menu:
//   网页版, 推荐返利, 退出登录. The web version's address appears only here,
//   to signed-in visitors, until it is announced.
//
// The referral page's own earlier sign-in still counts until it expires
// (30 days from 2026-12-04).
(() => {
  const WEB_SESSION_KEY = 'tradereplay:web-account:v1'
  const LEGACY_SESSION_KEY = 'tradereplay-referral-session'
  const APP_PATH = '/app/'
  const ACCOUNT_SCRIPT = '/app/account.js'
  const originals = new WeakMap()
  let menu = null
  let menuOwner = null
  let signingOut = false
  let accountLoading = null

  const english = () => document.documentElement.lang === 'en'
  const L = (zh, en) => (english() ? en : zh)
  const pageLanguage = () => (english() ? 'en' : 'zh')

  function readJson(key) {
    try {
      return JSON.parse(window.localStorage.getItem(key) || 'null')
    } catch {
      // Storage is optional; the control simply says 登录.
      return null
    }
  }

  function readSession() {
    const web = readJson(WEB_SESSION_KEY)
    if (web && web.v === 1 && typeof web.email === 'string' && web.email && web.refreshTokenExpiresAt > Date.now()) {
      return { email: web.email }
    }
    const legacy = readJson(LEGACY_SESSION_KEY)
    if (
      legacy &&
      typeof legacy.token === 'string' &&
      typeof legacy.email === 'string' &&
      legacy.expiresAt > Date.now()
    ) {
      return { email: legacy.email }
    }
    return null
  }

  /** The web version's sign-in, coming back to this page. */
  function signInUrl() {
    const back = `${window.location.pathname}${window.location.search}${window.location.hash}`
    return `${APP_PATH}?return=${encodeURIComponent(back)}&lang=${pageLanguage()}`
  }

  /** The header pill, hero and chooser links into the web version carry this
   *  page's language too. Run again when the language changes. */
  function updateAppLinks() {
    document.querySelectorAll('a[href^="/app/"]').forEach((link) => {
      const url = new URL(link.getAttribute('href'), window.location.origin)
      if (url.searchParams.get('lang') === pageLanguage()) return
      url.searchParams.set('lang', pageLanguage())
      link.setAttribute('href', `${url.pathname}${url.search}${url.hash}`)
    })
  }

  // ── Menu ─────────────────────────────────────────────────────────────

  function menuItem(tag, action) {
    const item = document.createElement(tag)
    item.className = 'account-menu-item'
    item.setAttribute('role', 'menuitem')
    item.dataset.action = action
    if (tag === 'button') item.type = 'button'
    return item
  }

  function buildMenu() {
    const node = document.createElement('div')
    node.className = 'account-menu'
    node.id = 'account-menu'
    node.setAttribute('role', 'menu')
    node.hidden = true

    const email = document.createElement('div')
    email.className = 'account-menu-email'
    const web = menuItem('a', 'web')
    web.href = APP_PATH
    const referral = menuItem('a', 'referral')
    const separator = document.createElement('div')
    separator.className = 'account-menu-separator'
    separator.setAttribute('role', 'separator')
    const signOutItem = menuItem('button', 'sign-out')
    signOutItem.addEventListener('click', () => {
      void signOut()
    })
    node.append(email, web, referral, separator, signOutItem)

    node.addEventListener('keydown', (event) => {
      const items = [...node.querySelectorAll('[role="menuitem"]')]
      const at = items.indexOf(document.activeElement)
      if (event.key === 'Escape') {
        event.preventDefault()
        closeMenu({ focusOwner: true })
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        items[(at + step + items.length) % items.length]?.focus()
      } else if (event.key === 'Tab') {
        closeMenu()
      }
    })
    document.body.append(node)
    return node
  }

  function fillMenu(session) {
    menu.querySelector('.account-menu-email').textContent = session.email
    const web = menu.querySelector('[data-action="web"]')
    web.textContent = L('网页版', 'Web version')
    web.href = `${APP_PATH}?lang=${pageLanguage()}`
    const referral = menu.querySelector('[data-action="referral"]')
    referral.textContent = L('推荐返利', 'Referral rewards')
    referral.href = `/referral?lang=${english() ? 'en' : 'zh'}`
    if (document.body.dataset.page === 'referral') referral.setAttribute('aria-current', 'page')
    menu.querySelector('[data-action="sign-out"]').textContent = L('退出登录', 'Sign out')
  }

  /** Under the control's right edge; the menu is fixed to the viewport so
   *  no header layout changes for it. */
  function placeMenu() {
    if (!menu || menu.hidden || !menuOwner) return
    const rect = menuOwner.getBoundingClientRect()
    menu.style.top = `${Math.round(rect.bottom + 8)}px`
    menu.style.right = `${Math.max(8, Math.round(document.documentElement.clientWidth - rect.right))}px`
  }

  function openMenu(owner, { focusFirst = false } = {}) {
    const session = readSession()
    if (!session) return
    void loadAccount()
    menu ??= buildMenu()
    if (menuOwner && menuOwner !== owner) menuOwner.setAttribute('aria-expanded', 'false')
    menuOwner = owner
    fillMenu(session)
    menu.hidden = false
    owner.setAttribute('aria-expanded', 'true')
    placeMenu()
    if (focusFirst) menu.querySelector('[role="menuitem"]')?.focus()
  }

  function closeMenu({ focusOwner = false } = {}) {
    if (!menu || menu.hidden) return
    menu.hidden = true
    menuOwner?.setAttribute('aria-expanded', 'false')
    if (focusOwner) menuOwner?.focus()
  }

  document.addEventListener('click', (event) => {
    if (!menu || menu.hidden) return
    if (menu.contains(event.target) && !event.target.closest('[data-action="sign-out"]')) {
      closeMenu()
      return
    }
    if (!menu.contains(event.target) && !menuOwner?.contains(event.target)) closeMenu()
  })
  let placing = 0
  const placeSoon = () => {
    if (placing) return
    placing = window.requestAnimationFrame(() => {
      placing = 0
      placeMenu()
    })
  }
  window.addEventListener('resize', placeSoon)
  window.addEventListener('scroll', placeSoon, { passive: true })

  // ── Sign-out ─────────────────────────────────────────────────────────

  /** The web version's account code (window.TradeReplayAccount), loaded once,
   *  when the menu opens, so 退出登录 waits only for the sign-out request.
   *  Loading it only installs the account object (no request). The referral
   *  page has it already. A load that failed is tried again on the next call. */
  function loadAccount() {
    if (window.TradeReplayAccount) return Promise.resolve(window.TradeReplayAccount)
    accountLoading ??= new Promise((resolve) => {
      const script = document.createElement('script')
      script.src = ACCOUNT_SCRIPT
      script.async = true
      script.onload = () => resolve(window.TradeReplayAccount || null)
      script.onerror = () => {
        script.remove()
        resolve(null)
      }
      document.head.append(script)
    }).then((account) => {
      if (!account) accountLoading = null
      return account
    })
    return accountLoading
  }

  /** Signs out here and in the web version (the same session). */
  async function signOut() {
    if (signingOut) return
    signingOut = true
    const item = menu?.querySelector('[data-action="sign-out"]')
    if (item) item.disabled = true
    try {
      try {
        window.localStorage.removeItem(LEGACY_SESSION_KEY)
      } catch {
        // Nothing stored.
      }
      const account = await loadAccount()
      if (account) {
        await account.signOut()
      } else {
        // The account code could not load: signed out on this browser
        // anyway; the server session ends when it expires.
        try {
          window.localStorage.removeItem(WEB_SESSION_KEY)
        } catch {
          // Nothing stored.
        }
      }
    } finally {
      signingOut = false
      if (item) item.disabled = false
      closeMenu()
      window.dispatchEvent(new Event('tradereplay-account-change'))
    }
  }

  // ── The control ──────────────────────────────────────────────────────

  function onClick(event) {
    const link = event.currentTarget
    if (link.classList.contains('is-signed-in')) {
      event.preventDefault()
      if (menu && !menu.hidden && menuOwner === link) closeMenu()
      else openMenu(link)
      return
    }
    // The page's address may have changed since the last render (language).
    link.href = signInUrl()
  }

  function onKeyDown(event) {
    const link = event.currentTarget
    if (!link.classList.contains('is-signed-in')) return
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault()
      openMenu(link, { focusFirst: true })
    }
  }

  function render() {
    const session = readSession()
    document.querySelectorAll('.account-login-link').forEach((link) => {
      if (!originals.has(link)) {
        originals.set(link, {
          html: link.innerHTML,
          zh: link.getAttribute('data-zh'),
          en: link.getAttribute('data-en')
        })
        link.addEventListener('click', onClick)
        link.addEventListener('keydown', onKeyDown)
      }
      const original = originals.get(link)
      if (session) {
        // Language switchers rewrite [data-zh][data-en] text; an email stays.
        link.removeAttribute('data-zh')
        link.removeAttribute('data-en')
        const email = document.createElement('span')
        email.className = 'account-login-email'
        email.textContent = session.email
        // Phones show only the first character; the menu shows the email.
        const initial = document.createElement('span')
        initial.className = 'account-login-initial'
        initial.textContent = session.email.charAt(0).toUpperCase()
        link.replaceChildren(email, initial)
        link.classList.add('is-signed-in')
        link.removeAttribute('href')
        link.setAttribute('role', 'button')
        link.setAttribute('tabindex', '0')
        link.setAttribute('aria-haspopup', 'menu')
        link.setAttribute('aria-controls', 'account-menu')
        link.setAttribute('aria-expanded', String(Boolean(menu && !menu.hidden && menuOwner === link)))
        link.title = session.email
        link.setAttribute('aria-label', L('账号 ', 'Account ') + session.email)
      } else {
        if (link.classList.contains('is-signed-in')) {
          link.classList.remove('is-signed-in')
          for (const name of ['title', 'aria-label', 'role', 'tabindex', 'aria-haspopup', 'aria-controls', 'aria-expanded']) {
            link.removeAttribute(name)
          }
          if (original.zh != null && original.en != null) {
            link.setAttribute('data-zh', original.zh)
            link.setAttribute('data-en', original.en)
            link.textContent = english() ? original.en : original.zh
          } else {
            link.innerHTML = original.html
          }
        }
        link.href = signInUrl()
      }
    })
    if (!session) closeMenu()
    else if (menu && !menu.hidden) fillMenu(session)
  }

  render()
  updateAppLinks()
  // The language switch rewrites <html lang> (home-v9.js, legal-v10.js…).
  new MutationObserver(() => {
    render()
    updateAppLinks()
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  window.addEventListener('tradereplay-account-change', render)
  window.addEventListener('storage', (event) => {
    if (event.key === WEB_SESSION_KEY || event.key === LEGACY_SESSION_KEY || event.key === null) render()
  })
})()
