# KeyCat decision log

Ngày lập: 15/11/2026. Trạng thái `APPROVED` chỉ áp dụng khi người yêu cầu đã xác nhận rõ; `PENDING` không phải một giá trị mặc định kỹ thuật. Các quyết định D-xx lấy từ [PRD §10](./requirements.md), A-xx từ [Architecture §10](./architecture.md).

| ID | Status | Owner | Date | Rationale / evidence | Affected tasks |
|---|---|---|---|---|---|
| A-01 | APPROVED | Người yêu cầu | 15/11/2026 | Đã duyệt kế hoạch nền tảng React/Vite, NestJS, Prisma/PostgreSQL và pnpm trong hội thoại; stack đã được triển khai. | SET-01, SET-03, DB-01 |
| A-02 | DEFERRED (hosting) | Người yêu cầu | 10/12/2026 | Ưu tiên hoàn thiện và kiểm thử cục bộ. Supabase managed PostgreSQL vẫn là lựa chọn đã xác nhận. Chọn hosting, domain, email production và reverse proxy khi bắt đầu triển khai. | DEP-01, QA-02 (kiểm tra trên môi trường triển khai) |
| A-03 | APPROVED | Người yêu cầu | 16/11/2026 | Argon2id; access JWT 15 phút trong bộ nhớ; refresh opaque cookie HttpOnly/SameSite=Lax/Secure khi HTTPS, xoay mỗi lần dùng; SMTP adapter. Không bật Google OAuth. | AUTH-01, AUTH-02, AUTH-03, AUTH-04 |
| A-04 | APPROVED (leaderboard) | Người yêu cầu | 10/12/2026 | Tính xếp hạng bằng PostgreSQL. Đo truy vấn trên dữ liệu đại diện, dùng kế hoạch thực thi để quyết định chỉ mục và tối ưu phân trang. Object storage được dời cùng upload. | COMM-05, FE-04, QA-04 |
| A-05 | APPROVED | Người yêu cầu | 08/12/2026 | MVP có Speed Test TIME/WORDS chính thức của KeyCat. `GAME_CONTENT` là biến thể nội dung của Speed Test. Member nhập 20–5.000 ký tự US-QWERTY in được và chọn preset đã duyệt theo D-02. Phiên luyện giữ thứ tự nội dung, cho phép từ lặp và từ chối mẫu có ít từ hơn preset WORDS. Bảng thành tích chỉ tính lượt chơi cấu hình chính thức của KeyCat. Màn hình chơi hiển thị thành tích cá nhân tốt nhất theo cấu hình hoặc phiên bản mẫu tương ứng. | COMM-01, COMM-02, COMM-05 |
| D-01 | APPROVED | Người yêu cầu | 16/11/2026 | Score Lesson = round(100 × min(WPM/goalWpm,1.5) × firstTryAccuracy/100), tối đa 150; 5 sao theo hoàn thành, accuracy 90/95%, WPM 80/100% goal; passed theo minAccuracy và minPassWpm; scoringVersion lesson-v1. | DB-02, CORE-04, QA-01 |
| D-02 | APPROVED | Người yêu cầu | 16/11/2026 | TIME 60/120 giây; WORDS 25/50/100 từ. Chỉ ranked khi hoàn tất preset và không mất focus. Chỉ so cùng mode, preset, punctuation/numbers và word pool version. | CORE-06, COMM-05 |
| D-03 | APPROVED | Người yêu cầu | 10/12/2026 | Xem quy tắc kỳ, đồng hạng, hạng cá nhân, điều kiện hiển thị và cách tính lượt từ phiên bản cũ bên dưới. | COMM-05, FE-04 |
| D-04 | APPROVED | Người yêu cầu | 16/11/2026 | Seed 6 bài KeyCat tự tạo, 2 mỗi Home/Top/Bottom, 20–240 ký tự/bài, license CC0-1.0; mỗi bài mẫu goalWpm 20, minAccuracy 90%, minPassWpm 16; Template TEXT 20–5000 ký tự in được trên US-QWERTY. | DB-03, COMM-01 |
| D-05 | APPROVED | Người yêu cầu | 16/11/2026 | Attempt TTL 30 phút; retry cùng payload/key trước expiresAt; event log tối đa 10.000 events hoặc 256 KiB; không lưu raw proof sau replay; partial snapshot tối đa 30 ngày; mất focus không đủ điều kiện rank. | DB-02, CORE-03, CORE-05 |
| D-06 | APPROVED | Người yêu cầu | 08/12/2026 | Guest xem danh sách, metadata Explore và bảng xếp hạng công khai. Cần đăng nhập để xem nội dung luyện hoặc báo cáo mẫu. Bắt đầu phiên luyện vẫn cần tài khoản ACTIVE đã xác minh email. | COMM-04, COMM-05, FE-04 |
| D-07 | APPROVED | Người yêu cầu | 08/12/2026 | Khi tác giả sửa hoặc gửi bản mới, giữ phiên bản đã duyệt đang công khai. Khi Admin phê duyệt bản mới, chuyển con trỏ công khai sang đúng phiên bản được duyệt. Từ chối bản mới giữ nguyên bản công khai cũ. | COMM-03, COMM-04 |
| D-08 | APPROVED (Auth, avatar có sẵn, giới hạn gửi duyệt) | Người yêu cầu | 16/11/2026; 20/11/2026; 10/12/2026 | Password 15–128 ký tự; verify 24h, reset 30 phút, access 15 phút, refresh tối đa 7 ngày/idle 24h; login 10 lần/15 phút, resend/forgot 3 lần/giờ theo email+IP. Member chọn ảnh đại diện từ bộ ảnh có sẵn. Admin quản lý metadata banner. Upload ảnh được dời. Quota và thời gian chờ gửi duyệt được ghi bên dưới. | AUTH-01, AUTH-02, AUTH-04, FE-03, COMM-02, COMM-03, ADMIN-02 |
| D-09 | APPROVED | Người yêu cầu | 10/12/2026 | Máy văn phòng Windows 11 với Chrome. Mốc 30 FPS khi gõ, hướng tới 60 FPS nếu ổn định. p95 API đọc dưới 500 ms ở tải chuẩn 50 người dùng đồng thời. Đo tải đỉnh 90 trong cùng một lượt benchmark. Hỏi lại người yêu cầu trước mọi lần chạy tải tiếp theo. | QA-04 |
| D-10 | APPROVED | Người yêu cầu | 10/12/2026 | Ưu tiên luyện gõ, Speed Test và mẫu văn bản. Dời tạo mới `GAME_CONTENT`, giữ dữ liệu đã có. Bản đầu có đúng một bài test đầu vào cố định, tự chọn. Lưu lần gần nhất và lần tốt nhất. Gemini thuộc đợt sau. | DB-03, COMM-02, FE-04, DEP-02 |
| D-11 | APPROVED (tên hiển thị và nguồn asset) | Người yêu cầu | 10/12/2026 | Tên hiển thị chính thức là `ketycat`. Logo và ảnh tham chiếu nằm trong `.agents/references/UI/assets`. Domain thuộc A-02 khi người yêu cầu mở lại triển khai công khai. | SET-02, DEP-02, DEP-03 |

## Mở rộng học liệu mẫu cho Ví Cá

D-04 có thêm ba bài ôn tập CC0-1.0 trong chương Mixed Rows của khóa US QWERTY Foundations. Sáu bài ban đầu giữ thứ tự 1–6, chủ đề ôn tập lần lượt là phối hợp các hàng chữ, dùng Shift và gõ dấu câu ở vị trí 7–9. Cả chín bài dùng ngưỡng 20 WPM mục tiêu, 90% chính xác và 16 WPM tối thiểu để đạt. Lần đầu đạt cả chín bài cấp tổng cộng 90 Cá.

## Chi tiết đã xác nhận ngày 10/12/2026

### D-03 — Bảng xếp hạng

- Có Mọi thời điểm, Tuần và Tháng. Mặc định mở Mọi thời điểm. Tuần bắt đầu 00:00 thứ Hai và tháng bắt đầu 00:00 ngày 1 theo `Asia/Ho_Chi_Minh`.
- Lessons dùng tổng điểm tốt nhất theo từng Lesson trong kỳ. Khi bằng điểm, ưu tiên tổng sao cao hơn, rồi tổng thời gian của các kết quả được tính thấp hơn.
- Speed Test dùng Effective WPM cao nhất trong nhóm cấu hình tương thích theo D-02. Khi bằng WPM, ưu tiên độ chính xác lần gõ đầu cao hơn, rồi thời điểm đạt kết quả sớm hơn.
- Contributors dùng số người chơi riêng biệt đủ điều kiện đã hoàn tất mẫu công khai của tác giả. Khi bằng nhau, ưu tiên tác giả có nhiều mẫu công khai hơn.
- Nếu toàn bộ tiêu chí của bảng vẫn bằng nhau, người chơi đồng hạng. ID chỉ ổn định thứ tự hiển thị. Member thấy hạng cá nhân theo bộ lọc hiện tại kể cả ngoài trang đang xem. Thành viên chưa có kết quả đủ điều kiện thấy “Chưa có hạng”.
- Khi bài học bị gỡ, mẫu bị ẩn hoặc tài khoản bị đình chỉ, thành tích liên quan tạm rời bảng công khai. Lịch sử được giữ theo chính sách tài khoản và quyền xem bên dưới.
- Khi một mẫu vẫn công khai và chuyển con trỏ sang phiên bản mới đã duyệt, Contributors tiếp tục tính lượt hoàn tất hợp lệ từ phiên bản cũ. Mẫu bị ẩn tạm rời bảng cùng các lượt đã ghi nhận.

### Quyền xem khi gỡ tài khoản

- Member gửi yêu cầu gỡ tài khoản để Admin xử lý. Admin có quyền trực tiếp ẩn hoặc xóa mềm. Xóa mềm có thể khôi phục. Kết quả và nhật ký của tài khoản đang ẩn được giữ lại, chỉ Admin có quyền xem. Đặc tả quyền khôi phục, xử lý mẫu public liên quan và thời hạn lưu dữ liệu được ghi trong spec phát hành.
- Member muốn ẩn mẫu đã công khai phải gửi yêu cầu để Admin duyệt. Admin có quyền trực tiếp ẩn mẫu trong phạm vi kiểm duyệt.

### A-02 và D-09 — Điều kiện phát hành

- Hiện tại chỉ hoàn thiện và kiểm thử cục bộ. Domain và hosting được mở lại khi người yêu cầu yêu cầu triển khai.
- Đo lường lại ở mốc trước phát hành. Lượt D-09 cục bộ đầu tiên đã hoàn thành. Mọi lượt chạy tải tiếp theo cần xác nhận riêng trước khi bắt đầu.

### D-08 — Gửi duyệt mẫu

- Tối đa 5 mẫu khác nhau mỗi ngày theo `Asia/Ho_Chi_Minh`, tối đa 3 lượt gửi mỗi mẫu trong 24 giờ và chờ 6 giờ từ lúc bị từ chối. Gửi lại cùng yêu cầu đang chờ trả về yêu cầu cũ và giữ nguyên quota.
- Lượt gửi lại tạo hồ sơ đang chờ mới. Phiên bản nội dung, quyết định từ chối và audit cũ được giữ để truy vết. Phiên bản công khai áp dụng theo D-07.

### D-10 — Một bài kiểm tra trình độ cố định

- Member tự chọn làm bài test đầu vào. Các lượt trong cùng phiên bản dùng cùng đoạn văn. Các Lesson đã xuất bản vẫn chọn tự do. Server xác minh kết quả và lưu vào hồ sơ riêng, ngoài bảng xếp hạng và tiến độ Lesson.
- Mỗi tài khoản giữ tối đa hai bản tổng hợp, gồm kết quả gần nhất và kết quả tốt nhất của cùng phiên bản bài test và quy tắc chấm điểm. Nếu hai kết quả trùng nhau, lưu một bản. Bản tốt nhất ưu tiên Effective WPM, sau đó độ chính xác lần gõ đầu và lần đạt sớm hơn. Đổi phiên bản bài test bắt đầu mốc so sánh mới.
- Dữ liệu tổng hợp gồm phiên bản bài test, phiên bản chấm điểm, thời điểm hoàn tất, Effective WPM, độ chính xác lần gõ đầu, thời lượng, số ký tự đúng và thống kê lỗi theo phím khi đủ mẫu. Chỉ cập nhật sau lượt hoàn thành được xác minh. Proof gõ phím tuân theo D-05 và không được sao chép vào hồ sơ bài test.
- Tích hợp Gemini sau khi duyệt phạm vi. Đầu vào đề xuất là các chỉ số tổng hợp được cho phép. Email, ID tài khoản và sự kiện gõ thô nằm ngoài đầu vào này. [Spec tích hợp AI và quyền](./assessment-ai-spec.md)
- Phạm vi AI đầu tiên cho Member là nhận xét cơ bản trên kết quả bài test của chính mình. Admin quản lý vận hành AI. Tạo mẫu bằng AI thuộc đợt sau.
- Cấu hình Gemini tách key Member và Admin. Backend chọn key theo tác vụ đã được phân quyền. Chế độ local mock dùng được khi chưa có key.

## Gate enforcement

- Task có gate `PENDING` không được chuyển `IN_PROGRESS` hoặc `DONE` chỉ nhờ decision log này.
- SET-01 được phép hoàn tất theo A-01. SET-02/03/04 không có decision gate bổ sung.
- DB-02 có D-01 và D-05. DB-03 có D-04 đã duyệt ngày 16/11/2026. Các task Auth có A-03 và phần D-08 về Auth đã duyệt. ADMIN-02 tiếp tục dùng metadata. Ảnh đại diện chọn từ bộ ảnh có sẵn theo D-08.
- COMM-01 dùng giới hạn của A-05 cho `GAME_CONTENT` và D-04 cho `TEXT`. Bản đầu dời tạo mới `GAME_CONTENT` theo D-10. Luồng gửi duyệt áp dụng quota và thời gian chờ theo D-08.
- Khi có quyết định mới, ghi ngày, rationale, affected tasks, rồi cập nhật PRD/API/architecture nếu contract thay đổi.
