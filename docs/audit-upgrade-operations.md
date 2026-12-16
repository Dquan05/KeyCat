# Vận hành sau khi nâng cấp KeyCat

Áp dụng Prisma migrations trước khi khởi động API mới. Mẫu cấu hình nằm ở [apps/api/.env.example](../apps/api/.env.example).

## Google OAuth

Khai báo `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` và đăng ký đúng `GOOGLE_CALLBACK_URL` trong Google Cloud. URL callback ở cùng origin với web, mặc định là `$WEB_ORIGIN/api/v1/auth/google/callback`.

Đăng nhập Google dùng định danh `sub`. Với tài khoản KeyCat đã xác minh, người dùng đăng nhập KeyCat rồi liên kết Google trong Hồ sơ. Tài khoản Google tạo từ phiên bản cũ chưa có định danh `sub` có thể dùng Quên mật khẩu để lấy lại quyền đăng nhập KeyCat trước khi liên kết. Địa chỉ email bên thứ ba cần xác minh qua KeyCat nếu Google không quản lý địa chỉ đó. [Quy tắc xác minh của Google](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)

## Ảnh Shop và Banner

Nếu không có cấu hình S3, API lưu ảnh mới vào `media-files/` dưới thư mục chạy. Trên Cloudflare R2, đặt `MEDIA_STORAGE=s3`, cấu hình endpoint, bucket, quyền ghi/xóa theo bucket và `S3_PUBLIC_BASE_URL`. Dùng tên miền riêng cho môi trường production. [Cấu hình bucket công khai của R2](https://developers.cloudflare.com/r2/buckets/public-buckets/)

URL `/api/v1/media/<id>.webp` trỏ tới bản ghi trong `media_assets`. Tệp ở ổ đĩa local tiếp tục cần volume chứa tệp khi chuyển sang R2. Đường dẫn upload cũ vẫn được phục vụ từ `uploads/`. Job dọn ảnh chạy mỗi giờ và chỉ xử lý ảnh có quản lý đã quá 7 ngày kể từ lúc tạo, khi không còn tham chiếu từ Shop, Banner hoặc avatar đang đeo.

## Truy vấn và tìm kiếm

Tham số `query` hỗ trợ từ khóa tối đa 100 ký tự ở `GET /lessons`, `GET /templates`, `GET /explore/templates` và `GET /admin/users`. PostgreSQL cần `unaccent` và `pg_trgm`. Bảng xếp hạng Bài học mọi thời gian dùng dữ liệu đã tổng hợp trong `lesson_progress`. Đo p95 với dữ liệu gần production trước khi so với mục tiêu 50 ms.

## Ví Cá và PayOS

- `PAYMENT_MODE=sandbox` bật hai gói mẫu và cho phép người dùng xác nhận đơn mô phỏng trên trang **Nạp Xu Cá**. Chạy Sandbox với cơ sở dữ liệu demo riêng.
- `PAYMENT_MODE=payos` cần HTTPS, bộ khóa PayOS và bản ghi gói thật đang bật (`active=true`, `sandbox=false`) trong `payment_packages`. Giá trị `amount` là số nguyên VND. Khi chưa định giá, giữ gói thật ở trạng thái tắt. Đăng ký `/api/v1/payments/webhooks/payos` trong kênh PayOS. [Tạo liên kết thanh toán và cấu hình webhook](https://payos.vn/docs/api/)
- PayOS chỉ cộng Cá hoặc thời hạn Pro sau khi webhook hợp lệ về chữ ký, mã đơn, số tiền và liên kết thanh toán. Trang **Đơn thanh toán** của Admin hiển thị mã đơn và mã liên kết để đối soát.
- Theo giờ Việt Nam, lần luyện có kết quả hợp lệ đầu tiên trong ngày nhận 2 Cá. Luyện vào các ngày liên tiếp tăng dần đến 7 Cá/ngày. Phá kỷ lục Speed Test trong cùng nhóm so sánh nhận 3 Cá, tối đa một lần/ngày. Admin có thể yêu cầu Pro khi mua vật phẩm bằng Cá. Vật phẩm đã mua vẫn dùng được sau khi Pro hết hạn.

## Gemini và học liệu

Bật `ASSESSMENT_AI_MODE=gemini` cho Member hoặc `ADMIN_AI_MODE=gemini` cho bài thử Admin. Cấu hình model và khóa tương ứng. Mặc định embedding dùng `gemini-embedding-001` với 768 chiều. Chế độ `mock` chạy không cần khóa. [Gemini embeddings](https://ai.google.dev/gemini-api/docs/embeddings) · [JSON có cấu trúc](https://ai.google.dev/gemini-api/docs/structured-output)

Trang **Học liệu AI Coach** dùng để tạo, sửa, ẩn và tạo lại chỉ mục từng tài liệu. Khi PostgreSQL có extension `vector`, AI Coach kết hợp khoảng cách cosine với chủ đề và từ khóa. Khi extension chưa có, API vẫn dùng chủ đề và tìm kiếm văn bản. Sau khi cài pgvector, chạy `CREATE EXTENSION IF NOT EXISTS vector` trên database đích và tạo lại chỉ mục học liệu. [Cài pgvector](https://github.com/pgvector/pgvector)

Gemini nhận số liệu luyện đã tổng hợp và trích đoạn học liệu được chọn. Kết quả hợp lệ được cache tối đa 14 ngày. Khi Gemini lỗi hoặc phản hồi sai schema, API trả lời bằng quy tắc cục bộ. Nút **Tạo bài luyện phím yếu** trong Mẫu của tôi tạo bản nháp riêng từ lịch sử 7 ngày, có phương án sinh bài cục bộ khi Gemini chưa cấu hình hoặc hết quota.
