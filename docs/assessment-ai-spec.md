# ketycat — Phân tích bài test đầu vào bằng AI

**Trạng thái** · Đã triển khai mock cục bộ. Member dùng kết quả bài đầu vào của chính mình. Admin thử bằng dữ liệu giả lập.

Member dùng AI để đọc nhận xét cơ bản về bài test cá nhân. Admin quản lý chế độ vận hành, học liệu, rubric và theo dõi sử dụng. Tạo mẫu bằng AI thuộc đợt sau. Khi mở hạng mục đó, đề xuất AI chỉ tạo bản nháp để Member rà soát và gửi qua luồng duyệt hiện có.

## 1. Cấu hình cần điền

`ASSESSMENT_AI_MODE=mock` bật nút phân tích cho Member và `ADMIN_AI_MODE=mock` bật chạy fixture cho Admin. API mặc định tắt hai chế độ khi chưa cấu hình. Mẫu `apps/api/.env.example` bật mock cho Member. Quota mặc định theo ngày ở `Asia/Ho_Chi_Minh` là 2 lượt mỗi Member, 20 lượt toàn luồng Member và 5 lượt chạy fixture toàn luồng Admin.

```dotenv
# Biến cho API server
ASSESSMENT_AI_MODE=mock
ADMIN_AI_MODE=disabled
GEMINI_MEMBER_API_KEY=
GEMINI_MEMBER_MODEL=
GEMINI_ADMIN_API_KEY=
GEMINI_ADMIN_MODEL=
ASSESSMENT_AI_TIMEOUT_MS=8000
ASSESSMENT_AI_MAX_OUTPUT_TOKENS=800
ASSESSMENT_AI_DAILY_USER_LIMIT=2
ASSESSMENT_AI_DAILY_PROJECT_LIMIT=20
ADMIN_AI_DAILY_PROJECT_LIMIT=5
ASSESSMENT_AI_MCP_ENABLED=false
```

- **Luồng Member:** điền `GEMINI_MEMBER_API_KEY` và `GEMINI_MEMBER_MODEL` khi đã duyệt gọi thật. **Luồng Admin:** điền `GEMINI_ADMIN_API_KEY` và `GEMINI_ADMIN_MODEL` khi có tác vụ Admin cần gọi model, ví dụ chạy thử rubric với fixture. Mở báo cáo quota, xem trace và quản lý cấu hình chỉ dùng API nội bộ. `mock` và `disabled` dùng được khi các trường Gemini để trống. [API key](https://ai.google.dev/gemini-api/docs/api-key) · [Danh mục model](https://ai.google.dev/gemini-api/docs/models)
- Khi cần cách ly quota nhà cung cấp, đặt hai authorization key ở **hai Google Cloud project**. Google áp rate limit theo project, nên hai key trong cùng project dùng chung giới hạn của project. Mỗi luồng có công tắc tắt, quota nội bộ và theo dõi chi phí riêng. [Giới hạn Gemini API](https://ai.google.dev/gemini-api/docs/rate-limits)
- Giữ key trong môi trường NestJS hoặc `apps/api/.env`. Khi tích hợp gọi thật, backend gửi key bằng header `x-goog-api-key`.
- Đề xuất Member tối đa 2 lượt mỗi tài khoản/ngày và 20 lượt cho toàn luồng/ngày. Luồng Admin thử fixture tối đa 5 lượt/ngày. Tính theo `Asia/Ho_Chi_Minh`, đặt chỗ quota trước khi gửi bằng thao tác nguyên tử và đếm lượt đã gửi kể cả khi timeout. Cho tối đa một lượt đang chạy mỗi tài khoản, dùng cùng mã yêu cầu để tránh gọi lặp khi người dùng bấm lại. Ngân sách bằng tiền cần được duyệt riêng.

## 2. Luồng và quyền

| Vai trò | Quyền đề xuất |
|---|---|
| Guest | Xem metadata công khai theo quyền hiện tại. Phân tích cá nhân yêu cầu phiên đăng nhập. |
| Member ACTIVE đã xác minh | Bấm phân tích trên kết quả của chính mình. Backend đọc chủ tài khoản từ phiên đăng nhập. Payload giao diện chỉ chứa lựa chọn ngôn ngữ hợp lệ và xác nhận gửi dữ liệu, nếu gửi tới nhà cung cấp. |
| Admin | Quản lý bật/tắt phân tích trong phạm vi cấu hình đã duyệt, duyệt học liệu và rubric, xem quota, lỗi và trace metadata. Chạy thử với fixture. Việc phân tích hồ sơ người khác cần một quyền riêng nếu được bổ sung sau. |
| Gemini và công cụ | Nhận dữ liệu tối thiểu của lượt được phép. Backend giữ quyền đọc database, kiểm tra quota và quyết định công cụ nào được gọi. Duyệt mẫu, ẩn/khôi phục tài khoản, đổi quota và xuất bản nội dung là thao tác của con người qua quyền ứng dụng. |

Backend cố định key/model theo tác vụ và kiểm tra vai trò từ phiên đã xác minh. Route Member lấy kết quả của chủ phiên và dùng luồng Member. Route thử rubric chỉ nhận fixture đã định nghĩa, yêu cầu Admin đang hoạt động và dùng luồng Admin. Schema của trình duyệt chỉ nhận trường nghiệp vụ đã duyệt. Key, model, vai trò, endpoint nhà cung cấp và ID hồ sơ của người khác do backend kiểm soát. Khi một luồng hết quota hoặc gặp lỗi key, backend trả trạng thái của chính luồng đó.

1. Đề xuất `POST /typing-assessment/analysis` cho thao tác chủ động. Backend yêu cầu kết quả đã xác minh, lấy `latest` và `best` theo D-10 và chỉ so sánh nếu cùng phiên bản đề, cùng phiên bản chấm. Trường `best` null khi lần gần nhất cũng là lần tốt nhất. Khi chưa có kết quả, trả trạng thái thiếu dữ liệu tại backend.
2. Payload cho model gồm `locale`, phiên bản đề dưới dạng mã nghiệp vụ, `scoringVersion`, `effectiveWpm`, `firstTryAccuracy`, `durationMs`, `correctCharacters` và tối đa năm thống kê lỗi theo phím đủ mẫu. Backend tính chênh lệch WPM và điểm phần trăm nếu đủ căn cứ. Dữ liệu nhận dạng, thời điểm chính xác, UUID, nội dung đề, văn bản do người dùng nhập và sự kiện gõ thô ở lại ứng dụng.
3. Backend lấy đoạn học liệu đã duyệt, ghép với system prompt phiên bản cố định, rồi yêu cầu JSON theo schema. Phản hồi hợp lệ hiển thị theo phiên dưới dạng lời khuyên. Backend kiểm lại enum, kích thước chuỗi, thời lượng và các mã học liệu đã cấp. Lỗi provider hoặc dữ liệu phản hồi sai trả lời bằng mẫu tổng hợp cục bộ và giữ các chỉ số chính thức.
4. Phần nhận xét AI độc lập với điểm chính thức, bảng xếp hạng và quyền truy cập Lesson. D-10 tiếp tục chỉ lưu kết quả gần nhất và tốt nhất. Phiên bản đầu hiển thị nhận xét theo yêu cầu, không tạo lịch sử phân tích riêng.

## 3. RAG và MCP

- **RAG bản đầu:** chuẩn bị kho Markdown, bảng rubric và Lesson đã công bố, có mã ổn định, phiên bản và nguồn. Backend chọn tối đa ba đoạn theo ngôn ngữ, nhóm phím và mục tiêu. Dùng tag hoặc tìm kiếm văn bản PostgreSQL khi kho học liệu lớn hơn. Chốt ngưỡng trình độ với Admin trước khi đưa vào rubric. Khi chưa có rubric, phản hồi dùng mô tả định lượng.
- Backend cấp mã nguồn như `guide:accuracy-v1` và mã Lesson như `lesson:home-row-1`. UI tạo liên kết từ catalog nội bộ. Văn bản truy xuất chỉ dùng làm nguồn chứng cứ. Kho RAG lấy nội dung đã duyệt của dự án, ngoài dữ liệu cá nhân, UGC chờ duyệt và dữ liệu do model tạo.
- **MCP khi cần:** giai đoạn đầu lấy học liệu qua backend và dùng `ASSESSMENT_AI_MCP_ENABLED=false`. Nếu cần MCP ở giai đoạn sau, đề xuất hai tool chỉ đọc. `search_published_guides({locale, topic})` trả tối đa ba đoạn. `get_published_lesson({lessonRef})` chỉ trả metadata Lesson đã công bố từ catalog. Backend dispatch thủ công theo allowlist, validate schema và quyền ở mỗi lượt, tối đa hai lần gọi mỗi phân tích. Tài khoản công cụ chỉ đọc kho học liệu. Truy cập hồ sơ Member, audit, hệ thống tệp, SQL tùy ý, URL tùy ý và hành động ghi nằm ngoài quyền công cụ. [Gemini Function Calling](https://ai.google.dev/gemini-api/docs/function-calling) · [MCP Authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization)

## 4. Trace và phát hành

Trace phía ứng dụng gồm `traceId`, `requestId`, phiên bản prompt, model, chế độ, mã nguồn RAG, tên tool, thời gian xử lý, số token nếu provider trả về, mã trạng thái và trạng thái cache nếu có cache. Dùng mã lỗi đã chuẩn hóa thay cho lỗi thô. Trace giữ metadata vận hành. Khóa, token phiên, prompt, dữ liệu bài test, response, tham số tool và dữ liệu nhận dạng được loại khỏi trace. **Đề xuất giữ 14 ngày**, Admin xem theo quyền. Chính sách này dành riêng cho trace AI.

Với Gemini API, điều khoản hiện hành phân biệt cách xử lý dữ liệu giữa dịch vụ miễn phí và trả phí. Google có thể dùng nội dung và phản hồi từ dịch vụ miễn phí để cải thiện sản phẩm. Ở dịch vụ trả phí, Google nêu rằng nội dung này được giữ có giới hạn cho mục đích an toàn và pháp lý. Điều khoản cũng có giới hạn về độ tuổi, đối tượng và mục đích sử dụng. Bản portfolio luyện gõ có thể được người dưới 18 tuổi truy cập, nên cần xác nhận tính phù hợp của nhà cung cấp và đối tượng trước khi bật Gemini công khai. Thử nghiệm gọi thật nếu được duyệt bắt đầu từ dữ liệu giả lập. [Điều khoản Gemini API](https://ai.google.dev/gemini-api/terms) · [Logs Gemini API](https://ai.google.dev/gemini-api/docs/logs-datasets)

**Nghiệm thu cục bộ:** Mock chạy khi để trống key. Member bị từ chối ở route Admin và chỉ được phân tích hồ sơ của mình. Kiểm tra bấm lặp, quota riêng, dữ liệu thiếu rubric, best null, khác phiên bản, timeout, chỉ dẫn lạ trong tài liệu RAG và JSON sai schema. Luồng Member hết quota vẫn giữ nguyên quota Admin. Trace dùng fixture để xác minh lọc dữ liệu. Khi bật MCP, bộ test xác minh từ chối tool và tham số ngoài allowlist.

## 5. Hành vi bản mock

- Kết quả dựa trên số đo đã xác minh của đề hiện hành. Bản mock chỉ diễn giải tốc độ, độ chính xác, nhóm phím đủ mẫu và chênh lệch với lượt tốt nhất cùng phiên bản. Rubric phân loại trình độ đang chờ duyệt.
- Backend chọn một hướng dẫn cục bộ có mã ổn định theo nhóm phím, và gắn Lesson từ danh mục đã công bố khi có. Admin có các kịch bản kết quả mẫu, giả lập timeout, phản hồi sai schema và chỉ dẫn lạ trong học liệu.
- PostgreSQL giữ metadata trace và bản ghi chống gửi lặp trong tối đa 14 ngày theo tác vụ dọn định kỳ. Bản ghi chống gửi lặp chứa chủ yêu cầu, khóa và dấu băm, tách khỏi trace vận hành. Nội dung nhận xét chỉ xuất hiện trong phiên đang mở.
- Luồng Gemini thật, tool MCP, rubric quản trị và ngân sách thuộc mốc duyệt riêng. Bản mock chỉ đọc cấu hình chế độ và hạn mức. Các trường Gemini, timeout provider, giới hạn token và MCP ở mục 1 dành cho mốc tích hợp.

**Xác minh local** · 18 bài backend trên môi trường test PostgreSQL, 5 unit test Web và 27 bài Playwright đã đạt. Chrome với API, PostgreSQL và Mailpit xác nhận Member hoàn tất bài test rồi nhận gợi ý, Admin chạy timeout giả lập và xem trace tương ứng. [Hành trình Chrome](../apps/web/qa/full-journey.spec.ts)

[System prompt đề xuất](./assessment-ai-system-prompt.md) · [Spec phát hành](./release-spec.md)
