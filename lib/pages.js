// Search-friendly pages: "/" and "/book/<id>" are served with real titles, descriptions,
// social tags, structured data and the article text already in the HTML, so Google can index
// each book summary. The page's own script then takes over as usual.
import { allPosts, siteUrl } from "./core.js";

export const SITE = "5 Book Lessons";
export const HOME_TITLE = "5 Book Lessons — One book a day, five lessons that stick";
export const HOME_DESC =
  "Short, practical summaries of the best non-fiction books: the key lessons, who should read it and what to try today. A new book every day.";

// "Atomic Habits: 5 Lessons on ..." -> "Atomic Habits Summary: 5 Lessons on ..." (people search "<book> summary").
export const seoTitle = (p) =>
  p.book && String(p.title).startsWith(p.book.title + ":") ? p.book.title + " Summary:" + p.title.slice(p.book.title.length + 1) : p.title;
// Most famous books first (posts.json "fame": 1 = most famous), then newest.
export const byFame = (a, b) => (a.fame || 1e4) - (b.fame || 1e4) || (Number(b.date) || 0) - (Number(a.date) || 0);
export const BEST = [
  ["self-improvement", "Self-Improvement"], ["productivity", "Productivity"], ["psychology", "Psychology"],
  ["business", "Business"], ["money", "Money & Investing"], ["communication", "Communication"],
  ["science", "Science"], ["history-biography", "History & Biography"], ["health", "Health"],
];
export const DEFAULT_IMAGE = "/icons/og-image.png";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function inline(s) {
  return s
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/==([^=]+)==/g, "<mark>$1</mark>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noopener">$1</a>');
}
export function md(src) {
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
export const description = (p) => {
  const m = String(p.body || "").match(/## The book in one sentence\s+([^\n]+)/i);
  return cut(plain(m ? m[1] : p.body), 158);
};

// Extra text for Google on book pages: the 7-day challenge (tryMore sets, otherwise only shown by the app)
// and a short FAQ built from the summary's own sections, plus FAQPage structured data.
const section = (body, name) => {
  const m = String(body || "").match(new RegExp("^## " + name + "\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))", "mi"));
  return m ? m[1].replace(/^>.*$/gm, "").trim() : "";
};
export function bookExtras(p) {
  const b = p.book;
  if (!b) return { html: "", faq: null };
  const sets = (p.tryMore || []).filter((s) => Array.isArray(s) && s.length);
  const lessons = [...String(p.body).matchAll(/^## Lesson \d+:\s*(.+)$/gm)].map((m) => m[1].trim());
  const qa = [];
  const one = section(p.body, "The book in one sentence");
  if (one) qa.push([`What is ${b.title} about?`, one]);
  if (lessons.length) qa.push([`What are the main lessons of ${b.title}?`, lessons.map((l, i) => `${i + 1}. ${l}`).join("\n")]);
  const who = section(p.body, "Who should read it");
  if (who) qa.push([`Who should read ${b.title}?`, who]);
  const take = section(p.body, "The takeaway");
  if (take) qa.push([`Is ${b.title} by ${b.author} worth reading?`, take]);
  if (!qa.length) return { html: "", faq: null };
  const more = sets.length ? [[`More challenges from ${b.title} for this week`, sets.map((r, i) => `**Day ${i + 2}**\n\n` + r.map((x) => "- " + x).join("\n")).join("\n\n")]] : [];
  const h = `<section class="fq"><h3>${esc(b.title)}: questions readers ask</h3>` +
    [...qa, ...more].map(([q, a]) => `<details open><summary>${esc(q)}</summary><div>${md(a)}</div></details>`).join("") + `</section>`;
  const faq = {
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: plain(a) } })),
  };
  return { html: h, faq };
}

export async function visiblePosts(env, req) {
  try {
    return (await allPosts(env, req)).filter((p) => !p.scheduled && p.id !== "welcome01");
  } catch {
    return [];
  }
}

export function headTags(env, { title, desc, url, image, type, jsonld, noindex }) {
  const v = env.GOOGLE_SITE_VERIFICATION;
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
    `<meta property="og:image" content="${esc(image || new URL(url).origin + DEFAULT_IMAGE)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>` : "",
  ].filter(Boolean).join("\n");
}

export function fill(template, head, main) {
  return template
    .replace(/<title>[\s\S]*?<\/title>/, head)
    .replace(/<main id="view">[\s\S]*?<\/main>/, `<main id="view">${main}</main>`);
}

export const html = (body, status = 200) =>
  new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=600" },
  });


// The page template is the static /index.html.
export async function template(env, req) {
  const r = await env.ASSETS.fetch(new URL("/", req.url));
  return r.text();
}
// With a custom domain set (SITE_URL), send visitors of the bare *.pages.dev address there.
export function redirectToMain(env, req) {
  if (!env.SITE_URL) return null;
  const u = new URL(req.url);
  const main = new URL(env.SITE_URL);
  if (u.hostname !== main.hostname && u.hostname.endsWith(".pages.dev") && u.hostname.split(".").length === 3)
    return Response.redirect(main.origin + u.pathname + u.search, 301);
  return null;
}
export { siteUrl };
