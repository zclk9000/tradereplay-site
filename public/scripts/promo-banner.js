// 双十二 promo bar (December 2026).
//
// Loaded synchronously in <head> on every public page (not defer): it decides
// before the first paint whether the bar shows, by setting
// <html data-promo="on">. styles/promo-banner.css keeps the bar hidden
// without that attribute, so it never flashes in and out and never pushes the
// page down after it has been drawn.
//
// The bar shows when all of these hold:
//   - it is before PROMO_END;
//   - the visitor has not closed it (DISMISS_KEY in localStorage);
//   - the page is in Chinese (the promo is for the Chinese storefront).
//
// Change the end time: edit PROMO_END below (an ISO time with Z, i.e. UTC;
// Beijing time is UTC+8, so 2026-12-12 24:00 Beijing is
// "2026-12-12T16:00:00Z"), then bump the ?v= on the script and stylesheet
// tags in the pages.
//
// Preview another moment: add ?promo-now=2026-12-12T04:00:00Z to a page URL.
//
// Remove after the promo: in each public/*.html delete the promo-banner.css
// <link>, the promo-banner.js <script> and the <div class="promo-bar"> block
// (grep "promo-"), then delete this file and styles/promo-banner.css.
(function () {
  'use strict'

  // 2026-12-12 12:00 Beijing time.
  var PROMO_END = Date.parse('2026-12-12T04:00:00Z')
  var DISMISS_KEY = 'tradereplay-promo-double12-closed'
  var LANGUAGE_KEY = 'tradereplay-language'

  var root = document.documentElement
  var params = new URLSearchParams(window.location.search)
  var closedThisPage = false

  function readNow() {
    var override = Date.parse(params.get('promo-now') || '')
    return isNaN(override) ? Date.now() : override
  }

  function readDismissed() {
    if (closedThisPage) return true
    try {
      return window.localStorage.getItem(DISMISS_KEY) === '1'
    } catch (error) {
      return false
    }
  }

  // The language the page scripts will pick (query, then saved choice, then
  // the browser), so the decision is right before they have run. Once they
  // set <html lang>, that attribute wins.
  var languageScriptsRan = false
  function pageIsChinese() {
    var edition = root.getAttribute('data-edition')
    if (edition === 'chooser' || edition === 'stocks') return true
    if (languageScriptsRan) return (root.getAttribute('lang') || '').toLowerCase().indexOf('zh') === 0
    var query = params.get('lang')
    if (query === 'zh' || query === 'en') return query === 'zh'
    try {
      var saved = window.localStorage.getItem(LANGUAGE_KEY)
      if (saved === 'zh' || saved === 'en') return saved === 'zh'
    } catch (error) {
      // Local storage is optional.
    }
    return (window.navigator.language || '').toLowerCase().indexOf('zh') === 0
  }

  function promoVisible(now, end, dismissed, chinese) {
    return now < end && !dismissed && chinese
  }

  var barHeight = 0
  var lastTop = -1

  // Fixed headers sit under the bar and follow it up as the page scrolls.
  function syncTop() {
    if (!barHeight) return
    var top = root.getAttribute('data-promo') === 'on'
      ? Math.max(0, barHeight - Math.max(0, window.scrollY || 0))
      : 0
    if (top === lastTop) return
    lastTop = top
    root.style.setProperty('--promo-top', top + 'px')
  }

  function measure() {
    var bar = document.querySelector('[data-promo-bar]')
    barHeight = bar ? bar.offsetHeight : 0
    lastTop = -1
    syncTop()
  }

  function update() {
    var on = promoVisible(readNow(), PROMO_END, readDismissed(), pageIsChinese())
    if (on) root.setAttribute('data-promo', 'on')
    else root.removeAttribute('data-promo')
    if (document.readyState !== 'loading') measure()
  }

  update()

  // Hide at the deadline on a page left open.
  if (!params.get('promo-now')) {
    var remaining = PROMO_END - Date.now()
    if (remaining > 0 && remaining < 2147483647) window.setTimeout(update, remaining + 1000)
  }

  // Page scripts set <html lang> when they pick a language or the visitor
  // switches it.
  if (window.MutationObserver) {
    new MutationObserver(function () {
      languageScriptsRan = true
      update()
    }).observe(root, { attributes: true, attributeFilter: ['lang'] })
  }

  document.addEventListener('DOMContentLoaded', function () {
    var close = document.querySelector('[data-promo-close]')
    if (close) {
      close.addEventListener('click', function () {
        closedThisPage = true
        try {
          window.localStorage.setItem(DISMISS_KEY, '1')
        } catch (error) {
          // Still closed on this page.
        }
        update()
      })
    }
    measure()
    window.addEventListener('scroll', syncTop, { passive: true })
    window.addEventListener('resize', measure)
  })
})()
