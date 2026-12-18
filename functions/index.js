import { byFame, visiblePosts, headTags, fill, html, esc, template, redirectToMain, siteUrl, SITE, HOME_TITLE, HOME_DESC } from "../lib/pages.js";

export async function onRequestGet({ request: req, env }) {
  const go = redirectToMain(env, req);
  if (go) return go;
  const origin = siteUrl(env, req);
  const [posts, tpl] = await Promise.all([visiblePosts(env, req), template(env, req)]);
  const list = posts
    .filter((p) => p.book)
    .sort(byFame)
    .slice(0, 60)
    .map((p) => `<li><a href="/book/${esc(p.id)}">${esc(p.title)}</a> — ${esc(p.book.title)} by ${esc(p.book.author)}</li>`)
    .join("");
  const jsonld = { "@context": "https://schema.org", "@type": "WebSite", name: SITE, url: origin + "/", description: HOME_DESC };
  const main = `<div class="wrap" style="padding:140px 0 40px"><h1>${esc(HOME_TITLE)}</h1><p>${esc(HOME_DESC)}</p><ul>${list}</ul></div>`;
  return html(fill(tpl, headTags(env, { title: HOME_TITLE, desc: HOME_DESC, url: origin + "/", type: "website", jsonld }), main));
}
