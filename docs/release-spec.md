# ketycat — Spec hoàn thiện bản portfolio

**Ngày cập nhật** · 10/12/2026  
**Mốc hiện tại** · Có bản chạy và bằng chứng kiểm thử cục bộ. Chuẩn bị chốt phạm vi demo và các hạng mục phát hành.

[Kế hoạch làm mới giao diện local](./local-ui-spec.md)

Tên hiển thị đã duyệt là **ketycat**. Phạm vi bản đầu ưu tiên Lesson, Speed Test chính thức, một bài kiểm tra đầu vào cố định tự chọn, tiến độ cá nhân và mẫu văn bản có kiểm duyệt. Bài đầu vào đo trình độ độc lập với quyền chọn Lesson. Học liệu ban đầu gồm sáu bài mẫu đã duyệt và một đoạn kiểm tra đầu vào. Người yêu cầu hoặc Admin có thể bổ sung học liệu sau. [Yêu cầu sản phẩm](./requirements.md) · [Quyết định đã duyệt](./decision-log.md)

## 1. Hạng mục đã triển khai và có bằng chứng

| Hạng mục | Kết quả và bằng chứng |
|---|---|
| Nền tảng và tài khoản | Web React/Vite, API NestJS, PostgreSQL/Prisma và các migration. Có đăng ký, xác minh email, phiên đăng nhập, đổi và đặt lại mật khẩu. Chrome với Mailpit cục bộ đã đi qua đăng ký, xác minh và đăng nhập. [Backlog nền tảng](./tasks.md#auth-01--đăng-ký--email-verification) · [QA-03](./tasks.md#qa-03--e2e-full-journeys-và-ux-states) |
| Luyện gõ và tiến độ | Lesson đã xuất bản được chọn tự do. Server phát lại bằng chứng gõ để xác minh kết quả. Speed Test có TIME và WORDS. Dashboard, lịch sử và kết quả dùng API. PostgreSQL kiểm hai chế độ Speed và gửi lại Finish. Chrome chạy nghiệp vụ Lesson và Speed WORDS. [Các task CORE](./tasks.md#core-01--catalog-coursesectionlesson-api) · [QA-03](./tasks.md#qa-03--e2e-full-journeys-và-ux-states) |
| Bài đầu vào D-10 | Một đề cố định tự chọn. Hồ sơ riêng giữ lần gần nhất và lần tốt nhất cùng phiên bản, lưu một bản nếu hai mốc trùng nhau. Có kiểm thử quyền chủ tài khoản, phiên hết hạn, đổi phiên bản và quay về trang kết quả. [CORE-08](./tasks.md#core-08--một-bài-kiểm-tra-trình-độ-đầu-vào-theo-d-10) |
| Mẫu, cộng đồng và Admin | Có mẫu văn bản, theo dõi đúng phiên bản khi gửi duyệt, quota gửi, Explore, báo cáo và quản lý nội dung. Admin có thao tác đình chỉ/khôi phục tài khoản và audit. Chrome xác nhận Member gửi mẫu, Admin duyệt và Guest xem metadata. [COMM-01–04](./tasks.md#comm-01--schema-và-api-templates-private) · [ADMIN-01–02](./tasks.md#admin-01--admin-quản-lý-giáo-trình-và-speed-config) |
| Bảng xếp hạng | Lessons, Speed Test và Contributors truy vấn PostgreSQL. Games hiển thị trạng thái sắp ra mắt. Fixture kiểm tra đồng hạng, hạng cá nhân, phân trang, nhóm Speed và phiên bản mẫu cũ. [COMM-05](./tasks.md#comm-05--4-leaderboard-chính-sách-sql-riêng) · [API xếp hạng](./api-spec.md#6-leaderboards--fr-08) |
| QA cục bộ | 17 bài API với PostgreSQL kiểm tra quyền, cookie phiên, trạng thái yêu cầu, duyệt đồng thời và xóa mềm. Luồng Chrome tích hợp với Mailpit kiểm tra từ đăng ký đến duyệt ẩn mẫu, gỡ và khôi phục tài khoản, và giữ avatar sau đăng nhập lại. [QA-02](./tasks.md#qa-02--security--privacy-hardening) · [QA-03](./tasks.md#qa-03--e2e-full-journeys-và-ux-states) |
| Hiệu năng D-09 | Lượt benchmark đã duyệt đã chạy một lần trên máy cục bộ. Chrome đo 56,2 FPS, đạt mốc 30 FPS. p95 API đọc là 24,6 ms ở tải chuẩn 50 người dùng và 24,8 ms ở tải đỉnh 90 người dùng, với 0 lỗi trên 1.669 yêu cầu. Kết quả áp dụng cho cấu hình, dữ liệu và snapshot đã đo trước các thay đổi QA-02. [QA-04](./tasks.md#qa-04--performance-probe-bug-bash-và-freeze) |

Các hạng mục có bằng chứng cục bộ vẫn theo trạng thái nghiệm thu trong [backlog](./tasks.md#2-definition-of-done-áp-dụng-cho-mọi-task). CI đã có workflow. Chưa có bằng chứng một lần chạy CI cho toàn bộ thay đổi đang nằm trong workspace. Hosting, SMTP production và kiểm thử HTTPS qua reverse proxy đang dời theo A-02.

## 2. Kế hoạch tiếp theo

| Thứ tự | Hạng mục và phạm vi | Điều kiện nghiệm thu | Quyết định hoặc đầu vào |
|---|---|---|---|
| 1 | **Đồng bộ bản đầu theo D-10.** Web tạo mới mẫu văn bản. API chặn tạo mới và nhân bản `GAME_CONTENT`. Giữ dữ liệu, phiên đã ghi nhận và khả năng truy cập các mẫu cũ theo quyền hiện hành. | Kiểm thử PostgreSQL xác nhận tạo mẫu mới bị chặn và mẫu game đã lưu vẫn chạy TIME/WORDS. Luồng Web tạo mẫu văn bản dùng cùng API. | Đã triển khai theo D-10. [Web tạo mẫu](../apps/web/src/templates/TemplatesPages.tsx) · [API tạo/nhân bản mẫu](../apps/api/src/templates/templates.service.ts) |
| 2 | **Khép vòng QA và chuẩn bị demo cục bộ.** Đối chiếu FR-01–FR-10 với test, cập nhật phần mô tả trạng thái trong backlog, kiểm tra setup sạch và chuẩn bị README, kịch bản demo, ảnh minh họa từ fixture. Đối chiếu lệnh QA-01 với test runner Node đang dùng. | Mỗi luồng chính có bằng chứng hoặc mục còn mở. Hướng dẫn local chạy trên dữ liệu test sạch. Lỗi mức nghiêm trọng được xử lý trước khi gắn nhãn sẵn sàng phát hành. | Có thể tiếp tục cục bộ. Đồng bộ chênh lệch ở bảng chỉ mục `COMM-05` và `FE-04` với chi tiết task. CI từ xa cần phạm vi thao tác Git đã được duyệt. [QA-01](./tasks.md#qa-01--unit--integration-regression-toàn-bộ-core) · [DEP-03–04](./tasks.md#dep-03--readme-portfolio-case-study-và-bằng-chứng) |
| 3 | **Thương hiệu và hồ sơ.** Tên `ketycat`, logo tròn và bộ chọn avatar theo D-08 đã có trên bản local. | Avatar chọn giữa mặc định, mascot, mèo ngắm trăng và logo. API chỉ nhận ảnh từ danh sách có sẵn. | Hình dùng lại từ tài sản đã có trong dự án. [D-08 và D-11](./decision-log.md) · [Hồ sơ Web](../apps/web/src/profile/ProfilePage.tsx) |
| 4 | **Ẩn tài khoản và mẫu public.** Đã có yêu cầu của Member, hàng đợi quyết định Admin, xóa mềm trực tiếp, xem kết quả và nhật ký, và khôi phục. | Yêu cầu chờ duyệt giữ trạng thái hiển thị. Duyệt ẩn mẫu gắn đúng phiên bản. Xóa mềm thu hồi phiên và giới hạn kết quả, nhật ký cho Admin. Khôi phục dùng trạng thái trước khi ẩn và yêu cầu đăng nhập mới. | Triển khai local. Thời hạn lưu dữ liệu thuộc bước vận hành công khai. [API kiểm duyệt](./api-spec.md#yêu-cầu-ẩn-mẫu-và-tài-khoản) |
| 5 | **Staging và phát hành công khai.** Khi A-02 được mở lại, chốt Web/API hosting, domain, SMTP production, proxy, cấu hình cookie, backup và rollback. Thực hiện staging trước, sau đó nghiệm thu bản public. | Smoke test bằng HTTPS trên đúng domain. Xác minh mail và cookie, migration, khôi phục và phương án rollback. Checklist phát hành chỉ ghi nhận những tính năng đã xác minh. | Cần quyết định mở lại hosting và quyền thao tác môi trường đích. [DEP-01–02](./tasks.md#dep-01--triển-khai-staging-và-migration-an-toàn) · [Kiến trúc triển khai](./architecture.md#9-deployment-ops-và-rollback) |

## 3. Câu hỏi cần người yêu cầu xác nhận

Với luồng xóa mềm, đề xuất mỗi tài khoản hoặc mẫu có tối đa một yêu cầu đang chờ. Member xem trạng thái yêu cầu của mình. Quyết định Admin cập nhật trạng thái, quyền truy cập và audit trong cùng giao dịch. Yêu cầu ẩn mẫu gắn phiên bản public đang được xem xét để Admin thấy nếu nội dung đã thay đổi.

**Quyền đề xuất.** Member gửi yêu cầu của mình và có thể rút yêu cầu đang chờ. Sau khi tài khoản bị ẩn, Member liên hệ quản trị để xin khôi phục. Admin đang hoạt động duyệt, từ chối, ẩn trực tiếp hoặc khôi phục tài khoản, có lý do và audit. Nếu đối tượng là Admin, một Admin đang hoạt động khác thực hiện. Bảo vệ tài khoản Admin cuối cùng. Khôi phục đưa tài khoản về trạng thái trước khi ẩn, kể cả trạng thái đình chỉ nếu đã bị đình chỉ, và thu hồi hiệu lực của phiên cũ.

**Mẫu công khai liên quan.** Đề xuất khi Admin ẩn tài khoản, Explore và bảng xếp hạng tạm loại nội dung và thành tích thuộc tài khoản đó. Quyết định kiểm duyệt của từng mẫu vẫn được giữ. Khi khôi phục, chỉ hiển thị lại đúng phiên bản vẫn có phê duyệt và quyền công khai. Mẫu đã bị Admin ẩn bằng quyết định riêng vẫn theo quyết định đó. Yêu cầu ẩn một mẫu public có thể duyệt độc lập với yêu cầu ẩn tài khoản.

| Khi cần hỏi | Câu hỏi | Phương án đề xuất |
|---|---|---|
| Trước vận hành công khai | Thời hạn lưu tài khoản ẩn, kết quả và audit là bao lâu? | Bản local giữ dữ liệu để Admin có thể khôi phục. |
| Khi người yêu cầu mở lại hosting | Nếu công khai, chọn ngân sách, môi trường staging, hosting, domain và nhà cung cấp email nào? | Phạm vi hiện tại là local. Sau khi mở lại A-02, ưu tiên cấu hình cùng origin qua `/api`. |
| Trước phát hành | Có duyệt lượt D-09 tiếp theo trên bản chuẩn bị phát hành không? | Lượt đầu đã chạy. Hỏi lại trước khi thực hiện lượt tiếp theo. |
| Trước khi gọi Gemini thật | Chốt rubric, ngân sách, model và chính sách dữ liệu như thế nào? | Mock và fixture đã có trên bản local. [Spec Gemini, RAG, MCP và trace](./assessment-ai-spec.md) |

Commit, push, deploy và thao tác thay đổi dữ liệu trên môi trường ngoài local cần quyền rõ ràng trước khi thực hiện. Các lựa chọn về điểm, preset Speed, kỳ xếp hạng, quota gửi duyệt và cách lưu bài đầu vào đã có trong decision log.

## 4. Mốc có thể thực hiện ngay

Kịch bản demo và các bước bật mock phân tích đã có trong [README](../README.md#local-demo). Gemini thật, đo lường và hosting nằm ở mốc duyệt riêng.
