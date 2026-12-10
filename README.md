# 5lessonbybook — blog tóm tắt sách trên Netlify

## Cấu trúc
- `public/index.html` — toàn bộ giao diện blog (tranh cánh đồng lúa mì, danh sách bài, trang đọc, trình soạn thảo).
- `netlify/functions/api.mjs` — API lưu bài viết, bản nháp và cài đặt vào Netlify Blobs; kiểm tra đăng nhập Google.
- `netlify.toml`, `package.json` — cấu hình build.

Ai cũng đọc được bài đã đăng. Chỉ (các) Gmail bạn khai báo trong `ADMIN_EMAIL` mới viết, sửa, xóa bài và xem bản nháp.

## Bước 1 — Đưa lên Netlify (qua GitHub)
1. Tạo một repository mới trên GitHub và tải toàn bộ thư mục này lên (không cần `node_modules`).
2. Vào https://app.netlify.com → **Add new project** → **Import an existing project** → chọn GitHub → chọn repository → **Deploy**.
3. Ghi lại địa chỉ trang, ví dụ `https://jenny-tran.netlify.app` (có thể đổi tên trong **Project configuration → Change project name**).

> Kéo thả vào Netlify Drop sẽ **không** chạy được phần lưu bài, hãy dùng GitHub (hoặc Netlify CLI).

## Bước 2 — Tạo "Client ID" đăng nhập Google
1. Vào https://console.cloud.google.com → tạo một project mới (tên tùy ý, ví dụ "Jenny Blog").
2. Mở **Google Auth Platform** (hoặc **APIs & Services → OAuth consent screen**) → điền tên ứng dụng và email của bạn → chọn đối tượng **External**.
3. Ở phần **Audience**: hoặc thêm Gmail của bạn vào **Test users**, hoặc bấm **Publish app** (chỉ dùng email/hồ sơ cơ bản nên không cần xét duyệt).
4. Vào **Clients** (hoặc **Credentials → Create credentials → OAuth client ID**) → loại **Web application**.
5. Ở **Authorized JavaScript origins**, thêm đúng địa chỉ trang Netlify, ví dụ `https://jenny-tran.netlify.app` (thêm cả tên miền riêng nếu có). Không cần điền Redirect URI.
6. Bấm **Create** và sao chép **Client ID** (dạng `xxxx.apps.googleusercontent.com`).

## Bước 3 — Khai báo trên Netlify
Vào **Project configuration → Environment variables**, thêm 2 biến:

| Key | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | Client ID vừa sao chép |
| `ADMIN_EMAIL` | Gmail được phép viết bài, ví dụ `jennytran@gmail.com` (nhiều email thì cách nhau bằng dấu phẩy) |

Sau đó vào **Deploys → Trigger deploy → Deploy project**.

## Bước 4 — Viết bài
Mở trang, kéo xuống cuối bấm **Sign in** → **Sign in with Google** → chọn đúng Gmail. Nút **Write** và **Settings** sẽ hiện ra.

Phiên đăng nhập Google kéo dài khoảng 1 giờ. Nếu hết hạn khi đang viết, nội dung vẫn được giữ trong trình duyệt — chỉ cần đăng nhập lại rồi bấm lưu.

## Bài review sách tự động mỗi ngày
- Bài sách nằm trong `public/books/posts.json`. Tác vụ định kỳ của Claude thêm 1 bài mỗi sáng theo hướng dẫn trong `AUTOMATION.md` rồi đẩy lên GitHub; Netlify tự đăng.
- Trên trang, bài sách có ảnh bìa và nút **Get the book on Amazon**. Bạn sửa/xóa bài sách ngay trên blog như bài thường.
- **Amazon affiliate:** khi đã có mã Associates (dạng `tenban-20`), thêm biến `AMAZON_TAG` trong Netlify (Keys and secrets) rồi deploy lại. Mọi nút mua sẽ tự gắn mã, và dòng công bố bắt buộc "As an Amazon Associate I earn from qualifying purchases." tự hiện.

## Cách deploy khác: Netlify CLI
```
npm install
npx netlify-cli login
npx netlify-cli deploy --build --prod
```

## Tên miền riêng
Netlify: **Domain management → Add a domain**. Nhớ thêm tên miền đó vào **Authorized JavaScript origins** ở Google (Bước 2.5).


## Google (SEO)
- Mỗi bài có địa chỉ riêng `/book/<id>`, được máy chủ dựng sẵn tiêu đề, mô tả, ảnh bìa và nội dung (hàm `netlify/functions/pages.mjs`), nên Google đọc được.
- `/sitemap.xml` tự liệt kê mọi bài đã đến ngày đăng; `/robots.txt` trỏ tới sitemap.
- Xác minh với Google Search Console: chọn cách **HTML tag**, chép phần `content="..."` vào biến `GOOGLE_SITE_VERIFICATION` trên Netlify, deploy lại, rồi bấm Verify và gửi sitemap.

## Lưu ý credits Netlify (gói Free)
Mỗi lần đẩy lên nhánh `main` = 1 production deploy = 15 credits; gói Free có 300 credits/tháng (~20 deploy). Tác vụ hằng tháng làm việc trên nhánh riêng và chỉ cập nhật `main` một lần. Hạn chế sửa lẻ tẻ nhiều lần trong tháng.
