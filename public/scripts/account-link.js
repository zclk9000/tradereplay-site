// Every page header carries a 登录 link to the referral back office. While
// the visitor is signed in (on this computer, until the sign-in expires or
// they sign out), the link shows their email instead.
//
// The site shares the web version's sign-in (/app/, session in
// `tradereplay:web-account:v1`): signed in there is signed in here. The
// referral page's own earlier sign-in still counts until it expires.
(() => {
  const WEB_SESSION_KEY = 'tradereplay:web-account:v1'
  const LEGACY_SESSION_KEY = 'tradereplay-referral-session'
  const originals = new WeakMap()

  function readJson(key) {
    try {
      return JSON.parse(window.localStorage.getItem(key) || 'null')
    } catch {
      // Storage is optional; the link simply says 登录.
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

  function render() {
    const session = readSession()
    const english = document.documentElement.lang === 'en'
    document.querySelectorAll('.account-login-link').forEach((link) => {
      if (!originals.has(link)) {
        originals.set(link, {
          html: link.innerHTML,
          zh: link.getAttribute('data-zh'),
          en: link.getAttribute('data-en')
        })
      }
      const original = originals.get(link)
      if (session) {
        // Language switchers rewrite [data-zh][data-en] text; an email stays.
        link.removeAttribute('data-zh')
        link.removeAttribute('data-en')
        const email = document.createElement('span')
        email.className = 'account-login-email'
        email.textContent = session.email
        // Phones show only the first character; the full email is the title.
        const initial = document.createElement('span')
        initial.className = 'account-login-initial'
        initial.textContent = session.email.charAt(0).toUpperCase()
        link.replaceChildren(email, initial)
        link.classList.add('is-signed-in')
        link.title = session.email
        link.setAttribute('aria-label', (english ? 'Signed in as ' : '已登录 ') + session.email)
      } else if (link.classList.contains('is-signed-in')) {
        link.classList.remove('is-signed-in')
        link.removeAttribute('title')
        link.removeAttribute('aria-label')
        if (original.zh != null && original.en != null) {
          link.setAttribute('data-zh', original.zh)
          link.setAttribute('data-en', original.en)
          link.textContent = english ? original.en : original.zh
        } else {
          link.innerHTML = original.html
        }
      }
    })
  }

  render()
  window.addEventListener('tradereplay-account-change', render)
  window.addEventListener('storage', (event) => {
    if (event.key === WEB_SESSION_KEY || event.key === LEGACY_SESSION_KEY || event.key === null) render()
  })
})()
