// Blog API: stores posts, drafts and site settings in Netlify Blobs.
// Reading published posts is public. Writing needs a Google sign-in whose
// email is listed in the ADMIN_EMAIL environment variable (comma separated).
// GOOGLE_CLIENT_ID is the OAuth client id from Google Cloud Console.
import { getStore } from "@netlify/blobs";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { createHash } from "node:crypto";

const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

const WELCOME = {
  id: "welcome01",
  title: "Welcome to your new blog",
  tags: ["guide"],
  color: "#3d5a95",
  date: Date.UTC(2026, 11, 4),
  body:
    "This is a sample post to show how things look. Edit it, or delete it once you've written your own.\n\n" +
    "## How to write\n\nSign in with Google from the link at the bottom of the page, then click **Write**. Give your post a title, a few tags and a brush colour, then start typing. The preview updates as you go.\n\n" +
    "## Formatting\n\n- `## Heading` for a subheading\n- `**bold**` for **bold** and `*italic*` for *italic*\n- `==text==` to ==highlight== a phrase\n- `> quote` for a pull quote\n- `[link text](https://example.com)` for a link\n\n" +
    "> Write the way you talk, then cut what you don't need.\n\n---\n\n" +
    "Use **Save draft** to keep a post private, and **Publish** when it's ready.",
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const configured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.ADMIN_EMAIL);
const admins = () =>
  (process.env.ADMIN_EMAIL || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);

// Returns "ok", "expired" (bad or old token) or "forbidden" (valid Google account, not an admin)
async function check(req) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return "expired";
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    if (!payload.email_verified) return "forbidden";
    return admins().includes(String(payload.email).toLowerCase()) ? "ok" : "forbidden";
  } catch {
    return "expired";
  }
}

const GENRES = ["self-improvement", "productivity", "psychology", "business", "money", "communication", "science", "history-biography", "health", "notes"];
const COVER = /^https:\/\/covers\.openlibrary\.org\/[\w\/.-]+$/;
const cleanBook = (b) =>
  b && typeof b === "object"
    ? {
        title: String(b.title || "").slice(0, 200),
        author: String(b.author || "").slice(0, 200),
        isbn10: /^[0-9X]{10}$/.test(b.isbn10 || "") ? b.isbn10 : "",
        isbn13: /^97[89][0-9]{10}$/.test(b.isbn13 || "") ? b.isbn13 : "",
        cover: COVER.test(b.cover || "") ? b.cover : "",
      }
    : undefined;

// Book posts written by the daily task live in the repo at /books/posts.json.
// Posts in Blobs (written or edited on the site) win over them by id; "hidden" ids are deleted ones.
async function autoPosts(req) {
  try {
    const r = await fetch(new URL("/books/posts.json", req.url), { headers: { "cache-control": "no-cache" } });
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
}

const clean = (p) => ({
  id: String(p.id || "").slice(0, 60),
  title: String(p.title || "").slice(0, 300),
  body: String(p.body || "").slice(0, 200000),
  tags: Array.isArray(p.tags) ? p.tags.map((t) => String(t).slice(0, 40)).slice(0, 20) : [],
  color: /^#[0-9a-fA-F]{6}$/.test(p.color || "") ? p.color : "#3d5a95",
  date: Number(p.date) || undefined,
  updated: Number(p.updated) || Date.now(),
  book: cleanBook(p.book),
  genre: GENRES.includes(p.genre) ? p.genre : undefined,
});

export default async (req, context) => {
  const store = getStore({ name: "blog", consistency: "strong" });
  const parts = new URL(req.url).pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const [res, rawId, rawSub] = parts;
  const id = rawId ? decodeURIComponent(rawId) : null;
  const sub = rawSub ? decodeURIComponent(rawSub) : null;
  const m = req.method;

  const load = async (name) => {
    const v = await store.get(name, { type: "json" });
    if (v === null && name === "posts") return [WELCOME];
    return v || [];
  };

  if (res === "config" && m === "GET")
    return json({ clientId: process.env.GOOGLE_CLIENT_ID || null, amazonTag: process.env.AMAZON_TAG || null });

  if (res === "login" && m === "POST") {
    if (!configured()) return json({ error: "not configured" }, 503);
    const r = await check(req);
    return r === "ok" ? json({ ok: true }) : json({ error: r }, r === "forbidden" ? 403 : 401);
  }

  // ---- reader reviews: anyone can read and post, only the admin can delete ----
  if (res === "comments" && id) {
    if (!/^[\w-]{1,60}$/.test(id)) return json({ error: "bad id" }, 400);
    const key = "c-" + id;
    const list = (await store.get(key, { type: "json" })) || [];
    if (m === "GET" && !sub) return json(list.map(({ ip, ...c }) => c));
    if (m === "POST" && !sub) {
      const b = await req.json().catch(() => ({}));
      if (b.website) return json({ ok: true }); // honeypot: quietly ignore bots
      const name = String(b.name || "").trim().slice(0, 40);
      const text = String(b.text || "").trim().slice(0, 1500);
      const rating = Math.round(Number(b.rating));
      if (!name || text.length < 5 || !(rating >= 1 && rating <= 5)) return json({ error: "invalid" }, 400);
      if (list.length >= 500) return json({ error: "full" }, 429);
      const raw = context?.ip || req.headers.get("x-nf-client-connection-ip") || "";
      const ip = createHash("sha256").update(raw + (process.env.GOOGLE_CLIENT_ID || "")).digest("hex").slice(0, 16);
      if (list.some((c) => c.ip === ip && Date.now() - c.date < 60000)) return json({ error: "slow down" }, 429);
      const c = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, text, rating, date: Date.now(), ip };
      await store.setJSON(key, [c, ...list]);
      const { ip: _, ...pub } = c;
      return json(pub);
    }
  }

  if (res === "site" && m === "GET") return json((await store.get("site", { type: "json" })) || null);
  if (res === "posts" && m === "GET" && !id) {
    const [own, auto, hidden] = await Promise.all([load("posts"), autoPosts(req), load("hidden")]);
    const ids = new Set(own.map((p) => p.id));
    const hide = new Set(hidden);
    // Queued posts (date in the future) stay hidden until their day; the signed-in owner sees them marked "scheduled".
    const now = Date.now();
    const admin = req.headers.get("authorization") && configured() ? (await check(req)) === "ok" : false;
    const visible = auto
      .filter((p) => p && p.id && !ids.has(p.id) && !hide.has(p.id))
      .filter((p) => admin || !(Number(p.date) > now))
      .map((p) => ({ ...clean(p), ...(Number(p.date) > now ? { scheduled: true } : {}) }));
    return json([...own, ...visible]);
  }

  // everything below changes data or reads drafts
  if (!configured()) return json({ error: "not configured" }, 503);
  const auth = await check(req);
  if (auth !== "ok") return json({ error: auth }, auth === "forbidden" ? 403 : 401);

  if (res === "site" && m === "PUT") {
    const b = await req.json();
    const s = {
      name: String(b.name || "").slice(0, 120),
      tag: String(b.tag || "").slice(0, 200),
      author: String(b.author || "").slice(0, 120),
    };
    await store.setJSON("site", s);
    return json(s);
  }

  if (res === "drafts" && m === "GET" && !id) return json(await load("drafts"));

  if (res === "comments" && id && sub && m === "DELETE") {
    const key = "c-" + id;
    const list = (await store.get(key, { type: "json" })) || [];
    await store.setJSON(key, list.filter((c) => c.id !== sub));
    return new Response(null, { status: 204 });
  }

  if ((res === "posts" || res === "drafts") && id) {
    const list = await load(res);
    const rest = list.filter((p) => p.id !== id);
    if (m === "PUT") {
      const p = clean({ ...(await req.json()), id });
      if (res === "posts" && !p.date) p.date = Date.now();
      await store.setJSON(res, [p, ...rest]);
      if (res === "posts") {
        const hidden = await load("hidden");
        if (hidden.includes(id)) await store.setJSON("hidden", hidden.filter((h) => h !== id));
      }
      return json(p);
    }
    if (m === "DELETE") {
      await store.setJSON(res, rest);
      if (res === "posts") {
        const hidden = await load("hidden");
        if (!hidden.includes(id)) await store.setJSON("hidden", [...hidden, id]);
      }
      return new Response(null, { status: 204 });
    }
  }

  return json({ error: "not found" }, 404);
};

export const config = { path: "/api/*" };
