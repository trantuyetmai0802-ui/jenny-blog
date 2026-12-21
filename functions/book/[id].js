import { bookExtras, byFame, seoTitle, visiblePosts, headTags, fill, html, esc, md, description, template, redirectToMain, siteUrl, SITE, HOME_DESC } from "../../lib/pages.js";

export async function onRequestGet({ request: req, env, params }) {
  const go = redirectToMain(env, req);
  if (go) return go;
  const origin = siteUrl(env, req);
  const id = String(params.id || "");
  const [posts, tpl] = await Promise.all([/^[a-z0-9-]{1,60}$/.test(id) ? visiblePosts(env, req) : [], template(env, req)]);
  const p = posts.find((x) => x.id === id);
  if (!p) {
    const head = headTags(env, { title: `Not found | ${SITE}`, desc: HOME_DESC, url: origin + "/book/" + id, type: "website", noindex: true });
    return html(fill(tpl, head, `<p class="empty" style="padding:160px 20px">This page doesn't exist. <a href="/">Go to the home page</a>.</p>`), 404);
  }
  const b = p.book;
  const title = `${seoTitle(p)} | ${SITE}`;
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
    ...(b ? { about: { "@type": "Book", name: b.title, author: { "@type": "Person", name: b.author }, ...(b.isbn13 || b.isbn10 ? { isbn: b.isbn13 || b.isbn10 } : {}) } } : {}),
  };
  const extra = bookExtras(p);
  const rel = posts.filter((x) => x !== p && x.book && x.genre === p.genre).sort(byFame).slice(0, 6);
  const related = rel.length
    ? `<h2>More book summaries like this</h2><ul>${rel.map((x) => `<li><a href="/book/${esc(x.id)}">${esc(seoTitle(x))}</a></li>`).join("")}</ul>`
    : "";
  const main = `<article class="post paper" style="margin-top:120px"><h1>${esc(p.title)}</h1>${
    b ? `<p class="by">${esc(b.title)} — by ${esc(b.author)}</p>` : ""
  }<div class="prose">${md(p.body)}</div>${extra.html}${related}<p><a href="/">More book summaries on ${SITE}</a></p></article>`;
  return html(fill(tpl, headTags(env, { title, desc, url: canonical, image: b && b.cover, type: "article", jsonld: extra.faq ? [jsonld, extra.faq] : jsonld }), main));
}
