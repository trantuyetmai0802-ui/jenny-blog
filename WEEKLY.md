# "Book of the week" — how to write a pick

> The monthly task follows **QUEUE.md**, which uses steps 2–6 below for each future Monday.

Each Monday, add ONE new pick at the **start** of `public/books/weekly.json` and push to `main`.
The home page shows the newest pick in a large yellow band; `#weekly` lists every past pick.

## Steps
1. Read `public/books/weekly.json` (past picks) and `public/books/posts.json` (book summaries).
2. Choose a book that has a summary post in `posts.json` and has **not** been a weekly pick before.
   Prefer a book that fits the moment (season, holidays, new year, back-to-school, summer reading),
   and avoid repeating the genre of last week's pick.
3. Copy the book fields from that post's `book` object (title, author, isbn10, isbn13, cover) and its
   `genre`, and set `postId` to the post's `id`.
4. Write in **English**:
   - `headline`: a short, catchy line (max 60 characters) — not the book title.
   - `pitch`: 110–170 words of Markdown in 2–3 short paragraphs: why this book, why *this week*,
     what the reader will get from it. Persuasive but honest — no invented facts, quotes, reviews
     or sales figures, no fake urgency.
5. `week` is the date of this week's **Monday** in `YYYY-MM-DD` (Asia/Saigon time).
   If an entry for this week already exists, stop without changes.
6. Entry shape:
   ```json
   {"week":"YYYY-MM-DD","postId":"book-…","title":"…","author":"…","isbn10":"…","isbn13":"…",
    "cover":"https://covers.openlibrary.org/…","genre":"…","headline":"…","pitch":"…"}
   ```
7. Validate with `python3 -c "import json;json.load(open('public/books/weekly.json'))"`, commit as
   `Book of the week: <book title>` and push to `main` (if rejected: `git pull --rebase`, push once more).
8. Finish with a two-line report in Vietnamese: the book chosen and the headline.
