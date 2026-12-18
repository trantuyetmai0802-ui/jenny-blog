// "/best": all reading lists (one per genre), linking to /best/<genre>-books.
import { byFame, visiblePosts, headTags, fill, html, esc, template, redirectToMain, siteUrl, SITE, BEST } from "../../lib/pages.js";

export async function onRequestGet({ request: req, env }) {
  const go = redirectToMain(env, req);
  if (go) return go;
  const origin = siteUrl(env, req);
  const [posts, tpl] = await Promise.all([visiblePosts(env, req), template(env, req)]);
  const lists = BEST.map(([g, n]) => [g, n, posts.filter((p) => p.book && p.genre === g).sort(byFame)]).filter((x) => x[2].length);
  const url = `${origin}/best`;
  const title = `Reading Lists: The Best Books by Topic | ${SITE}`;
  const desc = "Not sure what to read next? Reading lists of the best self-improvement, productivity, psychology, business, money and science books, each with a short summary.";
  const items = lists
    .map(([g, n, l]) => `<li><h2><a href="/best/${g}-books">The Best ${esc(n)} Books</a></h2><p>${esc(l.slice(0, 5).map((p) => p.book.title).join(", "))}</p></li>`)
    .join("");
  const main = `<div class="wrap" style="padding:140px 0 40px"><h1>Reading lists picked for you</h1><ul>${items}</ul></div>`;
  return html(fill(tpl, headTags(env, { title, desc, url, type: "website" }), main));
}
