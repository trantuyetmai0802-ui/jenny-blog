// Search-friendly pages: "/" and "/book/<id>" are served with real titles, descriptions,
// social tags, structured data and the article text already in the HTML, so Google can index
// each book summary. The page's own script then takes over as usual.
// Also serves /sitemap.xml and /robots.txt.
// Optional env var GOOGLE_SITE_VERIFICATION adds the Search Console verification tag.

const SITE = "5lessonbybook";
const HOME_TITLE = "5lessonbybook — The 5 key lessons from the world's best books";
const HOME_DESC =
  "Short, practical summaries of the best non-fiction books: the key lessons, who should read it and what to try today. A new book every day.";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function inline(s) {
  return s
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/==([^=]+)==/g, "<mark>$1</mark>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noopener">$1</a>');
}
function md(src) {
  const L = esc(src).split("\n");
  let o = "", i = 0;
  while (i < L.length) {
    const l = L[i];
    if (/^#{2,3}\s/.test(l)) { o += `<h2>${inline(l.replace(/^#{2,3}\s/, ""))}</h2>`; i++; continue; }
    if (/^---+\s*$/.test(l)) { o += "<hr>"; i++; continue; }
    if (/^&gt;\s?/.test(l)) { const c = []; while (i < L.length && /^&gt;\s?/.test(L[i])) c.push(L[i++].replace(/^&gt;\s?/, "")); o += `<blockquote><p>${inline(c.join(" "))}</p></blockquote>`; continue; }
    if (/^[-*]\s/.test(l)) { const c = []; while (i < L.length && /^[-*]\s/.test(L[i])) c.push(`<li>${inline(L[i++].slice(2))}</li>`); o += `<ul>${c.join("")}</ul>`; continue; }
    if (/^\d+\.\s/.test(l)) { const c = []; while (i < L.length && /^\d+\.\s/.test(L[i])) c.push(`<li>${inline(L[i++].replace(/^\d+\.\s/, ""))}</li>`); o += `<ol>${c.join("")}</ol>`; continue; }
    if (!l.trim()) { i++; continue; }
    const c = []; while (i < L.length && L[i].trim() && !/^(#|&gt;|[-*]\s|\d+\.\s|---)/.test(L[i])) c.push(L[i++]);
    if (!c.length) c.push(L[i++]);
    o += `<p>${inline(c.join(" "))}</p>`;
  }
  return o;
}
const plain = (t) => String(t || "").replace(/\(https:[^)]*\)/g, "").replace(/^\s*[-*]\s+/gm, "").replace(/[#>*`=\[\]]/g, "").replace(/\s+/g, " ").trim();
const cut = (t, n) => (t.length > n ? t.slice(0, n).replace(/\s\S*$/, "") + "…" : t);
const description = (p) => {
  const m = String(p.body || "").match(/## The book in one sentence\s+([^\n]+)/i);
  return cut(plain(m ? m[1] : p.body), 158);
};

async function visiblePosts(origin) {
  try {
    const r = await fetch(new URL("/api/posts", origin));
    return r.ok ? (await r.json()).filter((p) => !p.scheduled && p.id !== "welcome01") : [];
  } catch {
    return [];
  }
}

function headTags({ title, desc, url, image, type, jsonld, noindex }) {
  const v = process.env.GOOGLE_SITE_VERIFICATION;
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${esc(url)}">`,
    noindex ? `<meta name="robots" content="noindex">` : "",
    v ? `<meta name="google-site-verification" content="${esc(v)}">` : "",
    `<meta property="og:site_name" content="${SITE}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    image ? `<meta property="og:image" content="${esc(image)}">` : "",
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
    jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>` : "",
  ].filter(Boolean).join("\n");
}

function fill(template, head, main) {
  return template
    .replace(/<title>[\s\S]*?<\/title>/, head)
    .replace(/<main id="view">[\s\S]*?<\/main>/, `<main id="view">${main}</main>`);
}

const html = (body, status = 200) =>
  new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=600" },
  });

export default async (req) => {
  const url = new URL(req.url);
  const origin = url.origin;
  const path = url.pathname;

  if (path === "/robots.txt")
    return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`, {
      headers: { "content-type": "text/plain; charset=utf-8" },
    });

  if (path === "/sitemap.xml") {
    const posts = await visiblePosts(origin);
    const day = (ms) => new Date(Number(ms) || Date.now()).toISOString().slice(0, 10);
    const urls = [`<url><loc>${origin}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`]
      .concat(posts.map((p) => `<url><loc>${origin}/book/${esc(p.id)}</loc><lastmod>${day(p.updated || p.date)}</lastmod></url>`));
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`, {
      headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=600" },
    });
  }

  const tr = await fetch(new URL("/index.html", origin));
  const template = await tr.text();

  if (path === "/" || path === "") {
    const posts = await visiblePosts(origin);
    const list = posts
      .filter((p) => p.book)
      .slice(0, 60)
      .map((p) => `<li><a href="/book/${esc(p.id)}">${esc(p.title)}</a> — ${esc(p.book.title)} by ${esc(p.book.author)}</li>`)
      .join("");
    const jsonld = { "@context": "https://schema.org", "@type": "WebSite", name: SITE, url: origin + "/", description: HOME_DESC };
    const main = `<div class="wrap" style="padding:140px 0 40px"><h1>${esc(HOME_TITLE)}</h1><p>${esc(HOME_DESC)}</p><ul>${list}</ul></div>`;
    return html(fill(template, headTags({ title: HOME_TITLE, desc: HOME_DESC, url: origin + "/", type: "website", jsonld }), main));
  }

  const m = path.match(/^\/book\/([a-z0-9-]{1,60})\/?$/);
  const posts = m ? await visiblePosts(origin) : [];
  const p = m && posts.find((x) => x.id === m[1]);
  if (!p) {
    const head = headTags({ title: `Not found | ${SITE}`, desc: HOME_DESC, url: origin + path, type: "website", noindex: true });
    return html(fill(template, head, `<p class="empty" style="padding:160px 20px">This page doesn't exist. <a href="/">Go to the home page</a>.</p>`), 404);
  }

  const b = p.book;
  const title = `${p.title} | ${SITE}`;
  const desc = description(p);
  const canonical = `${origin}/book/${p.id}`;
  const iso = (ms) => new Date(Number(ms) || Date.now()).toISOString();
  const jsonld = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: p.title,
    description: desc,
    datePublished: iso(p.date),
    dateModified: iso(p.updated || p.date),
    mainEntityOfPage: canonical,
    author: { "@type": "Person", name: "Jenny Tran" },
    publisher: { "@type": "Organization", name: SITE },
    ...(b && b.cover ? { image: b.cover } : {}),
    ...(b
      ? {
          about: {
            "@type": "Book",
            name: b.title,
            author: { "@type": "Person", name: b.author },
            ...(b.isbn13 || b.isbn10 ? { isbn: b.isbn13 || b.isbn10 } : {}),
          },
        }
      : {}),
  };
  const main = `<article class="post paper" style="margin-top:120px"><h1>${esc(p.title)}</h1>${
    b ? `<p class="by">${esc(b.title)} — by ${esc(b.author)}</p>` : ""
  }<div class="prose">${md(p.body)}</div><p><a href="/">More book summaries on ${SITE}</a></p></article>`;
  return html(fill(template, headTags({ title, desc, url: canonical, image: b && b.cover, type: "article", jsonld }), main));
};

export const config = { path: ["/", "/book/*", "/sitemap.xml", "/robots.txt"] };
