import { visiblePosts, esc, siteUrl, BEST } from "../lib/pages.js";

export async function onRequestGet({ request: req, env }) {
  const origin = siteUrl(env, req);
  const posts = await visiblePosts(env, req);
  const day = (ms) => new Date(Number(ms) || Date.now()).toISOString().slice(0, 10);
  const urls = [`<url><loc>${origin}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`]
    .concat([`<url><loc>${origin}/best</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`])
    .concat(BEST.map(([g]) => `<url><loc>${origin}/best/${g}-books</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`))
    .concat(posts.map((p) => `<url><loc>${origin}/book/${esc(p.id)}</loc><lastmod>${day(p.updated || p.date)}</lastmod></url>`));
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`, {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=600" },
  });
}
