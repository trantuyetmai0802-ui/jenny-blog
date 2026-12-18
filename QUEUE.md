# Monthly queue — instructions for the monthly task

The blog publishes one book summary per day and one "Book of the week" every Monday, but the
writing happens **once a month**: this run fills a queue of future-dated entries. The site hides
any post whose `date` is in the future (and any weekly pick whose `week` is in the future), so each
entry appears automatically on its day. Nothing else needs to run in between.

Use Asia/Saigon time for every date (Python: `zoneinfo.ZoneInfo("Asia/Saigon")`).

## 1. Work out the gap to fill
- `today` = today's date in Asia/Saigon. `horizon` = `today` + 35 days.
- Read `public/books/posts.json`. Convert each post's `date` (ms) to an Asia/Saigon date.
  `start` = the day after the latest post date, or tomorrow if that is earlier.
- If `start` > `horizon`, there is nothing to write for posts — skip to step 3.
- Write at most **40** posts in one run.

## 2. Write one post per day from `start` to `horizon`
For each day, write a post following **AUTOMATION.md steps 2–6** (book choice, Open Library check,
~800-word English summary with 90–120-word lessons and 2 `tryMore` sets with the exact headings, entry shape), with these differences:
- `date` and `updated` = that day at **06:00 Asia/Saigon**, in milliseconds.
- `id` = `book-YYYYMMDD-short-slug` using that day's date.
- Genre balance and "no repeated book" count every post in the file, including the ones you
  just added in this run. Never give two consecutive days the same genre.
- Keep the array sorted newest first (largest `date` first).

**Deploy budget:** every push to `main` is a production deploy on Cloudflare Pages (free plan: 500
builds a month), and a half-written queue should never go live. So do all the writing on a separate branch and update `main` **once**:
- Before writing, create a branch: `git checkout -b queue-YYYYMMDD` (today's date).
- Work in batches of **5 posts**: after each batch, run the validation from AUTOMATION.md step 7,
  commit `Queue: <first date> to <last date>` and push the branch
  (`git push -u origin queue-YYYYMMDD`). Pushing a branch does not deploy production, and it keeps
  your progress safe.
- After step 3 below is also committed on the branch, merge into `main` once:
  `git checkout main && git pull --rebase origin main && git merge --ff-only queue-YYYYMMDD`
  (if fast-forward fails, `git merge queue-YYYYMMDD` and resolve by keeping both sets of entries),
  validate both JSON files again, and push `main` a single time. Then delete the remote branch:
  `git push origin --delete queue-YYYYMMDD`.

## 3. Weekly picks up to the horizon
Read `public/books/weekly.json`. For every **Monday** after the latest `week` already in the file,
up to `horizon`, add one pick following **WEEKLY.md steps 2–6**, with one extra rule: the chosen
book's post `date` must be on or before that Monday, so its summary is already visible that week.
Keep the array sorted newest first. Validate and commit `Weekly picks: <dates>` on the branch,
then do the single merge-and-push to `main` described above.

## 4. Report
Finish with a short report in Vietnamese for the blog owner: how many posts and weekly picks were
queued, the date range covered, and any book that was skipped and why.
