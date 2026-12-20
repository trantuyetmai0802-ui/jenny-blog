// "/club/<book-slug>": every Book Club week keeps its own address. The page is the same
// static /club/ app; it reads the slug from the URL. Data files (/club/<slug>.json) pass through.
export async function onRequestGet({ request, env, params }) {
  const slug = String(params.slug || "");
  if (slug.includes(".") || !/^[a-z0-9-]{2,60}$/.test(slug)) return env.ASSETS.fetch(request);
  const res = await env.ASSETS.fetch(new URL("/club/", request.url));
  return new Response(res.body, { status: res.status, headers: res.headers });
}
