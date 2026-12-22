// Shared helpers for the Cloudflare Pages Functions.
// Bindings and variables (Pages project → Settings):
//   DB                       D1 database binding (required)
//   GOOGLE_CLIENT_ID         OAuth client id from Google Cloud (required for sign-in)
//   ADMIN_EMAIL              Gmail address(es) allowed to write, comma separated (required)
//   AMAZON_TAG               Amazon Associates tag, e.g. 5booklessons-20 (optional)
//   GOOGLE_SITE_VERIFICATION Search Console HTML-tag value (optional)
//   SITE_URL                 Main address, e.g. https://5booklessons.com (optional; used for canonical links)

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });

export const admins = (env) =>
  String(env.ADMIN_EMAIL || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
export const configured = (env) => Boolean(env.GOOGLE_CLIENT_ID && env.ADMIN_EMAIL && env.DB);

/* ---------- database ---------- */
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, post TEXT NOT NULL, name TEXT, text TEXT, rating INTEGER, date INTEGER, ip TEXT)",
  "CREATE INDEX IF NOT EXISTS comments_post ON comments(post, date)",
  "CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, name TEXT, picture TEXT, joined INTEGER, seen INTEGER)",
  "CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, email TEXT NOT NULL, exp INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS progress (email TEXT NOT NULL, post TEXT NOT NULL, items TEXT NOT NULL, updated INTEGER, PRIMARY KEY (email, post))",
  "CREATE TABLE IF NOT EXISTS views (id TEXT PRIMARY KEY, day TEXT, ts INTEGER, vid TEXT, path TEXT, post TEXT, ref TEXT, device TEXT, country TEXT, dur INTEGER DEFAULT 0, scroll INTEGER DEFAULT 0, secs TEXT DEFAULT '')",
  "CREATE INDEX IF NOT EXISTS views_day ON views(day)",
  "CREATE TABLE IF NOT EXISTS clicks (day TEXT, ts INTEGER, path TEXT, post TEXT, label TEXT)",
  "CREATE INDEX IF NOT EXISTS clicks_day ON clicks(day)",
  "CREATE TABLE IF NOT EXISTS likes (k TEXT PRIMARY KEY, ts INTEGER)",
  "CREATE TABLE IF NOT EXISTS subscribers (email TEXT PRIMARY KEY, joined INTEGER, post TEXT, country TEXT)",
  "CREATE TABLE IF NOT EXISTS trysets (post TEXT NOT NULL, n INTEGER NOT NULL, items TEXT NOT NULL, made INTEGER, by TEXT, PRIMARY KEY (post, n))",
];
const MIGRATE = [
  "ALTER TABLE comments ADD COLUMN parent TEXT",
  "ALTER TABLE comments ADD COLUMN likes INTEGER DEFAULT 0",
  "ALTER TABLE comments ADD COLUMN pic TEXT",
];
let ready = null;
export function db(env) {
  if (!env.DB) throw Object.assign(new Error("no database"), { status: 503 });
  if (!ready) ready = env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)))
    // Columns added later: ALTER fails harmlessly when the column already exists.
    .then(() => Promise.all(MIGRATE.map((q) => env.DB.prepare(q).run().catch(() => null))))
    .catch((e) => { ready = null; throw e; });
  return ready.then(() => env.DB);
}
export async function kvGet(env, k, fallback = null) {
  const r = await (await db(env)).prepare("SELECT v FROM kv WHERE k = ?").bind(k).first();
  return r ? JSON.parse(r.v) : fallback;
}
export async function kvSet(env, k, v) {
  await (await db(env)).prepare("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, JSON.stringify(v)).run();
}

/* ---------- Google sign-in (ID token, RS256) ---------- */
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
let jwks = { at: 0, keys: [] };
async function googleKeys(env, force) {
  if (env.TEST_JWKS) return JSON.parse(env.TEST_JWKS).keys; // local tests only
  if (!force && Date.now() - jwks.at < 3600e3 && jwks.keys.length) return jwks.keys;
  const r = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  jwks = { at: Date.now(), keys: (await r.json()).keys || [] };
  return jwks.keys;
}
// Returns the token's payload ({email, name, picture, ...}) or null.
export async function verifyGoogle(env, token) {
  try {
    const [h, p, s] = String(token || "").split(".");
    const head = JSON.parse(new TextDecoder().decode(b64u(h)));
    const payload = JSON.parse(new TextDecoder().decode(b64u(p)));
    if (head.alg !== "RS256") return null;
    let jwk = (await googleKeys(env)).find((k) => k.kid === head.kid);
    if (!jwk) jwk = (await googleKeys(env, true)).find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(s), new TextEncoder().encode(h + "." + p));
    const now = Date.now() / 1000;
    if (!ok || !["https://accounts.google.com", "accounts.google.com"].includes(payload.iss)) return null;
    if (payload.aud !== env.GOOGLE_CLIENT_ID || !(payload.exp > now - 30) || !payload.email || !payload.email_verified) return null;
    return payload;
  } catch {
    return null;
  }
}

/* ---------- sessions (30 days, HttpOnly cookie) ---------- */
export const SESSION_DAYS = 30;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const cookieOf = (req, name) => {
  const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : "";
};
export async function newSession(env, email) {
  const raw = hex(crypto.getRandomValues(new Uint8Array(32)));
  const exp = Date.now() + SESSION_DAYS * 864e5;
  const d = await db(env);
  await d.batch([
    d.prepare("INSERT INTO sessions (token, email, exp) VALUES (?, ?, ?)").bind(await sha256(raw), email, exp),
    d.prepare("DELETE FROM sessions WHERE exp < ?").bind(Date.now()),
  ]);
  return `sid=${raw}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
export const clearCookie = "sid=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
// Returns {email, name, picture, admin} for a signed-in visitor, else null.
export async function currentUser(env, req) {
  const raw = cookieOf(req, "sid");
  if (!/^[0-9a-f]{64}$/.test(raw) || !env.DB) return null;
  const d = await db(env);
  const r = await d.prepare("SELECT s.email, s.exp, u.name, u.picture FROM sessions s LEFT JOIN users u ON u.email = s.email WHERE s.token = ?").bind(await sha256(raw)).first();
  if (!r || r.exp < Date.now()) return null;
  return { email: r.email, name: r.name || "", picture: r.picture || "", admin: admins(env).includes(r.email), token: raw };
}
export async function endSession(env, req) {
  const raw = cookieOf(req, "sid");
  if (/^[0-9a-f]{64}$/.test(raw) && env.DB) await (await db(env)).prepare("DELETE FROM sessions WHERE token = ?").bind(await sha256(raw)).run();
}

/* ---------- posts ---------- */
export const GENRES = ["self-improvement", "productivity", "psychology", "business", "money", "communication", "science", "history-biography", "health", "notes"];
// Open Library, or our own /books/covers/<name>.jpg for books Open Library has no cover for.
const COVER = /^(https:\/\/covers\.openlibrary\.org\/[\w\/.-]+|\/books\/covers\/[\w-]+\.jpg)$/;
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
export const clean = (p) => ({
  id: String(p.id || "").slice(0, 60),
  title: String(p.title || "").slice(0, 300),
  body: String(p.body || "").slice(0, 200000),
  tags: Array.isArray(p.tags) ? p.tags.map((t) => String(t).slice(0, 40)).slice(0, 20) : [],
  color: /^#[0-9a-fA-F]{6}$/.test(p.color || "") ? p.color : "#3d5a95",
  date: Number(p.date) || undefined,
  updated: Number(p.updated) || Date.now(),
  book: cleanBook(p.book),
  genre: GENRES.includes(p.genre) ? p.genre : undefined,
  fame: Number.isInteger(p.fame) && p.fame > 0 ? p.fame : undefined,
  tryMore: Array.isArray(p.tryMore)
    ? p.tryMore.filter(Array.isArray).slice(0, 20).map((r) => r.map((t) => String(t).slice(0, 300)).slice(0, 10))
    : undefined,
});

export const WELCOME = {
  id: "welcome01",
  title: "Welcome to your new blog",
  tags: ["guide"],
  color: "#3d5a95",
  date: Date.UTC(2026, 11, 4),
  body:
    "This is a sample post to show how things look. Edit it, or delete it once you've written your own.\n\n" +
    "## How to write\n\nSign in with Google, then click **Write**. Give your post a title, a few tags and a brush colour, then start typing. The preview updates as you go.\n\n" +
    "## Formatting\n\n- `## Heading` for a subheading\n- `**bold**` for **bold** and `*italic*` for *italic*\n- `==text==` to ==highlight== a phrase\n- `> quote` for a pull quote\n- `[link text](https://example.com)` for a link\n\n" +
    "Use **Save draft** to keep a post private, and **Publish** when it's ready.",
};

// Book posts written by the monthly task live in the repo at /books/posts.json (a static file).
async function autoPosts(env, req) {
  try {
    const r = await env.ASSETS.fetch(new URL("/books/posts.json", req.url));
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
}
// Posts saved on the site (D1) win over the repo's by id; "hidden" ids are deleted ones.
// Future-dated (queued) posts are only shown to the admin, marked "scheduled".
export async function allPosts(env, req, { admin = false } = {}) {
  const [own, auto, hidden] = await Promise.all([
    env.DB ? kvGet(env, "posts", [WELCOME]) : [WELCOME],
    autoPosts(env, req),
    env.DB ? kvGet(env, "hidden", []) : [],
  ]);
  const ids = new Set(own.map((p) => p.id));
  const hide = new Set(hidden);
  const now = Date.now();
  const visible = auto
    .filter((p) => p && p.id && !ids.has(p.id) && !hide.has(p.id))
    .filter((p) => admin || !(Number(p.date) > now))
    .map((p) => ({ ...clean(p), ...(Number(p.date) > now ? { scheduled: true } : {}) }));
  return [...own, ...visible];
}

export const siteUrl = (env, req) => (env.SITE_URL ? String(env.SITE_URL).replace(/\/+$/, "") : new URL(req.url).origin);
