// Referral rewards: the lifetime member's referral code, tier, balances,
// payout QR codes and withdrawals, from the license Worker.
//
// One sign-in for this site and the web version: /app/account.js
// (window.TradeReplayAccount, built from the app repo's
// src/web/account/siteAccount.ts) shares the web version's session, renews it
// with the same code and lock, and sends requests through the same list of
// service addresses. The page has no sign-in of its own: signed out, it
// sends the visitor to /app/ to sign in, and /app/ comes back here. Signing
// out here (or in the header menu, account-link.js) leaves the page's public
// part. Until the last ones expire (30 days from 2026-12-04), a token from
// this page's own earlier sign-in still works.
(() => {
  const LEGACY_API = 'https://license.tradereplay.dev'
  const localPreview = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  // Only a local preview may point the page at another Worker.
  const PREVIEW_API = localPreview && new URLSearchParams(window.location.search).get('api')
  const LEGACY_SESSION_KEY = 'tradereplay-referral-session'
  // Set just before sending the visitor to /app/ to sign in: coming back
  // still signed out (Back from the sign-in, say) stays on the page instead
  // of going round again; the header's 登录 is there.
  const SIGN_IN_TRIP_KEY = 'tradereplay-referral-sign-in-trip'
  const SIGN_IN_TRIP_MS = 60_000
  const MAX_QR_SIDE = 1000
  const MAX_UPLOAD_BYTES = 1_400_000

  const $ = (id) => document.getElementById(id)
  const isChinese = () => document.documentElement.lang !== 'en'
  const L = (zh, en) => (isChinese() ? zh : en)

  const account = window.TradeReplayAccount || null
  let legacy = readLegacySession()
  let summary = null
  let cloudProgress = null
  let dashboardVersion = 0
  let dashboardOwner = null
  const qrUrls = {}

  /** The earlier sign-in of this page (a 30-day website token), while valid. */
  function readLegacySession() {
    try {
      const raw = window.localStorage.getItem(LEGACY_SESSION_KEY) || window.sessionStorage.getItem(LEGACY_SESSION_KEY)
      const stored = JSON.parse(raw || 'null')
      window.sessionStorage.removeItem(LEGACY_SESSION_KEY)
      if (stored && typeof stored.token === 'string' && stored.expiresAt > Date.now()) return stored
      window.localStorage.removeItem(LEGACY_SESSION_KEY)
    } catch {
      // Storage is optional.
    }
    return null
  }

  function clearLegacySession() {
    legacy = null
    try {
      window.localStorage.removeItem(LEGACY_SESSION_KEY)
      window.sessionStorage.removeItem(LEGACY_SESSION_KEY)
    } catch {
      // Nothing stored.
    }
  }

  function signedInEmail() {
    return account?.user()?.email || legacy?.email || ''
  }

  function signedIn() {
    return Boolean(account?.user() || legacy)
  }

  /** The web version opens in this page's language (see account-link.js). */
  function signInHref() {
    const back = `${window.location.pathname}${window.location.search}`
    const url = new URL(
      account ? account.signInUrl(back) : `/app/?return=${encodeURIComponent(back)}`,
      window.location.origin
    )
    url.searchParams.set('lang', document.documentElement.lang === 'en' ? 'en' : 'zh')
    return `${url.pathname}${url.search}${url.hash}`
  }

  /** The earlier sign-in was signed out elsewhere (the header menu). */
  function forgetSignedOutLegacy() {
    if (!legacy) return
    try {
      if (window.localStorage.getItem(LEGACY_SESSION_KEY)) return
    } catch {
      return
    }
    legacy = null
  }

  /** The header link (account-link.js) shows the email while signed in. */
  function announce() {
    window.dispatchEvent(new Event('tradereplay-account-change'))
  }

  const ERRORS = {
    rate_limited: ['操作太频繁，请稍后再试。', 'Too many attempts. Wait a moment and try again.'],
    network: ['连不上服务器，请检查网络后重试。', 'Could not reach the server. Check your network and try again.'],
    unauthorized: ['登录已过期，请重新登录。', 'Your sign-in expired. Sign in again.'],
    invalid_image: ['请上传 PNG、JPG 或 WebP 格式的收款码图片。', 'Upload the QR code as a PNG, JPG or WebP image.'],
    request_too_large: ['图片太大，请截取只包含收款码的区域。', 'The image is too large. Crop it to the QR code.'],
    payout_qr_missing: ['请先上传这个方式的收款码。', 'Upload a QR code for this method first.'],
    below_minimum: ['可提现金额还没有达到提现门槛。', 'The withdrawable amount is below the minimum.'],
    not_found: ['推荐返利服务暂未开放，请稍后再试。', 'Referral rewards are not available yet. Try again later.'],
    service_unavailable: ['服务暂时不可用，请稍后再试。', 'The service is temporarily unavailable. Try again later.']
  }

  function errorText(code) {
    const pair = ERRORS[code]
    return pair ? L(pair[0], pair[1]) : L('出错了，请稍后再试。', 'Something went wrong. Try again later.') + (code ? ` (${code})` : '')
  }

  class ApiError extends Error {
    constructor(code, status) {
      super(code)
      this.code = code
      this.status = status
    }
  }

  /** A request to the license Worker: through the shared address list when
   *  the web version's code is here, else straight to the first name. */
  function send(path, init) {
    if (account && !PREVIEW_API) return account.fetch(path, init)
    return fetch((PREVIEW_API || LEGACY_API) + path, init)
  }

  async function call(path, body, { raw, contentType, query = '', binary = false } = {}) {
    const web = account && account.user() ? account : null
    let response
    try {
      const token = web ? await web.accessToken() : legacy?.token
      if (!token) throw new ApiError('unauthorized', 401)
      const request = (bearer) =>
        send(path + query, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${bearer}`,
            'content-type': raw ? contentType : 'application/json'
          },
          body: raw ?? JSON.stringify(body ?? {})
        })
      response = await request(token)
      if (response.status === 401 && web) {
        const renewed = await web.renewRejected(token)
        if (!renewed) throw new ApiError('unauthorized', 401)
        response = await request(renewed)
      }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) signedOut()
        throw error
      }
      // No answer, or the session could not be renewed for now.
      throw new ApiError(error?.code === 'invalid_session' ? 'unauthorized' : 'network', 0)
    }
    if (binary && response.ok) return response.blob()
    const data = await response.json().catch(() => ({}))
    if (!response.ok || data.ok === false) {
      const code = data.error || `http_${response.status}`
      if (response.status === 401) signedOut()
      throw new ApiError(code, response.status)
    }
    return data
  }

  function setMessage(id, text, tone) {
    const node = $(id)
    node.textContent = text || ''
    if (tone) node.dataset.tone = tone
    else delete node.dataset.tone
  }

  function yuan(cents) {
    const value = Number(cents || 0) / 100
    return `¥${value % 1 === 0 ? value.toFixed(0) : value.toFixed(2)}`
  }

  function date(ms) {
    if (!ms) return '—'
    const d = new Date(ms)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  // ── Sign-in ──────────────────────────────────────────────────────────

  /** Signed out: the page's public part (introduction and rules) only. */
  function showSignedOut(message) {
    dashboardVersion++
    dashboardOwner = null
    summary = null
    resetCloudProgress()
    for (const method of Object.keys(qrUrls)) {
      URL.revokeObjectURL(qrUrls[method])
      delete qrUrls[method]
    }
    $('dashboard').hidden = true
    $('signin-message').hidden = !message
    setMessage('signin-message', message || '', message ? 'error' : undefined)
  }

  /** The server no longer accepts the sign-in this page used: sign in again. */
  function signedOut() {
    if (!account?.user()) clearLegacySession()
    announce()
    if (!account || !goSignIn()) showSignedOut(errorText('unauthorized'))
  }

  /** Off to /app/ to sign in, once; false when the page should stay. */
  function goSignIn() {
    try {
      const last = Number(window.sessionStorage.getItem(SIGN_IN_TRIP_KEY) || 0)
      if (Date.now() - last < SIGN_IN_TRIP_MS) return false
      window.sessionStorage.setItem(SIGN_IN_TRIP_KEY, String(Date.now()))
    } catch {
      return false
    }
    window.location.replace(signInHref())
    return true
  }

  async function signOut() {
    $('sign-out').disabled = true
    try {
      clearLegacySession()
      await account?.signOut()
    } finally {
      $('sign-out').disabled = false
    }
    announce()
    showSignedOut()
  }

  $('sign-out').addEventListener('click', () => {
    void signOut()
  })

  // Signed in or out in another tab, or in /app/.
  account?.subscribe(() => {
    announce()
    if (account.user()) {
      if ($('dashboard').hidden || dashboardOwner !== account.user().accountId) void loadDashboard()
    } else if (!legacy && !$('dashboard').hidden) {
      showSignedOut()
    }
  })

  // Signed out in the header menu while only the earlier sign-in was here.
  window.addEventListener('tradereplay-account-change', () => {
    forgetSignedOutLegacy()
    if (!signedIn() && !$('dashboard').hidden) showSignedOut()
  })

  // ── Dashboard ────────────────────────────────────────────────────────

  async function loadDashboard() {
    const version = ++dashboardVersion
    const owner = account?.user()?.accountId ?? legacy?.email
    if (dashboardOwner !== owner) {
      summary = null
      $('referral-content').hidden = true
    }
    dashboardOwner = owner
    resetCloudProgress()
    $('signin-message').hidden = true
    $('dashboard').hidden = false
    $('account-email').textContent = signedInEmail()
    setMessage('dashboard-message', L('正在加载…', 'Loading…'))
    try {
      const data = await call('/v2/referral/summary', {})
      if (version !== dashboardVersion) return
      summary = data.referral
      setMessage('dashboard-message', '')
      render()
      if (summary?.code) void loadCloudProgress(version)
      await Promise.all(['alipay', 'wechat'].map(loadQr))
    } catch (error) {
      if (error.status === 401) return
      setMessage('dashboard-message', errorText(error.code), 'error')
    }
  }

  // Progress is optional. A missing route, stale response or failed request
  // must never sign the user out, block a withdrawal or imply zero progress.
  function resetCloudProgress() {
    cloudProgress = null
    $('cloud-progress').hidden = true
    for (const id of ['cloud-label', 'cloud-score', 'cloud-status', 'cloud-note']) $(id).textContent = ''
    $('cloud-track').removeAttribute('aria-valuenow')
    for (const step of $('cloud-track').children) step.removeAttribute('data-filled')
  }

  async function loadCloudProgress(version) {
    try {
      const token = account?.user() ? await account.accessToken() : legacy?.token
      if (!token || version !== dashboardVersion) return
      const response = await send('/v2/referral/cloud-progress', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: '{}'
      })
      if (!response.ok) return
      const { ok, progress } = await response.json()
      if (version !== dashboardVersion || !signedIn() || ok !== true || !progress) return
      if (progress.target !== $('cloud-track').children.length ||
          !Number.isSafeInteger(progress.matured) || progress.matured < 0 ||
          !Number.isSafeInteger(progress.holding) || progress.holding < 0 ||
          typeof progress.granted !== 'boolean') return
      cloudProgress = progress
      renderCloudProgress()
    } catch {
      if (version === dashboardVersion) resetCloudProgress()
    }
  }

  function renderCloudProgress() {
    if (!cloudProgress) return
    const { matured, holding, target, granted } = cloudProgress
    const card = $('cloud-progress')
    const track = $('cloud-track')
    const remaining = Math.max(0, target - matured)
    card.toggleAttribute('data-granted', granted)
    card.toggleAttribute('data-pending', !granted && !remaining)
    $('cloud-label').textContent = granted
      ? L('已获得终身云服务', 'Lifetime cloud service active')
      : L('终身云服务', 'Lifetime cloud service')
    if (!granted) {
      const completed = Math.min(matured, target)
      $('cloud-score').textContent = `${completed}/${target}`
      $('cloud-status').textContent = remaining
        ? L(`退款期内 ${holding} 人 · 还差 ${remaining} 人`, `${holding} in refund window · ${remaining} more needed`)
        : L('已达标，待发放', 'Qualified · Grant pending')
      track.setAttribute('aria-valuenow', completed)
      Array.from(track.children).forEach((step, index) => step.toggleAttribute('data-filled', index < completed))
      $('cloud-note').textContent = remaining
        ? L('终身买家兑换满 15 天后计入，每个账号只算一次。', 'Each lifetime buyer counts once, 15 days after redemption.')
        : L('系统会自动发放，无需再推荐。', 'Your gift will be applied automatically. No more referrals are needed.')
    }
    card.hidden = false
  }

  function render() {
    if (!summary) return
    const hasCode = Boolean(summary.code)
    $('not-eligible').hidden = hasCode
    $('referral-content').hidden = !hasCode
    if (!hasCode) return

    renderCloudProgress()
    const disabled = summary.codeStatus === 'disabled'
    $('referral-code').textContent = summary.code
    if (disabled) $('referral-code').dataset.disabled = ''
    else delete $('referral-code').dataset.disabled
    $('code-status').textContent = disabled
      ? L('推荐码已停用，新的朋友无法再使用。已获得的返利不受影响，请联系客服。', 'This code is disabled for new buyers. Rewards already earned stay; contact support.')
      : L(`已成功推荐 ${summary.referralCount} 人`, `${summary.referralCount} referred so far`)
    $('copy-code').disabled = disabled
    $('copy-pitch').disabled = disabled

    $('tiers').replaceChildren(...summary.tiers.map((tier, index) => {
      const next = summary.tiers[index + 1]
      const li = document.createElement('li')
      if (tier.level === summary.tier.level) li.dataset.current = ''
      const reward = document.createElement('strong')
      reward.textContent = yuan(tier.rewardCents)
      const range = document.createElement('span')
      range.textContent = next
        ? L(`第 ${tier.fromCount + 1}–${next.fromCount} 位`, `Referrals ${tier.fromCount + 1}–${next.fromCount}`)
        : L(`第 ${tier.fromCount + 1} 位起`, `From referral ${tier.fromCount + 1}`)
      const label = document.createElement('span')
      label.textContent = L(`等级 ${tier.level} · 每人`, `Level ${tier.level} · each`)
      li.append(label, reward, range)
      return li
    }))
    $('tier-progress').textContent = summary.nextTier
      ? L(`再推荐 ${summary.nextTier.remaining} 人，每人返利升到 ${yuan(summary.nextTier.rewardCents)}`, `${summary.nextTier.remaining} more to earn ${yuan(summary.nextTier.rewardCents)} each`)
      : L('已达到最高等级', 'Top level reached')

    $('amount-holding').textContent = yuan(summary.amounts.holdingCents)
    $('amount-available').textContent = yuan(summary.amounts.availableCents)
    $('amount-requested').textContent = yuan(summary.amounts.requestedCents)
    $('amount-paid').textContent = yuan(summary.amounts.paidCents)
    $('hold-note').textContent = L(`朋友兑换满 ${summary.holdDays} 天后转为可提现`, `Withdrawable ${summary.holdDays} days after redemption`)
    $('payee-name').value = summary.payout.payeeName || ''

    renderWithdraw()
    renderReferrals()
    renderWithdrawals()
  }

  function renderWithdraw() {
    const available = summary.amounts.availableCents
    const methods = { alipay: summary.payout.hasAlipayQr, wechat: summary.payout.hasWechatQr }
    let checked = document.querySelector('input[name="method"]:checked')
    document.querySelectorAll('input[name="method"]').forEach((input) => {
      input.disabled = !methods[input.value]
      input.closest('label').setAttribute('aria-disabled', String(input.disabled))
      if (input.disabled && input.checked) input.checked = false
    })
    checked = document.querySelector('input[name="method"]:checked')
    if (!checked) {
      const first = document.querySelector('input[name="method"]:not(:disabled)')
      if (first) first.checked = true
    }
    const enough = available >= summary.minWithdrawalCents
    const anyQr = methods.alipay || methods.wechat
    $('withdraw-button').textContent = L(`申请提现 ${yuan(available)}`, `Withdraw ${yuan(available)}`)
    $('withdraw-button').disabled = !enough || !anyQr
    const clawback = summary.amounts.clawbackCents || 0
    $('withdraw-note').textContent = (!anyQr
      ? L('先在上方上传收款码', 'Upload a QR code above first')
      : enough
        ? L('提交后人工核对并转账', 'We check and pay by hand')
        : L(`满 ${yuan(summary.minWithdrawalCents)} 可提现`, `Available from ${yuan(summary.minWithdrawalCents)}`)) +
      (clawback ? L(`（已扣除退款订单的返利 ${yuan(clawback)}）`, ` (${yuan(clawback)} of refunded rewards deducted)`) : '')
  }

  function statusBadge(text, tone) {
    const span = document.createElement('span')
    span.className = 'referral-status'
    if (tone) span.dataset.tone = tone
    span.textContent = text
    return span
  }

  function row(cells) {
    const tr = document.createElement('tr')
    for (const cell of cells) {
      const td = document.createElement('td')
      if (cell instanceof Node) td.append(cell)
      else td.textContent = cell
      tr.append(td)
    }
    return tr
  }

  function emptyRow(text, columns) {
    const tr = document.createElement('tr')
    const td = document.createElement('td')
    td.colSpan = columns
    td.className = 'referral-empty'
    td.textContent = text
    tr.append(td)
    return tr
  }

  function renderReferrals() {
    const rows = summary.referrals.map((item) => {
      const status = {
        holding: [L(`冻结中 · ${date(item.availableAt)} 可提现`, `Held until ${date(item.availableAt)}`), 'wait'],
        clawedBack: [L('提现后退款，已从后续返利扣回', 'Refunded after withdrawal; taken off later rewards'), 'off'],
        available: [L('可提现', 'Withdrawable'), 'ok'],
        withdrawn: [L('已提现', 'Withdrawn'), null],
        cancelled: [L('已退款取消', 'Cancelled (refund)'), 'off']
      }[item.status] || [item.status, null]
      const reward = document.createElement('span')
      reward.className = 'referral-amount'
      reward.textContent = yuan(item.rewardCents)
      return row([date(item.createdAt), item.buyer, reward, statusBadge(status[0], status[1])])
    })
    $('referral-rows').replaceChildren(...(rows.length ? rows : [emptyRow(L('还没有推荐记录', 'No referrals yet'), 4)]))
  }

  function renderWithdrawals() {
    const rows = summary.withdrawals.map((item) => {
      const status = {
        requested: [L('处理中', 'Being paid'), 'wait'],
        paid: [L('已到账', 'Paid'), 'ok'],
        rejected: [L('未通过，已退回余额', 'Declined, returned to balance'), 'off']
      }[item.status] || [item.status, null]
      const amount = document.createElement('span')
      amount.className = 'referral-amount'
      amount.textContent = yuan(item.amountCents)
      const badge = statusBadge(status[0], status[1])
      const statusCell = document.createElement('span')
      statusCell.append(badge)
      if (item.note) statusCell.append(` ${item.note}`)
      return row([date(item.requestedAt), amount, item.method === 'wechat' ? L('微信', 'WeChat') : L('支付宝', 'Alipay'), statusCell])
    })
    $('withdrawal-rows').replaceChildren(...(rows.length ? rows : [emptyRow(L('还没有提现记录', 'No withdrawals yet'), 4)]))
  }

  // ── Copy ─────────────────────────────────────────────────────────────

  async function copyText(text, button, doneLabel) {
    const original = button.textContent
    try {
      await navigator.clipboard.writeText(text)
      button.textContent = doneLabel
    } catch {
      window.prompt(L('请手动复制：', 'Copy manually:'), text)
    }
    window.setTimeout(() => { button.textContent = original }, 1600)
  }

  $('copy-code').addEventListener('click', () => {
    if (summary?.code) copyText(summary.code, $('copy-code'), L('已复制', 'Copied'))
  })

  $('copy-pitch').addEventListener('click', () => {
    if (!summary?.code) return
    const pitch = L(
      `我在用 TradeReplay 做行情复盘训练。淘宝搜「TradeReplay」，拍「终身版推荐价」，打开领取链接时填我的推荐码 ${summary.code}，就能用推荐价买终身版。`,
      `I use TradeReplay for market replay training. Buy the lifetime referral-price voucher of TradeReplay on Taobao and enter my referral code ${summary.code} on its delivery page.`
    )
    copyText(pitch, $('copy-pitch'), L('已复制', 'Copied'))
  })

  // ── Payout details ───────────────────────────────────────────────────

  async function loadQr(method) {
    const has = method === 'alipay' ? summary?.payout.hasAlipayQr : summary?.payout.hasWechatQr
    const frame = document.querySelector(`.referral-qr[data-method="${method}"] img`)
    if (!has) {
      frame.hidden = true
      return
    }
    try {
      const blob = await call('/v2/referral/payout-qr-image', {}, { query: `?method=${method}`, binary: true })
      if (qrUrls[method]) URL.revokeObjectURL(qrUrls[method])
      qrUrls[method] = URL.createObjectURL(blob)
      frame.src = qrUrls[method]
      frame.hidden = false
    } catch {
      frame.hidden = true
    }
  }

  /** Shrink a phone screenshot so the upload stays small; QR codes survive it. */
  async function prepareImage(file) {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_QR_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close?.()
    const asBlob = (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality))
    const png = await asBlob('image/png')
    if (png && png.size <= MAX_UPLOAD_BYTES) return png
    return asBlob('image/jpeg', 0.9)
  }

  document.querySelectorAll('.referral-qr').forEach((tile) => {
    const method = tile.dataset.method
    const input = tile.querySelector('input[type="file"]')
    input.addEventListener('change', async () => {
      const file = input.files?.[0]
      input.value = ''
      if (!file) return
      setMessage('dashboard-message', L('正在上传收款码…', 'Uploading the QR code…'))
      try {
        const image = await prepareImage(file)
        if (!image) throw new ApiError('invalid_image', 400)
        await call('/v2/referral/payout-qr', null, { raw: image, contentType: image.type, query: `?method=${method}` })
        summary.payout[method === 'alipay' ? 'hasAlipayQr' : 'hasWechatQr'] = true
        await loadQr(method)
        renderWithdraw()
        setMessage('dashboard-message', L('收款码已保存。', 'QR code saved.'), 'ok')
      } catch (error) {
        setMessage('dashboard-message', errorText(error.code || 'invalid_image'), 'error')
      }
    })
  })

  $('payee-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    try {
      await call('/v2/referral/payout', { payeeName: $('payee-name').value })
      setMessage('dashboard-message', L('收款人姓名已保存。', 'Payee name saved.'), 'ok')
    } catch (error) {
      setMessage('dashboard-message', errorText(error.code), 'error')
    }
  })

  // ── Withdraw ─────────────────────────────────────────────────────────

  $('withdraw-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    const method = document.querySelector('input[name="method"]:checked')?.value
    if (!method || !summary) return
    const label = method === 'wechat' ? L('微信', 'WeChat') : L('支付宝', 'Alipay')
    if (!window.confirm(L(`确认把 ${yuan(summary.amounts.availableCents)} 提现到${label}收款码？`, `Withdraw ${yuan(summary.amounts.availableCents)} to your ${label} QR code?`))) return
    $('withdraw-button').disabled = true
    try {
      const result = await call('/v2/referral/withdraw', { method })
      await loadDashboard()
      setMessage('dashboard-message', L(`已提交提现 ${yuan(result.amountCents)}，到账后这里会显示“已到账”。`, `Withdrawal of ${yuan(result.amountCents)} submitted.`), 'ok')
    } catch (error) {
      setMessage('dashboard-message', errorText(error.code), 'error')
      renderWithdraw()
    }
  })

  // Re-render dynamic text when the visitor switches language.
  document.querySelector('[data-language-switch]')?.addEventListener('click', () => {
    window.setTimeout(render, 0)
  })

  if (signedIn()) {
    void loadDashboard()
  } else if (!account || !goSignIn()) {
    showSignedOut(account ? '' : errorText('service_unavailable'))
  }
})()
