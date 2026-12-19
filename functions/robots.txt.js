import { siteUrl } from "../lib/pages.js";

export function onRequestGet({ request: req, env }) {
  return new Response(`User-agent: *\nAllow: /\nAllow: /api/config\nAllow: /api/posts\nAllow: /api/site\nAllow: /api/me\nDisallow: /api/\n\nSitemap: ${siteUrl(env, req)}/sitemap.xml\n`, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
