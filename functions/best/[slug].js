// "/best/<genre>-books": ranked list pages ("The Best Money & Investing Books"), a common Google search.
import { byFame, visiblePosts, headTags, fill, html, esc, description, template, redirectToMain, siteUrl, SITE, HOME_DESC, BEST } from "../../lib/pages.js";

export async function onRequestGet({ request: req, env, params }) {
  const go = redirectToMain(env, req);
  if (go) return go;
  const origin = siteUrl(env, req);
  const m = String(params.slug || "").match(/^([a-z-]{2,40})-books$/);
  const g = m && BEST.find((x) => x[0] === m[1]);
  const tpl = await template(env, req);
  if (!g) {
    const head = headTags(env, { title: `Not found | ${SITE}`, desc: HOME_DESC, url: origin + "/", type: "website", noindex: true });
    return html(fill(tpl, head, `<p class="empty" style="padding:160px 20px">This page doesn't exist. <a href="/">Go to the home page</a>.</p>`), 404);
  }
  const list = (await visiblePosts(env, req)).filter((p) => p.book && p.genre === g[0]).sort(byFame).slice(0, 20);
  const url = `${origin}/best/${g[0]}-books`;
  const title = `The Best ${g[1]} Books (${list.length} Summaries) | ${SITE}`;
  const desc = `The best ${g[1].toLowerCase()} books, most famous first: ${list.slice(0, 4).map((p) => p.book.title).join(", ")} and more, each with a short summary of its key lessons.`;
  const jsonld = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `The Best ${g[1]} Books`,
    url,
    itemListElement: list.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${origin}/book/${p.id}`, name: p.book.title })),
  };
  const items = list
    .map((p) => `<li><h2><a href="/book/${esc(p.id)}">${esc(p.book.title)}</a></h2><p>by ${esc(p.book.author)}</p><p>${esc(description(p))}</p></li>`)
    .join("");
  const others = BEST.filter((x) => x !== g).map((x) => `<a href="/best/${x[0]}-books">${esc(x[1])}</a>`).join(" · ");
  const main = `<div class="wrap" style="padding:140px 0 40px"><h1>The Best ${esc(g[1])} Books</h1><ol>${items}</ol><p>More lists: ${others}</p></div>`;
  return html(fill(tpl, headTags(env, { title, desc, url, image: list[0] && list[0].book.cover, type: "website", jsonld }), main));
}
