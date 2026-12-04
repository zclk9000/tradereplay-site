// Changelog page: language switch and the reading-progress bar. A file of
// its own so the site's Content-Security-Policy needs no inline script.
function applyLang(lang) {
  document.documentElement.dataset.lang = lang;
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.getElementById("lang-toggle").textContent = lang === "zh" ? "EN" : "中文";
  document.title = lang === "zh"
    ? "更新日志 — TradeReplay"
    : "Changelog — TradeReplay";
  document.querySelectorAll(".localized-route").forEach((link) => {
    link.href = link.dataset[lang === "zh" ? "hrefZh" : "hrefEn"];
  });
  try { localStorage.setItem("tradereplay-language", lang); } catch (e) {}
}
(function init() {
  const queryLang = new URLSearchParams(window.location.search).get("lang");
  let savedLang = null;
  try { savedLang = localStorage.getItem("tradereplay-language"); } catch (e) {}
  const browserLang = (navigator.language || "en").toLowerCase();
  applyLang(
    queryLang === "zh" || queryLang === "en"
      ? queryLang
      : savedLang === "zh" || savedLang === "en"
        ? savedLang
        : browserLang.startsWith("zh") ? "zh" : "en"
  );
})();
document.getElementById("lang-toggle").addEventListener("click", () => {
  applyLang(document.documentElement.dataset.lang === "zh" ? "en" : "zh");
});
const changelogHeader = document.getElementById("changelog-header");
const progress = document.querySelector(".page-progress span");
function updateScrollState() {
  const range = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const value = Math.min(1, Math.max(0, window.scrollY / range));
  progress.style.transform = `scaleX(${value})`;
  changelogHeader.classList.toggle("is-scrolled", window.scrollY > 18);
}
updateScrollState();
window.addEventListener("scroll", updateScrollState, { passive: true });
