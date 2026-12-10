const SITE_VISITS_PATH = "/api/site-visits";
const GOATCOUNTER_TOTAL_URL = "https://tradereplay.goatcounter.com/counter/TOTAL.json";

// Link previews (Quora, Reddit, chat apps) and other crawlers read a page's
// <title> and meta tags without running its scripts, so a ?lang=en link
// showed the Chinese title and description the page ships with. For those
// links the Worker swaps in the English title and description each page keeps
// on <body data-title-en data-description-en>, the same copy the page's own
// script shows English readers. Pages without them (stocks) stay as they are.
// wrangler.toml's run_worker_first sends the pages here; everything else
// passes straight through to the static assets.
const HTML_ENTITIES = { "&amp;": "&", "&quot;": '"', "&#39;": "'", "&lt;": "<", "&gt;": ">" };

function bodyAttribute(bodyTag, name) {
  const match = bodyTag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return match ? match[1].replace(/&(?:amp|quot|#39|lt|gt);/g, (entity) => HTML_ENTITIES[entity]) : "";
}

function escapeAttribute(value) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function wantsEnglishHead(request, url, response) {
  return request.method === "GET"
    && url.searchParams.get("lang") === "en"
    && response.status === 200
    && (response.headers.get("Content-Type") || "").startsWith("text/html");
}

async function withEnglishHead(response, url) {
  const html = await response.text();
  const bodyTag = html.match(/<body\b[^>]*>/i)?.[0] || "";
  const title = bodyAttribute(bodyTag, "data-title-en");
  const description = bodyAttribute(bodyTag, "data-description-en");
  if (!title) return new Response(html, response);

  const englishUrl = `${url.origin}${url.pathname}?lang=en`;
  const seen = { title: false, description: false };
  const rewriter = new HTMLRewriter()
    .on("html", { element: (element) => element.setAttribute("lang", "en") })
    .on("title", { element: (element) => element.setInnerContent(title) })
    .on('meta[name="description"]', {
      element: (element) => { if (description) element.setAttribute("content", description); },
    })
    .on('meta[property="og:title"]', {
      element: (element) => { seen.title = true; element.setAttribute("content", title); },
    })
    .on('meta[property="og:description"]', {
      element: (element) => {
        seen.description = true;
        if (description) element.setAttribute("content", description);
      },
    })
    .on('meta[property="og:locale"]', { element: (element) => element.setAttribute("content", "en_US") })
    .on('meta[property="og:url"]', { element: (element) => element.setAttribute("content", englishUrl) })
    .on("head", {
      element: (element) => element.onEndTag((end) => {
        const tags = [];
        if (!seen.title) tags.push(`<meta property="og:title" content="${escapeAttribute(title)}">`);
        if (!seen.description && description) {
          tags.push(`<meta property="og:description" content="${escapeAttribute(description)}">`);
        }
        if (tags.length) end.before(tags.join("\n"), { html: true });
      }),
    });
  return rewriter.transform(new Response(html, response));
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Cache-Control": status === 200 ? "public, max-age=60, s-maxage=300" : "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== SITE_VISITS_PATH) {
      const response = await env.ASSETS.fetch(request);
      return wantsEnglishHead(request, url, response) ? withEnglishHead(response, url) : response;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }

    try {
      const upstream = await fetch(GOATCOUNTER_TOTAL_URL, {
        headers: { Accept: "application/json" },
        cf: {
          cacheEverything: true,
          cacheTtl: 300,
        },
      });

      if (upstream.status === 404) {
        return jsonResponse({ count: "0" });
      }

      if (!upstream.ok) {
        throw new Error(`GoatCounter returned ${upstream.status}`);
      }

      const result = await upstream.json();
      const count = typeof result?.count === "string" ? result.count.trim() : "";
      return jsonResponse({ count: count || "0" });
    } catch {
      return jsonResponse({ count: null }, 503);
    }
  },
};
