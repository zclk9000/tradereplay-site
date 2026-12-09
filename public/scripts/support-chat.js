// Live chat for English pages (Chatwoot). Chinese pages keep QQ and WeChat, so
// the chat only exists while the page is in English: the SDK loads the first
// time the page shows English, and switching to Chinese closes the window and
// hides the bubble. The website token is support.overseasChatToken in the site
// content (Pages CMS); empty means no chat anywhere. The address below is also
// allowed in public/_headers; change both together.
(() => {
  const CHAT_ORIGIN = 'https://app.chatwoot.com'
  const token = window.TRADE_REPLAY_SITE_CONTENT?.support?.overseasChatToken
  if (!token) return

  let requested = false
  let ready = false
  const isEnglish = () => document.documentElement.lang === 'en'

  function load() {
    requested = true
    window.chatwootSettings = {
      locale: 'en',
      position: 'right',
      type: 'standard',
      darkMode: 'auto',
    }
    const script = document.createElement('script')
    script.src = `${CHAT_ORIGIN}/packs/js/sdk.js`
    script.async = true
    script.addEventListener('load', () => {
      window.chatwootSDK?.run({ websiteToken: token, baseUrl: CHAT_ORIGIN })
    })
    document.body.appendChild(script)
  }

  function apply() {
    if (isEnglish()) {
      if (!requested) {
        // Wait until the page itself has finished loading.
        if (document.readyState === 'complete') load()
        else window.addEventListener('load', () => { if (isEnglish() && !requested) load() }, { once: true })
        return
      }
      if (ready) window.$chatwoot.toggleBubbleVisibility('show')
    } else if (ready) {
      window.$chatwoot.toggle('close')
      window.$chatwoot.toggleBubbleVisibility('hide')
    }
  }

  window.addEventListener('chatwoot:ready', () => {
    ready = true
    apply()
  })
  new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  apply()
})()
