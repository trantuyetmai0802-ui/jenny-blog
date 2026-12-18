# 5 Book Lessons — hướng dẫn cài đặt trên Cloudflare

Trang: https://5booklessons.com (dự án Pages `5booklessons`, D1 `booklessons`; admin: 2 email trong biến ADMIN_EMAIL).

Blog chạy trên **Cloudflare Pages** (trang web + hàm máy chủ) và **Cloudflare D1** (cơ sở dữ liệu
lưu bình luận, độc giả, tiến độ đọc, thống kê). Gói miễn phí của Cloudflare đủ cho blog này.

## Cấu trúc
- `public/` — giao diện (index.html, privacy.html) và `public/books/posts.json` (các bài tóm tắt sách),
  `public/books/weekly.json` (Book of the week).
- `functions/` — máy chủ: `/api/*`, trang `/book/<id>` cho Google đọc, `sitemap.xml`, `robots.txt`.
- `lib/` — mã dùng chung (đăng nhập Google, cơ sở dữ liệu, viết thêm bộ "Try this today" bằng Claude).
- `AUTOMATION.md`, `QUEUE.md`, `WEEKLY.md` — hướng dẫn cho tác vụ viết bài hằng tháng.

Bảng dữ liệu trong D1 **tự tạo** ở lần chạy đầu, không cần chạy lệnh SQL nào.

---

## Bước 1 — Tạo tài khoản Cloudflare
1. Vào https://dash.cloudflare.com/sign-up, đăng ký bằng email và xác nhận email.
2. Đăng nhập. Mọi thao tác bên dưới đều làm trong trang này (dash.cloudflare.com).

## Bước 2 — Tạo cơ sở dữ liệu D1
1. Menu bên trái: **Storage & Databases → D1 SQL Database → Create database**.
2. Đặt tên `booklessons` → **Create**. Không cần tạo bảng.

## Bước 3 — Tạo dự án Pages từ GitHub
1. Menu bên trái: **Compute (Workers & Pages) → Create → Pages → Import an existing Git repository**
   (nếu chỉ thấy nút tạo Worker, chọn thẻ/đường dẫn **Pages** ở cuối trang).
2. **Connect GitHub**, cho phép Cloudflare đọc repository `trantuyetmai0802-ui/jenny-blog`, chọn nó → **Begin setup**.
3. Điền:
   - **Project name**: `5booklessons` (địa chỉ tạm sẽ là `https://5booklessons.pages.dev`)
   - **Production branch**: `main`
   - **Framework preset**: `None`
   - **Build command**: để trống
   - **Build output directory**: `public`
4. **Save and Deploy**. Lần đầu trang có thể báo thiếu cấu hình, làm tiếp Bước 4–6 rồi deploy lại.

> Trước khi đẩy lên `main`, có thể xem thử nhánh `cloudflare`: Cloudflare tự tạo bản xem trước
> ở địa chỉ dạng `https://cloudflare.5booklessons.pages.dev` mỗi khi nhánh này có thay đổi.
> Bản xem trước dùng mục **Preview** của biến và liên kết ở Bước 4–5, nên hãy điền cho cả
> **Production** lẫn **Preview**.

## Bước 4 — Gắn cơ sở dữ liệu vào trang
1. **Workers & Pages → 5booklessons → Settings → Bindings → Add → D1 database**.
2. **Variable name**: `DB` (viết hoa, đúng 2 chữ) — **D1 database**: `booklessons` → **Save**.
3. Làm lại cho môi trường **Preview** nếu muốn dùng bản xem trước.

## Bước 5 — Khai báo các biến
**Settings → Variables and Secrets → Add**, thêm từng dòng (loại *Text*, riêng API key chọn *Secret*):

| Tên biến | Giá trị | Bắt buộc? |
|---|---|---|
| `GOOGLE_CLIENT_ID` | mã ở Bước 6, dạng `…apps.googleusercontent.com` | Có |
| `ADMIN_EMAIL` | email Google của chủ blog (nhiều email thì cách nhau bằng dấu phẩy) | Có |
| `SITE_URL` | địa chỉ chính thức, ví dụ `https://5booklessons.pages.dev` (sau này đổi thành tên miền riêng) | Có |
| `AMAZON_TAG` | `5booklessons-20` | Có |
| `ANTHROPIC_API_KEY` | khoá API Claude (Secret), để viết thêm bộ "Try this today" khi độc giả đã làm hết các bộ có sẵn | Không |
| `GOOGLE_SITE_VERIFICATION` | mã xác minh Google Search Console (phần `content="…"`) | Không |

Sau khi thêm biến: **Deployments → … (bản mới nhất) → Retry deployment** để biến có hiệu lực.

Về `ANTHROPIC_API_KEY`: tạo ở https://console.anthropic.com → **API Keys**, nạp ít tiền vào tài khoản.
Mỗi bộ mới tốn khoảng 1–3 xu USD, được lưu lại và dùng chung cho mọi độc giả; mỗi độc giả tối đa 3 bộ/ngày.
Không có khoá này thì mỗi bài vẫn có 3 bộ viết sẵn (1 trong bài + 2 bộ thêm).

## Bước 6 — Đăng nhập bằng Google
1. Vào https://console.cloud.google.com, tạo (hoặc chọn) một project.
2. **APIs & Services → OAuth consent screen** (hoặc **Google Auth Platform → Branding**): điền tên app
   "5 Book Lessons", email hỗ trợ, đường dẫn Privacy `https://<địa chỉ trang>/privacy`.
   Ở **Audience**, chọn **External** và bấm **Publish app** để mọi người đăng nhập được.
3. **Credentials → Create credentials → OAuth client ID → Web application**.
4. **Authorized JavaScript origins**: thêm từng địa chỉ trang, không có dấu `/` ở cuối:
   - `https://5booklessons.pages.dev`
   - `https://cloudflare.5booklessons.pages.dev` (nếu dùng bản xem trước)
   - tên miền riêng khi có, ví dụ `https://5booklessons.com` và `https://www.5booklessons.com`
   Không cần điền Redirect URI.
5. **Create**, chép **Client ID** vào biến `GOOGLE_CLIENT_ID` ở Bước 5.

## Bước 7 — Chuyển dữ liệu từ Netlify
1. Mở trang mới, đăng nhập bằng email admin, vào **Dashboard**.
2. Mở mục **Move data from the old Netlify site**, giữ địa chỉ `https://5booklessons.netlify.app`, bấm **Import**.
   Làm lại nhiều lần cũng không sao. Nếu đã đăng nhập hơn 1 giờ, đăng nhập lại trước để chép được cả bản nháp.

## Bước 8 — Mua tên miền trên Cloudflare
1. Menu trái: **Domain Registration → Register Domains**, tìm tên (ví dụ `5booklessons.com`), thanh toán.
   Cloudflare bán đúng giá gốc, gia hạn hằng năm, nên bật **Auto-renew**.
2. **Workers & Pages → 5booklessons → Custom domains → Set up a custom domain**, nhập tên miền → **Activate**.
   Làm thêm lần nữa cho `www.` nếu muốn. Chờ vài phút đến vài giờ để chứng chỉ HTTPS sẵn sàng.
3. Cập nhật: biến `SITE_URL` (Bước 5) thành tên miền mới rồi deploy lại; thêm tên miền vào
   **Authorized JavaScript origins** của Google (Bước 6.4).

## Bước 9 — Google Search Console
1. https://search.google.com/search-console → **Add property** → **URL prefix** → nhập địa chỉ trang.
2. Chọn cách **HTML tag**, chép phần `content="…"` vào biến `GOOGLE_SITE_VERIFICATION`, deploy lại, bấm **Verify**.
3. **Sitemaps** → gửi `sitemap.xml`.

## Bước 10 — Đưa lên chính thức
Khi bản xem trước đã ổn, gộp nhánh `cloudflare` vào `main`, rồi trong **Settings → Branch control** đặt lại
**Production branch** là `main` (trong lúc thử nghiệm, Production branch đang tạm là `cloudflare`). Cloudflare tự deploy trang chính thức.
Từ đó mỗi lần tác vụ hằng tháng đẩy bài lên `main`, trang tự cập nhật (gói miễn phí cho 500 lần build/tháng).
Sau khi trang mới chạy tốt, có thể tắt trang Netlify cũ.

---

## Bài viết tự động
- Bài sách nằm trong `public/books/posts.json`. Tác vụ hằng tháng (ngày 20) viết trước bài cho ~5 tuần tới
  theo `QUEUE.md` + `AUTOMATION.md`; bài có ngày trong tương lai sẽ tự hiện đúng ngày.
- Mỗi bài khoảng 800 chữ: 4–6 bài học, mỗi bài học 90–120 chữ, kèm 5 việc "Try this today" và 2 bộ thêm (`tryMore`).
- Kiểm tra nhanh: `python3 -c "import json;json.load(open('public/books/posts.json'))"`.

## Chạy thử trên máy
```
npm install
npx wrangler pages dev public --d1 DB=local-db --binding ADMIN_EMAIL=you@gmail.com GOOGLE_CLIENT_ID=... SITE_URL=http://localhost:8788
```
Mở http://localhost:8788.

## Sự cố thường gặp
- **Nút Sign in không hiện / báo lỗi origin**: địa chỉ trang chưa có trong Authorized JavaScript origins, hoặc sai `GOOGLE_CLIENT_ID`.
- **Trang báo chưa cấu hình**: thiếu `GOOGLE_CLIENT_ID`, `ADMIN_EMAIL` hoặc liên kết `DB`; nhớ deploy lại sau khi sửa.
- **Không vào được Dashboard**: email đăng nhập phải trùng `ADMIN_EMAIL`.
- **Bình luận/tiến độ mất sau khi đổi dự án**: dữ liệu nằm trong D1 `booklessons`; giữ nguyên liên kết `DB`.
