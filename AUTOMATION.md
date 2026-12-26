# Book summary posts — how to write one

> The monthly task follows **QUEUE.md**, which uses steps 2–7 below for each queued post and sets
> the dates. The steps also work for adding a single post by hand.

Each run adds ONE new book-summary post to `public/books/posts.json` and pushes it to `main`.
Cloudflare Pages redeploys automatically and the site shows the new post at the top.

## Goal of each post
Give readers the core ideas and practical lessons of one real, well-known book in a few minutes,
so they understand why it matters and want to read the whole thing (the site shows an
"Get the book on Amazon" button and the cover automatically — do not put links in the body).

## Steps
1. Read `public/books/posts.json`. Collect every `book.title` already published. Never repeat a book.
2. Choose a widely read **non-fiction** book you know thoroughly and accurately. Pick its `genre`
   from this fixed list (the site shows one tab per genre):
   `self-improvement`, `productivity`, `psychology`, `business`, `money`, `communication`,
   `science`, `history-biography`, `health`.
   Count the genres already in posts.json and prefer the genre with the fewest posts, and never
   use the same genre as the newest post. Prefer classics and long-running bestsellers. Skip any
   book whose content you are not confident about.
3. Verify the book exists and get its cover. Use WebFetch on
   `https://openlibrary.org/isbn/<ISBN>.json` (try the ISBN-10 first, then ISBN-13 of a common
   English print edition). The `title` must match the book. Take `isbn_10`, `isbn_13` and the first
   positive number in `covers`.
   - cover = `https://covers.openlibrary.org/b/id/<cover id>-L.jpg`
   - if there is no cover id: `https://covers.openlibrary.org/b/isbn/<isbn13>-L.jpg`
   - if the ISBN can't be verified after 3 tries, choose a different book.
   - if Open Library has no cover at all (new books): save one as `public/books/covers/<slug>.jpg` and use `/books/covers/<slug>.jpg`.
   (Do not use openlibrary.org/search.json — it is blocked for automated fetches.)
4. Write the post in **English**, about **800 words (720–900)**, Markdown, with exactly this shape
   (the site turns these headings into styled cards, so keep the wording of the headings):
   - 1 short hook paragraph (the problem the book solves)
   - `## The book in one sentence`
   - 4–6 sections `## Lesson N: <idea>` numbered 1, 2, 3… — each is **one paragraph of 90–120
     words**: explain the idea as the author presents it (the reasoning, a key example or term
     from the book if you are sure of it), then say how a reader can apply it in everyday life.
   - `## Try this today` — 5 bullets, each starting with a **bold action** followed by a few words
     (one line each, things a reader can do today)
   - `## Who should read it`
   - `## The takeaway` — why the full book is worth reading
   - optionally end with one `> ` line nudging the reader to the full book
   Supported Markdown: `##`, `###`, `**bold**`, `*italic*`, `- lists`, `1. lists`, `> quote`, `---`.
   Also write **`tryMore`**: exactly **2 extra sets of 5 actions** in the same style as
   "Try this today" (`**Bold action** rest of the line`), all different from each other and from
   the bullets in the body. The site shows set 2 the day after a reader ticks every item of set 1,
   and so on; after these sets run out the server asks Claude for more.
5. Writing rules:
   - Use your own words. Never copy passages from the book. At most one direct quote, under
     15 words — or none.
   - Do not invent statistics, studies, quotes or anecdotes. If unsure of a detail, leave it out.
   - Persuasive but honest: no fake urgency, no claims of personal reading experience.
   - Title format: `<Book title>: <N> Lessons on <benefit>` (or a similar clear, specific promise).
6. Add the entry at the **start** of the JSON array:
   ```json
   {
     "id": "book-YYYYMMDD-short-slug",
     "title": "…",
     "tags": ["books", "<topic>", "<topic>"],
     "color": "<one of #3d5a95 #d1a948 #5b7458 #b8553f #c98a4b>",
     "genre": "<one value from the list in step 2>",
     "date": <current time in milliseconds since epoch>,
     "updated": <same>,
     "body": "<markdown>",
     "tryMore": [["**…** …", "…", "…", "…", "…"], ["**…** …", "…", "…", "…", "…"]],
     "book": { "title": "…", "author": "…", "isbn10": "…", "isbn13": "…", "cover": "https://covers.openlibrary.org/…" }
   }
   ```
   `id` uses lowercase letters, digits and hyphens only, max 60 characters, and must be unique.
   Tags are 2–4 lowercase words; always include `books`.
   Optional `"fame": <n>`: only for a world-famous bestseller, put it at the right place in the
   home page's "most famous first" order (1 = most famous); shift the `fame` of the books after it by +1.
   Leave it out for other books (they are listed after the ranked ones, newest first).
7. Validate:
   ```
   python3 -c "import json;d=json.load(open('public/books/posts.json'));assert len({p['id'] for p in d})==len(d);bad=[p['id'] for p in d if len(p.get('tryMore',[]))!=2 or any(len(s)!=5 for s in p['tryMore']) or len(p['body'].split())<700];assert not bad,bad"
   ```
8. Commit with message `Daily book: <book title>` and push to `main`. If the push is rejected,
   `git pull --rebase` and push again once.
9. Finish with a two-line report: the book chosen and the post title.
