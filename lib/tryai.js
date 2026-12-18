// New "Try this today" sets, written by Claude when a reader has finished every set the post already has.
// Needs the ANTHROPIC_API_KEY variable. Each set is stored in D1 and shared by every reader of that book.
// Calls the Messages API with fetch, so Cloudflare Pages needs no npm install or build step.

const SCHEMA = {
  type: "object",
  properties: {
    actions: {
      type: "array",
      items: { type: "string" },
      description: "Exactly 5 actions",
    },
  },
  required: ["actions"],
  additionalProperties: false,
};

const SYSTEM = `You write the "Try this today" box for a book-summary blog.
Each action is one line of Markdown: a short bold imperative (2-6 words, ending with a full stop inside the bold), then one practical sentence.
Example: **Plan your day in blocks.** Give every hour of tomorrow's workday a clear purpose before you start.
Rules: exactly 5 actions; each doable today in under 30 minutes by an ordinary reader; based on the ideas in the summary; in English;
clearly different from every earlier action listed; no links, no statistics, no quotes, no medical or financial advice beyond what the summary says.`;

export async function writeTrySet(env, post, earlier) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "server-side-fallback-2026-07-01",
    },
    body: JSON.stringify({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: "user",
        content: `Book: ${post.book ? `${post.book.title} by ${post.book.author}` : post.title}\n\nSummary:\n${post.body.slice(0, 12000)}\n\nEarlier actions (do not repeat or reword these):\n${earlier.map((a) => "- " + a).join("\n")}\n\nWrite 5 new actions.`,
      }],
    }),
  });
  if (!r.ok) return null;
  const response = await r.json();
  if (response.stop_reason === "refusal") return null;
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const out = JSON.parse(text);
  const actions = (Array.isArray(out.actions) ? out.actions : [])
    .map((s) => String(s).replace(/\s+/g, " ").trim().slice(0, 300))
    .filter((s) => /^\*\*[^*]{2,80}\*\*\s+\S/.test(s))
    .slice(0, 5);
  return actions.length >= 4 ? actions : null;
}
