# TradeReplay website development

Last updated: 2026-07-29

## Source of truth

The production website lives in the independent repository:

`/Users/charlie/ClaudeCode/tradereplay-site`

Do not place website source in the TradeReplay application repository. Prototype
folders, audit output, raw recordings and temporary screenshots are not
production assets.

Every AI or development task must read the repository-root `AGENTS.md` before
changing files. New tasks use isolated Git worktrees below
`/Users/charlie/ClaudeCode/TradeReplay/.worktrees/`; do not create peer copies
of this repository beside the canonical checkout.

## Two editions

Since 2026-10-19 the site root is a chooser between the two desktop products:

- `public/index.html` (`/`): pick 外汇期货版 or 股票版 on a split screen. The
  two halves meet on a diagonal that leans towards the half under the mouse;
  each half shows a slowly scrolling candle tape drawn by
  `public/scripts/chooser.js` (blue/teal for futures, A-share red/green with
  涨停 tops for stocks). Phones stack the halves. It never redirects on the
  visitor's last choice; it only marks that half 上次浏览. Old links into the former
  homepage are forwarded to `futures.html` by `public/scripts/editions.js`: any
  link with a section anchor (`/#pricing`, `/#whop`, …). The chooser is Chinese
  only, so the same script also sends English visitors to `futures.html`: the
  page language is `?lang=`, then the saved choice, then the browser language,
  as on every page. A Chinese browser, or anyone who picked 中文, stays on the
  chooser.
- `public/futures.html` (`/futures`): the former homepage, unchanged apart from
  the edition switcher in its header. Download, changelog, guide, support and
  legal pages link home to it.
- `public/stocks.html` (`/stocks`): the stocks edition, Chinese only, dark only,
  styled after the app (`public/styles/stocks.css`). Its hero links directly
  to the Windows and Apple silicon Mac installers, plus the Taobao listing
  that sells the 月卡 (its note says what the free version covers). The
  footer links to the
  shared guides and support page.
- `public/styles/editions.css` holds the chooser and the header switcher;
  `public/scripts/chooser.js` draws the chooser's candle tapes and stops them
  off screen and with reduced motion.

## Futures homepage architecture

The futures homepage is deliberately dependency-free:

- semantic HTML in `public/futures.html`;
- CSS tokens, responsive layout and motion in `public/styles/home-v10.css`;
- progressive enhancement in `public/scripts/home-v9.js`;
- static screenshots and compressed MP4 demonstrations in `public/assets/`.

The page remains readable if JavaScript is unavailable. JavaScript adds
language selection, tab behaviour, reveal transitions and time-synchronised
video annotations.

## Page structure

1. Hero — positioning, download CTA and a real TradeReplay desktop screenshot.
2. Trading-system workflow — define rules, run them in the chart, validate and refine.
3. Three run modes — checklist, signal navigation and automatic backtest.
4. Six capabilities — systems, backtests, evidence, diagnosis, journal and Mentor AI.
5. Purchase, download, guides and support.

The homepage should keep one idea per section and use real product evidence
instead of decorative trading graphics.

## Three-mode demonstrations

Each mode uses a native `<video>` element with the browser play, timeline and
volume controls. Fullscreen, remote playback, picture-in-picture and downloads
are disabled because the annotations are HTML overlays and would not appear in
the browser's fullscreen video surface.

| Mode | Video | Annotation starts | Behaviour |
|---|---|---:|---|
| Checklist | `public/assets/modes/mode-checklist.mp4` | 5.76 s | A tracked signal point follows the chart; the strategy panel and explanatory label are connected with a dashed leader. |
| Signal navigation | `public/assets/modes/mode-signal.mp4` | 5.78 s | The matched signal and strategy panel are highlighted when navigation finds the rule. |
| Automatic backtest | `public/assets/modes/mode-backtest.mp4` | 6.00 s | The automatic-execution strategy panel is highlighted and connected to the lower-right explanation; no extra signal point is drawn. |

Timing is configured with `data-trigger-time` on each
`[data-mode-video-demo]` element. Checklist signal tracking coordinates are in
`setupModeVideo()` in `public/scripts/home-v9.js`. Overlay geometry is defined
by the corresponding `.mode-video-*` selectors in
`public/styles/home-v10.css`.

When replacing a recording:

1. Keep its content aspect ratio unchanged.
2. Compress it for the web while preserving its audio track.
3. Export a poster from the same recording.
4. Recheck the trigger time and all overlay coordinates at desktop and mobile widths.
5. Confirm that switching tabs pauses the previous video.

## Language and regional entry

Chinese is the default for `tradereplay.dev`. A page picks its language from
`?lang=`, then the visitor's saved choice, then the browser language (never the
IP). Every header carries a language switch that names the language it switches
to (EN / 中文). On the futures and download pages it sits beside the theme
button. At 680px and below it becomes the last row of the menu, because the
phone header row is full. English labels are longer, so English headers use
the menu from 1240px down (Chinese from 900px). Below 1000px they also drop the
edition menu, which only leads to Chinese-only pages. The Chinese-only chooser's EN opens
`futures.html?lang=en`. The purchase button follows the page language: Chinese
goes to Taobao, English to Whop.

The intended public English entry is `/en` for Whop traffic. IP-based routing
may later select a default, but `/en` must remain a deterministic override.
Chinese copy may mention mainland-China sales and support channels. English copy
must be written for overseas Whop customers and must not advertise unavailable
channels. Support follows the page language: Chinese pages show the QQ group,
WeChat, the Bilibili video tutorials and `support.email`; English pages show an
email card with `support.overseasEmail` (also the English privacy contact) and
the guide, and hide QQ, WeChat and the Bilibili videos. English pages also get
a Chatwoot live-chat bubble (`public/scripts/support-chat.js`) once
`support.overseasChatToken` holds the Chatwoot website token; empty means no
chat. The SDK loads only when a page shows English, and switching to Chinese
closes and hides it. Chatwoot's address is allowed in `public/_headers`.

## Product and sales constraints

- Desktop platforms: Windows and direct-sale Mac DMG.
- Mac App Store is retired and must not be shown as an active channel.
- Chinese purchase CTA points to Taobao.
- Whop is planned for the English version; do not publish a placeholder checkout.
- Avoid profit promises, investment advice, artificial urgency and unsupported
  market coverage claims.

## Accessibility and motion

- Tabs use `role="tablist"`, `role="tab"` and `role="tabpanel"`.
- All meaningful images have bilingual alternative text.
- Keyboard focus remains visible.
- `prefers-reduced-motion` disables nonessential animation.
- Body copy and controls must maintain readable contrast on the blue-black surface.

## Website analytics

The public website uses the donation-supported GoatCounter service at
`tradereplay.goatcounter.com`. `public/scripts/site-analytics.js` loads its
cookie-free tracking script only on the production hostname. The homepage footer
reads `/api/site-visits`, a same-origin, read-only proxy implemented by
`worker/index.mjs`, and falls back to an em dash when the analytics service is
unavailable. Privacy extensions can still block the third-party tracking script
without breaking the public aggregate count.

The GoatCounter setting “Allow adding visitor counts on your website” must
remain enabled for the public footer count. Localhost previews are never sent to
GoatCounter.

## English link previews

Link previews (Quora, Reddit, chat apps) read a page's `<title>` and meta tags
without running its scripts, and every bilingual page ships with Chinese ones.
So pages also go through `worker/index.mjs` (`run_worker_first` in
`wrangler.toml`; the asset folders skip it). For a `?lang=en` link it swaps in
the English title and description the page keeps on
`<body data-title-en data-description-en>`, sets `<html lang="en">`, and adds
`og:title` / `og:description` where the page has none. Links without
`?lang=en` are served unchanged. A new bilingual page needs those two body
attributes; share English links with `?lang=en`.

The Cloudflare route `tradereplay.dev/*` is managed in Cloudflare rather than by
the GitHub Actions token. Keep route entries out of `wrangler.toml` and leave
`workers_dev = false`; this lets routine content deployments update the existing
Worker without requiring zone-route permissions.

Two other Workers, deployed from the TradeReplay app repository
(`tradereplay/backend/web-host/`), own neighbouring routes since 2026-12-04:

- `tradereplay.dev/app` and `tradereplay.dev/app/*` → `tradereplay-web`, the web
  version. The longer route wins over `tradereplay.dev/*`, so `public/` must not
  contain an `app/` folder, and `_headers` here never reaches `/app/`.
- `www.tradereplay.dev/*` → `tradereplay-www`, a 301 to `https://tradereplay.dev`
  with the path and query kept. To undo it, point that route back at
  `tradereplay-site` in the Cloudflare dashboard (Workers Routes).

## Validation checklist

Before committing:

1. Run `node scripts/check-repo-hygiene.mjs`.
2. Serve `public/` over HTTP; do not validate with `file://`.
3. Check Chinese and English content, including `guide.html?lang=zh` and
   `guide.html?lang=en`; guide language switches must preserve the current
   category or article.
4. Check widths near 1440, 1024, 768 and 390 px.
5. Play all three videos with audio and seek across each annotation trigger.
6. Verify Windows and Mac download URLs.
7. Verify guide, screenshots, changelog, privacy, terms and support links.
8. Confirm there are no missing local assets or console errors.
9. Run the complete build and validation sequence from `README.md`.
10. Confirm CI reports no generated-file drift; it rebuilds content and runs
    `git diff --exit-code` against the committed output.
11. Stage only production files—never `_local/`, raw recordings, temporary
   screenshots, audit folders or prototype directories.

## Deployment boundary

Git commit and push do not deploy the website. Production deployment uses the
Cloudflare configuration in `wrangler.toml` and requires separate explicit
authorization. Its asset directory is `public/`; repository source, docs and
local material are outside the publication boundary.
