// Blog API on Cloudflare Pages Functions + D1.
// Public: read posts, site settings, reviews; post a review; page analytics beacons.
// Readers (any Google account): sign in, save "Try this today" progress.
// Admin (email listed in ADMIN_EMAIL): write/edit posts, drafts, settings, delete reviews, see the dashboard.
import { writeTrySet } from "../../lib/tryai.js";
import {
  json, configured, db, kvGet, kvSet, verifyGoogle, newSession, clearCookie, currentUser, endSession,
  sha256, clean, allPosts, admins, WELCOME,
} from "../../lib/core.js";

const DAY_MS = 864e5;
const TZ = 7 * 3600e3; // days are counted in Vietnam time (UTC+7)
const dayOf = (ms) => new Date(ms + TZ).toISOString().slice(0, 10);
const POST_ID = /^[\w-]{1,60}$/;

// One "Try this today" state per reader and book:
// r = round shown (0 = the list in the post), done = ticked item indexes of that round,
// at = day the round was finished ("" if not yet), past = actions finished in earlier rounds.
function cleanProgress(o) {
  if (Array.isArray(o)) o = { done: o }; // old format: a plain list of ticked indexes
  o = o && typeof o === "object" ? o : {};
  const done = [...new Set((Array.isArray(o.done) ? o.done : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 20))].slice(0, 20);
  return {
    r: Number.isInteger(o.r) && o.r >= 0 && o.r < 1000 ? o.r : 0,
    done,
    at: /^\d{4}-\d{2}-\d{2}$/.test(o.at || "") ? o.at : "",
    past: Number.isInteger(o.past) && o.past >= 0 && o.past < 10000 ? o.past : 0,
  };
}
const score = (p) => p.past + p.done.length;
const rounds0 = (body) => {
  const m = String(body || "").match(/(?:^|\n)## Try this today[^\n]*\n([\s\S]*?)(?=\n## |(?![\s\S]))/);
  return m ? m[1].split("\n").filter((l) => /^[-*]\s/.test(l)).map((l) => l.slice(2)) : [];
};

async function progressOf(env, email) {
  const { results } = await (await db(env)).prepare("SELECT post, items FROM progress WHERE email = ?").bind(email).all();
  const out = {};
  for (const r of results) out[r.post] = cleanProgress(JSON.parse(r.items));
  return out;
}
async function saveProgress(env, email, post, p) {
  await (await db(env))
    .prepare("INSERT INTO progress (email, post, items, updated) VALUES (?, ?, ?, ?) ON CONFLICT(email, post) DO UPDATE SET items = excluded.items, updated = excluded.updated")
    .bind(email, post, JSON.stringify(p), Date.now()).run();
}
const meOut = (u, progress) => ({ user: u ? { email: u.email, name: u.name, picture: u.picture, admin: u.admin } : null, progress: progress || {} });

let SALT = null;
async function visitorId(env, req, day) {
  if (!SALT) {
    SALT = await kvGet(env, "salt");
    if (!SALT) { SALT = crypto.randomUUID(); await kvSet(env, "salt", SALT); }
  }
  const ip = req.headers.get("cf-connecting-ip") || "";
  return (await sha256(ip + "|" + (req.headers.get("user-agent") || "") + "|" + day + "|" + SALT)).slice(0, 16);
}
const deviceOf = (ua) => (/iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "mobile" : "desktop");
const SECS = ["glance", "one", "l1", "l2", "l3", "l4", "l5", "l6", "try", "who", "take", "rel", "reviews"];

export async function onRequest({ request: req, env, params }) {
  const parts = [].concat(params.path || []).map(decodeURIComponent);
  const [res, id, sub] = parts;
  const m = req.method;
  const url = new URL(req.url);
  try {
    // JSON-only writes: a cross-site form can't send these, so the session cookie can't be abused.
    if (m !== "GET" && res !== "t" && !(req.headers.get("content-type") || "").includes("application/json"))
      return json({ error: "json only" }, 415);

    if (res === "config" && m === "GET")
      return json({ clientId: env.GOOGLE_CLIENT_ID || null, amazonTag: env.AMAZON_TAG || null, ready: configured(env) });

    /* ---------- sign-in ---------- */
    if (res === "login" && m === "POST") {
      if (!configured(env)) return json({ error: "not configured" }, 503);
      const b = await req.json().catch(() => ({}));
      const g = await verifyGoogle(env, b.credential);
      if (!g) return json({ error: "expired" }, 401);
      const email = String(g.email).toLowerCase();
      const now = Date.now();
      const d = await db(env);
      await d.prepare("INSERT INTO users (email, name, picture, joined, seen) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET name = excluded.name, picture = excluded.picture, seen = excluded.seen")
        .bind(email, String(g.name || g.given_name || "").slice(0, 80), String(g.picture || "").slice(0, 300), now, now).run();
      // Ticks made before signing in move into the account (the bigger one wins per book).
      const mine = await progressOf(env, email);
      const local = b.progress && typeof b.progress === "object" ? b.progress : {};
      for (const [post, raw] of Object.entries(local).slice(0, 300)) {
        if (!POST_ID.test(post)) continue;
        const p = cleanProgress(raw);
        if (!mine[post] || score(p) > score(mine[post])) { mine[post] = p; await saveProgress(env, email, post, p); }
      }
      const cookie = await newSession(env, email);
      const u = { email, name: g.name || "", picture: g.picture || "", admin: admins(env).includes(email) };
      return json(meOut(u, mine), 200, { "set-cookie": cookie });
    }
    if (res === "logout" && m === "POST") {
      await endSession(env, req);
      return json({ ok: true }, 200, { "set-cookie": clearCookie });
    }

    const user = await currentUser(env, req);

    if (res === "me" && m === "GET") {
      if (!user) return json(meOut(null));
      await (await db(env)).prepare("UPDATE users SET seen = ? WHERE email = ?").bind(Date.now(), user.email).run();
      return json(meOut(user, await progressOf(env, user.email)));
    }
    if (res === "progress" && id && m === "PUT") {
      if (!user) return json({ error: "sign in" }, 401);
      if (!POST_ID.test(id)) return json({ error: "bad id" }, 400);
      const p = cleanProgress(await req.json().catch(() => ({})));
      await saveProgress(env, user.email, id, p);
      return json(p);
    }

    /* ---------- extra "Try this today" sets ---------- */
    // Set n of a post: 0 = the list in the post, 1..k = the post's tryMore, after that = sets written by Claude.
    if (res === "tryset" && id && sub && m === "GET") {
      const n = Number(sub);
      if (!POST_ID.test(id) || !Number.isInteger(n) || n < 1) return json({ error: "bad request" }, 400);
      const p = (await allPosts(env, req, { admin: !!user?.admin })).find((x) => x.id === id);
      if (!p) return json({ error: "not found" }, 404);
      const fixed = Array.isArray(p.tryMore) ? p.tryMore.length : 0;
      if (n <= fixed) return json({ n, items: p.tryMore[n - 1] });
      const d = await db(env);
      const have = await d.prepare("SELECT items FROM trysets WHERE post = ? AND n = ?").bind(id, n).first();
      if (have) return json({ n, items: JSON.parse(have.items) });
      // Writing a new set costs a little money, so only signed-in readers can trigger it,
      // only for the next set in line, and at most 3 times per reader per day.
      if (!env.ANTHROPIC_API_KEY || !user || n > fixed + 200) return json({ error: "none" }, 404);
      const last = await d.prepare("SELECT COALESCE(MAX(n), 0) AS m FROM trysets WHERE post = ?").bind(id).first();
      if (n !== Math.max(last.m, fixed) + 1) return json({ error: "none" }, 404);
      const mine = await d.prepare("SELECT COUNT(*) AS c FROM trysets WHERE by = ? AND made > ?").bind(user.email, Date.now() - DAY_MS).first();
      if (mine.c >= 3) return json({ error: "none" }, 404);
      const { results } = await d.prepare("SELECT items FROM trysets WHERE post = ? ORDER BY n").bind(id).all();
      const earlier = [rounds0(p.body), ...(p.tryMore || []), ...results.map((r) => JSON.parse(r.items))].flat();
      const items = await writeTrySet(env, p, earlier).catch(() => null);
      if (!items) return json({ error: "none" }, 404);
      await d.prepare("INSERT OR IGNORE INTO trysets (post, n, items, made, by) VALUES (?, ?, ?, ?, ?)").bind(id, n, JSON.stringify(items), Date.now(), user.email).run();
      const saved = await d.prepare("SELECT items FROM trysets WHERE post = ? AND n = ?").bind(id, n).first();
      return json({ n, items: JSON.parse(saved.items) });
    }

    /* ---------- analytics beacons ---------- */
    if (res === "t" && m === "POST") {
      if (user?.admin) return new Response(null, { status: 204 }); // the owner's own visits don't count
      const b = JSON.parse((await req.text()).slice(0, 4000) || "{}");
      const now = Date.now(), day = dayOf(now);
      const path = String(b.path || "").slice(0, 120), post = POST_ID.test(b.post || "") ? b.post : "";
      const d = await db(env);
      if (b.k === "v" && /^[a-z0-9]{8,24}$/.test(b.id || "")) {
        let ref = "";
        try { ref = b.ref ? new URL(b.ref).hostname.replace(/^www\./, "") : ""; } catch {}
        if (ref === url.hostname) ref = "";
        await d.prepare("INSERT OR IGNORE INTO views (id, day, ts, vid, path, post, ref, device, country) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(b.id, day, now, await visitorId(env, req, day), path, post, ref.slice(0, 80), deviceOf(req.headers.get("user-agent") || ""), String(req.cf?.country || "").slice(0, 2)).run();
      } else if (b.k === "e" && /^[a-z0-9]{8,24}$/.test(b.id || "")) {
        const secs = Array.isArray(b.secs) ? b.secs.filter((s) => SECS.includes(s)) : [];
        await d.prepare("UPDATE views SET dur = MAX(dur, ?), scroll = MAX(scroll, ?), secs = ? WHERE id = ? AND ts > ?")
          .bind(Math.min(7200, Math.max(0, Math.round(Number(b.dur) || 0))), Math.min(100, Math.max(0, Math.round(Number(b.scroll) || 0))), secs.length ? "," + secs.join(",") + "," : "", b.id, now - DAY_MS).run();
      } else if (b.k === "c") {
        await d.prepare("INSERT INTO clicks (day, ts, path, post, label) VALUES (?, ?, ?, ?, ?)").bind(day, now, path, post, String(b.label || "").slice(0, 60)).run();
      }
      return new Response(null, { status: 204 });
    }

    /* ---------- public reading ---------- */
    if (res === "site" && m === "GET") return json(env.DB ? await kvGet(env, "site") : null);
    if (res === "posts" && m === "GET" && !id) return json(await allPosts(env, req, { admin: !!user?.admin }));

    if (res === "comments" && id) {
      if (!POST_ID.test(id)) return json({ error: "bad id" }, 400);
      const d = await db(env);
      if (m === "GET" && !sub) {
        const { results } = await d.prepare("SELECT id, name, text, rating, date, parent, COALESCE(likes, 0) AS likes, pic FROM comments WHERE post = ? ORDER BY date DESC LIMIT 500").bind(id).all();
        return json(results);
      }
      // a like on one comment: /api/comments/<post>/<comment>  (one per visitor per comment, kept by the browser)
      if (m === "POST" && sub) {
        const ip = (await sha256((req.headers.get("cf-connecting-ip") || "") + (env.GOOGLE_CLIENT_ID || ""))).slice(0, 16);
        const r = await d.prepare("INSERT OR IGNORE INTO likes (k, ts) VALUES (?, ?)").bind(ip + ":" + id + ":" + sub, Date.now()).run();
        if (r.meta?.changes) await d.prepare("UPDATE comments SET likes = COALESCE(likes, 0) + 1 WHERE post = ? AND id = ?").bind(id, sub).run();
        return json({ ok: true });
      }
      if (m === "POST" && !sub) {
        const b = await req.json().catch(() => ({}));
        if (b.website) return json({ ok: true }); // honeypot: quietly ignore bots
        // signed-in readers post under their Google name and photo
        const name = String((user && (user.name || user.email.split("@")[0])) || b.name || "").trim().slice(0, 40);
        const pic = user && /^https:\/\//.test(user.picture) ? user.picture.slice(0, 300) : null;
        const text = String(b.text || "").trim().slice(0, 1500);
        const rating = Math.round(Number(b.rating)) || 0;
        if (!name || text.length < 2 || !(rating >= 0 && rating <= 5)) return json({ error: "invalid" }, 400);
        let parent = null;
        if (b.parent) {
          const p = await d.prepare("SELECT id, parent FROM comments WHERE post = ? AND id = ?").bind(id, String(b.parent)).first();
          if (!p) return json({ error: "invalid" }, 400);
          parent = p.parent || p.id; // replies stay one level deep
        }
        const ip = (await sha256((req.headers.get("cf-connecting-ip") || "") + (env.GOOGLE_CLIENT_ID || ""))).slice(0, 16);
        const recent = await d.prepare("SELECT COUNT(*) n FROM comments WHERE ip = ? AND date > ?").bind(ip, Date.now() - 20000).first();
        if (recent.n) return json({ error: "slow down" }, 429);
        const c = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, text, rating, date: Date.now(), parent, likes: 0, pic };
        await d.prepare("INSERT INTO comments (id, post, name, text, rating, date, ip, parent, pic) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(c.id, id, name, text, rating, c.date, ip, parent, pic).run();
        return json(c);
      }
    }

    /* ---------- email list sign-up ---------- */
    if (res === "subscribe" && m === "POST") {
      const b = await req.json().catch(() => ({}));
      if (b.website) return json({ ok: true }); // honeypot
      const email = String(b.email || "").trim().toLowerCase().slice(0, 120);
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) return json({ error: "invalid" }, 400);
      await (await db(env)).prepare("INSERT OR IGNORE INTO subscribers (email, joined, post, country) VALUES (?, ?, ?, ?)")
        .bind(email, Date.now(), POST_ID.test(b.post || "") ? b.post : "", String(req.cf?.country || "").slice(0, 2)).run();
      return json({ ok: true });
    }

    /* ---------- everything below is for the admin ---------- */
    if (!configured(env)) return json({ error: "not configured" }, 503);
    if (!user) return json({ error: "expired" }, 401);
    if (!user.admin) return json({ error: "forbidden" }, 403);

    if (res === "site" && m === "PUT") {
      const b = await req.json();
      const s = { name: String(b.name || "").slice(0, 120), tag: String(b.tag || "").slice(0, 200), author: String(b.author || "").slice(0, 120) };
      await kvSet(env, "site", s);
      return json(s);
    }
    if (res === "drafts" && m === "GET" && !id) return json(await kvGet(env, "drafts", []));
    if (res === "comments" && id && sub && m === "DELETE") {
      await (await db(env)).prepare("DELETE FROM comments WHERE post = ? AND (id = ? OR parent = ?)").bind(id, sub, sub).run();
      return new Response(null, { status: 204 });
    }
    if ((res === "posts" || res === "drafts") && id) {
      const def = res === "posts" ? [WELCOME] : [];
      const list = await kvGet(env, res, def);
      const rest = list.filter((p) => p.id !== id);
      const hidden = await kvGet(env, "hidden", []);
      if (m === "PUT") {
        const p = clean({ ...(await req.json()), id });
        if (res === "posts" && !p.date) p.date = Date.now();
        await kvSet(env, res, [p, ...rest]);
        if (res === "posts" && hidden.includes(id)) await kvSet(env, "hidden", hidden.filter((h) => h !== id));
        return json(p);
      }
      if (m === "DELETE") {
        await kvSet(env, res, rest);
        if (res === "posts" && !hidden.includes(id)) await kvSet(env, "hidden", [...hidden, id]);
        return new Response(null, { status: 204 });
      }
    }

    if (res === "stats" && m === "GET") return json(await stats(env, Number(url.searchParams.get("days")) || 30));
    if (res === "subscribers" && m === "GET") {
      const { results } = await (await db(env)).prepare("SELECT email, joined, post, country FROM subscribers ORDER BY joined DESC LIMIT 50000").all();
      if (url.searchParams.get("format") !== "csv") return json({ count: results.length });
      const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
      const csv = "email,joined,from_post,country\n" + results.map((r) => [r.email, new Date(r.joined).toISOString().slice(0, 10), r.post, r.country].map(q).join(",")).join("\n");
      return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="5booklessons-subscribers.csv"' } });
    }
    if (res === "readers" && m === "GET") {
      const { results } = await (await db(env)).prepare(
        "SELECT u.email, u.name, u.joined, u.seen, COALESCE(SUM(json_extract(p.items, '$.past') + json_array_length(json_extract(p.items, '$.done'))), 0) AS actions, COUNT(p.post) AS books " +
        "FROM users u LEFT JOIN progress p ON p.email = u.email GROUP BY u.email ORDER BY u.joined DESC LIMIT 5000").all();
      return json(results);
    }
    if (res === "import" && m === "POST") return json(await importOld(env, req, await req.json().catch(() => ({}))));

    return json({ error: "not found" }, 404);
  } catch (e) {
    if (e && e.status === 503) return json({ error: "database not connected" }, 503);
    return json({ error: "server error", detail: String(e && e.message || e).slice(0, 200) }, 500);
  }
}

/* ---------- dashboard numbers ---------- */
async function stats(env, days) {
  days = [7, 30, 90].includes(days) ? days : 30;
  const now = Date.now();
  const from = dayOf(now - (days - 1) * DAY_MS);
  const d = await db(env);
  const q = (sql) => d.prepare(sql).bind(from);
  const secCols = SECS.map((s) => `SUM(instr(secs, ',${s},') > 0) AS ${s}`).join(", ");
  const r = await d.batch([
    q("SELECT COUNT(*) views, COUNT(DISTINCT vid) visitors, AVG(NULLIF(dur, 0)) dur, AVG(NULLIF(scroll, 0)) scroll FROM views WHERE day >= ?"),
    q("SELECT day, COUNT(*) n FROM views WHERE day >= ? GROUP BY day ORDER BY day"),
    q("SELECT path, post, COUNT(*) n, AVG(NULLIF(dur, 0)) dur, AVG(NULLIF(scroll, 0)) scroll FROM views WHERE day >= ? GROUP BY path ORDER BY n DESC LIMIT 25"),
    q("SELECT path, COUNT(*) n FROM clicks WHERE day >= ? AND label = 'amazon-buy' GROUP BY path"),
    q(`SELECT post, COUNT(*) n, ${secCols} FROM views WHERE day >= ? AND post != '' GROUP BY post ORDER BY n DESC LIMIT 40`),
    q("SELECT label, COUNT(*) n FROM clicks WHERE day >= ? GROUP BY label ORDER BY n DESC LIMIT 15"),
    q("SELECT ref, COUNT(*) n FROM views WHERE day >= ? GROUP BY ref ORDER BY n DESC LIMIT 12"),
    q("SELECT device, COUNT(*) n FROM views WHERE day >= ? GROUP BY device ORDER BY n DESC"),
    q("SELECT country, COUNT(*) n FROM views WHERE day >= ? AND country != '' GROUP BY country ORDER BY n DESC LIMIT 12"),
    d.prepare("SELECT COUNT(*) n FROM users"),
    d.prepare("SELECT COUNT(*) n FROM users WHERE joined >= ?").bind(now - days * DAY_MS),
    // keep about 13 months of raw analytics
    d.prepare("DELETE FROM views WHERE day < ?").bind(dayOf(now - 400 * DAY_MS)),
  ]);
  const rows = (i) => r[i].results;
  const amz = Object.fromEntries(rows(3).map((x) => [x.path, x.n]));
  return {
    days, from,
    totals: { ...rows(0)[0], amazon: rows(5).find((x) => x.label === "amazon-buy")?.n || 0, readers: rows(9)[0].n, newReaders: rows(10)[0].n },
    perDay: rows(1),
    pages: rows(2).map((x) => ({ ...x, amazon: amz[x.path] || 0 })),
    sections: rows(4),
    clicks: rows(5),
    refs: rows(6),
    devices: rows(7),
    countries: rows(8),
  };
}

/* ---------- one-time import from the old Netlify site ---------- */
// step "base": own posts, deleted posts, settings, drafts (drafts need the admin's fresh Google token).
// step "comments": reviews for up to 40 post ids per call (the free plan allows 50 outgoing requests per call).
async function importOld(env, req, b) {
  let from;
  try { from = new URL(b.from); } catch { return { error: "bad address" }; }
  if (from.protocol !== "https:") return { error: "bad address" };
  const get = async (path, auth) => {
    const r = await fetch(new URL(path, from), { headers: auth ? { authorization: "Bearer " + auth } : {} });
    if (!r.ok) throw new Error(path + " " + r.status);
    return r.json();
  };
  if (b.step === "comments") {
    const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x) => POST_ID.test(x)).slice(0, 40);
    const d = await db(env);
    let n = 0;
    for (const id of ids) {
      const list = await get("/api/comments/" + encodeURIComponent(id)).catch(() => []);
      if (!list.length) continue;
      await d.batch(list.map((c) => d.prepare("INSERT OR IGNORE INTO comments (id, post, name, text, rating, date, ip) VALUES (?, ?, ?, ?, ?, ?, '')")
        .bind(String(c.id).slice(0, 40), id, String(c.name || "").slice(0, 40), String(c.text || "").slice(0, 1500), Math.min(5, Math.max(1, Math.round(c.rating) || 5)), Number(c.date) || Date.now())));
      n += list.length;
    }
    return { comments: n };
  }
  const [old, site] = await Promise.all([get("/api/posts"), get("/api/site").catch(() => null)]);
  const autoR = await env.ASSETS.fetch(new URL("/books/posts.json", req.url));
  const auto = autoR.ok ? await autoR.json() : [];
  const byId = Object.fromEntries(auto.map((p) => [p.id, p]));
  const same = (a, c) => a.title === c.title && a.body === c.body && (a.genre || "") === (c.genre || "") && JSON.stringify(a.book || null) === JSON.stringify(c.book || null);
  // a post is "own" if it isn't in the repo, or was edited on the site
  const own = old.filter((p) => !byId[p.id] || !same(clean(p), clean(byId[p.id]))).map(clean);
  const oldIds = new Set(old.map((p) => p.id));
  const now = Date.now();
  const hidden = auto.filter((p) => Number(p.date) <= now && !oldIds.has(p.id)).map((p) => p.id);
  const current = await kvGet(env, "posts", null);
  const merged = [...own, ...(current || []).filter((p) => !own.some((o) => o.id === p.id))];
  await kvSet(env, "posts", merged);
  await kvSet(env, "hidden", [...new Set([...(await kvGet(env, "hidden", [])), ...hidden])]);
  if (site) await kvSet(env, "site", site);
  let drafts = null;
  if (b.credential) {
    drafts = await get("/api/drafts", b.credential).catch(() => null);
    if (drafts) {
      const cur = await kvGet(env, "drafts", []);
      await kvSet(env, "drafts", [...drafts.map(clean), ...cur.filter((p) => !drafts.some((x) => x.id === p.id))]);
    }
  }
  return { posts: own.length, hidden: hidden.length, site: !!site, drafts: drafts ? drafts.length : null, ids: old.map((p) => p.id) };
}
