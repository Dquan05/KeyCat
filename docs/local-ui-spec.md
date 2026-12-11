# ketycat — Kế hoạch hoàn thiện giao diện local

## Kế hoạch làm lại sau rà soát ngày 11/12/2026

| Đợt | Phạm vi | Nghiệm thu |
| --- | --- | --- |
| 1 · Khung giao diện và nhận diện | Tách Public, Member và Admin theo tuyến. Dùng logo chữ ở vùng rộng, logo tròn ở favicon và điều hướng thu gọn. Dùng Inter, Lucide và các thành phần UI hiện có. Cho đổi Sáng · Mèo Trắng và Tối · Mèo Đen bằng cài đặt hiện có. Landing luôn tối. | Mở trực tiếp `/`, `/dashboard`, `/settings` và `/admin` cho đúng vai trò. Sidebar thu gọn và giữ trạng thái, mobile mở Sheet. Menu avatar có Hồ sơ, Cài đặt tài khoản, Đăng xuất và dùng được với bàn phím. |
| 2 · Phòng luyện gõ | Dựa trên [HTML luyện gõ](../keycat_trang_luy_n_g_ph_m.html). Làm bàn phím cơ lớn với hàng số, modifier, phím chức năng, highlight phím tiếp theo và phản hồi phím vừa nhấn. Thêm chỉ dẫn ngón tay và tùy chọn hiện/ẩn. Giữ cơ chế chấm điểm hiện tại. | Kiểm tra Shift, Caps Lock, Space, dấu câu, Backspace, khôi phục phiên, kết quả chính thức, lỗi mạng và gửi lại. Kiểm tra Lesson, Speed Test và bài đầu vào. |
| 3 · Landing, Dashboard và Member | Dùng [HTML Landing](../keycat_trang_landing_luy_n_g_ph_m_ch_m_o.html) cho hero mèo–trăng, demo và CTA. Dùng [HTML Dashboard](../keycat_dashboard_b_ng_i_u_khi_n.html) cho bài tiếp theo, KPI, biểu đồ và lịch sử. Áp cùng thành phần bảng, form, bộ lọc và trạng thái cho các trang còn lại. | Kiểm tra desktop, 390 px, VI/EN, hai theme trong app, giảm chuyển động và dữ liệu thật ở trạng thái tài khoản mới lẫn đã có kết quả. |
| 4 · Hoàn thiện Admin | Từ khung riêng đã có ở đợt 1, chia luồng giáo trình, Speed Test, kiểm duyệt, tài khoản, giao diện hệ thống, nhật ký và AI theo nghiệp vụ. Dùng chung web app và API hiện có. | Kiểm tra truy cập trực tiếp theo vai trò, xuất bản đúng phiên bản, duyệt mẫu, khóa/khôi phục tài khoản và audit. |
| 5 · Mèo Tappo và bộ sưu tập | Đồng bộ mèo trong bài và màn hình kết quả với avatar trang bị. Hiển thị số ký tự và điểm đã xác minh. Thêm nơi xem số dư, đổi và trang bị avatar. Trình duyệt hiển thị kết quả, máy chủ ghi thưởng và cấp vật phẩm. | Chốt đơn vị thưởng, điều kiện nhận, giá và bộ ảnh trước khi thêm migration. Kiểm tra nộp lại chỉ thưởng một lần, hai giao dịch đổi đồng thời giữ số dư hợp lệ, avatar giữ qua đăng nhập và lịch sử cũ vẫn đọc được. |

Đợt 1 giữ nguyên các tuyến hiện có và thêm `/settings` cho menu tài khoản. Cài đặt vẫn truy cập được từ Hồ sơ để giữ luồng đã có.

Đợt 2 dùng chung phòng luyện cho Lesson, Speed Test, bài đầu vào và mẫu. Bàn phím QWERTY hiện phím đích, phím Shift bổ trợ, phản hồi phím vừa nhấn và sơ đồ ngón. Hai nút trong phòng luyện chỉ thay đổi phần hướng dẫn của phiên hiện tại. Tùy chọn mặc định vẫn lấy từ cài đặt tài khoản. Tiến độ và chỉ số trực tiếp là số liệu tạm tính. Kết quả chính thức tiếp tục do máy chủ xác minh từ cùng định dạng sự kiện.

Đợt 3 bổ sung bài thử gõ ngay trên Landing. Bài thử chạy trong trình duyệt và dành cho cả Guest. Hai bản xem trước theme dùng token tương ứng của ứng dụng. Dashboard đề xuất bài chưa luyện trong danh sách bài có thể mở, hiển thị số liệu từ `/me/stats` và hoạt động từ `/me/history`. Biểu đồ dùng tối đa bảy ngày có dữ liệu gần nhất và chọn được WPM hoặc độ chính xác lần đầu. Lịch sử có bộ lọc chế độ, trạng thái. Danh sách bài có bộ lọc loại bài.

Đợt 4 dùng `/admin` làm trang tổng quan và có đường dẫn riêng cho từng nghiệp vụ. Tạo chương và bài học có lựa chọn khóa học theo tên. Chọn khóa sẽ lọc chương tương ứng. Nhật ký kiểm toán hỗ trợ lọc theo mã thao tác. Các trang quản trị dùng chung phiên đăng nhập và chỉ hiển thị sau khi kiểm tra vai trò Admin. Theme, banner và cấu hình website áp dụng phạm vi quản lý metadata của ADMIN-02.

Đợt 5 thêm mèo Tappo theo avatar đang trang bị, bộ đếm trong phòng luyện và hoạt ảnh số liệu trên kết quả đã xác minh. Người dùng có thể tắt mèo trong phòng luyện. Ví Cá cấp 10 Cá cho lần đầu đạt mỗi Lesson có nội dung gõ kể từ khi bật tính năng. Mèo Mây giá 30 Cá, Mèo Sao giá 60 Cá. Đổi Cá và trang bị là hai thao tác riêng tại `/cat-house`. Lộ trình mẫu có chín bài đủ điều kiện, gồm sáu bài theo hàng phím và ba bài ôn tập Mixed Rows. Hoàn thành đủ chín bài lần đầu tích được 90 Cá để đổi cả hai avatar.

## Ghi nhận giao diện local ngày 10/12/2026

**Ngày** · 10/12/2026  
**Trạng thái** · Đã duyệt và triển khai giao diện local.

## Hệ giao diện đề xuất

| Thành phần | Thiết kế |
|---|---|
| Component | Dùng shadcn/ui với Tailwind trên Vite. Ưu tiên Button, Card, Input, Badge, Dialog, Sheet, Tabs, Alert và Table theo nhu cầu từng màn hình. Đưa chúng vào app shell và luồng chính trước, sau đó dùng cùng token ở các trang còn lại. [shadcn/ui trên Vite](https://ui.shadcn.com/docs/installation/vite) |
| Theme | Hệ màu thương hiệu KeyCat chuẩn (`.agents/rules/design-system.md`): Sáng (`#f2f4f8` / `#ffffff` / `#252e3f`) và Tối (`#1b2230` / `#252e3f` / `#ffffff`), màu nhấn chính cam KeyCat `#f18f4c` (đậm `#d97335`, shadow `#b5571e`). Giữ `light`/`dark` trong contract cài đặt đã có. Khu vực Admin khóa 2 theme Sáng/Tối. Hero trang chủ dùng nền Slate Navy `#1b2230` chủ đề mèo. |
| Typography | Inter cho giao diện VI/EN, có bộ dấu tiếng Việt và fallback hệ thống. Font giao diện được đóng gói cùng Web. Màn luyện dùng font monospace theo cài đặt hiện có. |
| Icon | Lucide React dùng nhất quán, cùng kích thước và nét. Nút chỉ có icon có tên truy cập. [Lucide React](https://lucide.dev/guide/react) |
| Chủ đề mèo | Dùng logo tròn cạnh tên `ketycat`, ảnh mèo ngắm trăng ở trang chủ và mascot ở kết quả và trạng thái trống. Bản tối ưu cho Web nằm trong `apps/web/public/brand`. Ảnh dùng làm avatar lấy từ bộ đã duyệt. |
| Chuyển động | CSS cho hiệu ứng vào hero, hover, đổi theme và phản hồi hoàn thành. Giảm hoặc bỏ chuyển động theo `prefers-reduced-motion`. Vùng gõ ưu tiên con trỏ, ký tự đúng/sai và chỉ số đang luyện. |

## Đợt thực hiện

1. **App shell và nhận diện.** Đồng bộ tên `ketycat`, logo, favicon, font, icon, token sáng/tối và điều hướng nhỏ. Chuẩn hóa trạng thái loading, lỗi, rỗng và focus.
2. **Luồng luyện gõ.** Làm mới trang chủ, Dashboard, Lesson, Speed Test, bài đầu vào và kết quả. Giữ thứ tự thao tác Start → gõ → Finish → kết quả đã xác minh. Bộ gõ tiếp tục hỗ trợ Tab/Esc và phản hồi có dấu hiệu trực quan ngoài màu.
3. **Mẫu, Explore, bảng xếp hạng, hồ sơ và Admin.** Dùng chung cấu trúc form, bảng, dialog và các trạng thái. Giao diện hồ sơ có bộ chọn avatar khi danh sách ảnh được duyệt. Luồng ẩn tài khoản và AI tuân theo các quyết định riêng. [Spec phát hành](./release-spec.md)
4. **Nghiệm thu local.** Kiểm tra hiển thị và bàn phím trên Chrome ở desktop và viewport 390 px. Xác nhận cả hai theme, VI/EN, tải lại thiết lập, giảm chuyển động và các luồng nghiệp vụ. Chạy lint, typecheck, build, API và Playwright theo phần thay đổi. Benchmark D-09 thuộc mốc chuẩn bị phát hành và cần xác nhận riêng.

Giữ API và schema hiện có cho đợt làm mới giao diện. Các tác vụ local đã duyệt theo D-10, kiểm thử và chuẩn bị demo có thể triển khai độc lập.

## Xác minh local

- Web build và typecheck, 5 unit test, ESLint trong phạm vi thay đổi và 22 bài Playwright đã chạy thành công.
- Chrome với Web, API, PostgreSQL và Mailpit cục bộ đã chạy thành công hành trình Guest, Member và Admin QA-03. Bộ Playwright có kiểm tra riêng cho menu, đổi theme, lưu theme sau tải lại, giảm chuyển động và bố cục 390 px.
- Bộ chọn avatar local dùng ba ảnh có sẵn trong dự án và có lựa chọn mặc định. Lượt xác minh giao diện không chạy thêm benchmark D-09.
