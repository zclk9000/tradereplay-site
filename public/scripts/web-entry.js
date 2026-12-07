// Web app entry (/app/). On phones and tablets the web app's computer
// layout does not fit, so the entry copies the address instead of opening it.
(() => {
  const productionHosts = new Set(["tradereplay.dev", "trovelib.com"]);
  const host = window.location.hostname.replace(/^www\./, "");
  const appUrl = productionHosts.has(host)
    ? `https://${host}/app/`
    : "https://tradereplay.dev/app/";
  const appLabel = appUrl.replace(/^https:\/\//, "").replace(/\/$/, "");

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(() => copyWithSelection(text));
    }
    return Promise.resolve(copyWithSelection(text));
  }

  function copyWithSelection(text) {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    field.setSelectionRange(0, text.length);
    try {
      document.execCommand("copy");
    } finally {
      field.remove();
    }
  }

  function setUpCopyButtons() {
    document.querySelectorAll("[data-web-entry-address]").forEach((node) => {
      node.textContent = appLabel;
    });

    let live = document.querySelector(".web-entry-live");
    if (!live) {
      live = document.createElement("span");
      live.className = "web-entry-live";
      live.setAttribute("aria-live", "polite");
      document.body.append(live);
    }

    document.querySelectorAll("[data-web-entry-copy]").forEach((button) => {
      let timer = 0;
      button.addEventListener("click", () => {
        copyText(appUrl).then(() => {
          button.setAttribute("data-copied", "");
          live.textContent = document.documentElement.lang === "en" ? "Copied" : "已复制";
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            button.removeAttribute("data-copied");
            live.textContent = "";
          }, 1600);
        });
      });
    });
  }

  // The header pill must not squeeze the nav into two-line links: drop the
  // 免费 tag first, then the pill itself (the hero still carries the entry).
  function setUpHeaderFit() {
    const pill = document.querySelector(".web-entry-nav");
    const row = pill?.closest(".header-inner");
    if (!pill || !row) return;

    const tall = (node) => node && node.offsetParent !== null && node.getBoundingClientRect().height > 44;
    function crowded() {
      if (row.scrollWidth > row.clientWidth + 1) return true;
      const nav = row.querySelector(".site-nav");
      const navInline = nav && getComputedStyle(nav).position !== "fixed";
      if (navInline && [...nav.querySelectorAll("a")].some(tall)) return true;
      return [".menu-toggle", ".account-login-link", ".header-link"].some((selector) =>
        tall(row.querySelector(selector))
      );
    }

    function fit() {
      pill.classList.remove("is-compact", "is-hidden");
      if (getComputedStyle(pill).display === "none") return;
      if (!crowded()) return;
      pill.classList.add("is-compact");
      if (!crowded()) return;
      pill.classList.add("is-hidden");
    }

    let frame = 0;
    window.addEventListener("resize", () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    // The theme button joins the header on DOMContentLoaded; fit again then.
    document.addEventListener("DOMContentLoaded", fit, { once: true });
    window.addEventListener("load", fit, { once: true });
    document.fonts?.ready.then(fit);
    fit();
  }

  function start() {
    setUpCopyButtons();
    setUpHeaderFit();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
