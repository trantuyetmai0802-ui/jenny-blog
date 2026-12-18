import { siteUrl } from "../lib/pages.js";

export function onRequestGet({ request: req, env }) {
  return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${siteUrl(env, req)}/sitemap.xml\n`, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
