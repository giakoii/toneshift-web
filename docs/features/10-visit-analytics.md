# Feature 10 – Visit Analytics (Thống kê Lượt truy cập theo Ngày) [FEAT010]

> **Tài liệu đặc tả nghiệp vụ (Specification)**  
> Dành cho Product Owner, Frontend và Backend Architect/Developer để hiểu rõ mục tiêu, logic nghiệp vụ, quy tắc quyền riêng tư và tiêu chí hoàn thành.

---

## 1. Feature Design

### 1.1 Business Requirement

ToneShift cần một hệ thống đo lường mức độ tương tác và tăng trưởng nội bộ nhẹ, chính xác và tôn trọng quyền riêng tư (privacy-friendly). 

Hệ thống cung cấp cho **Quản trị viên (Admin)** bức tranh tổng quan về lưu lượng truy cập hàng ngày:
1. Số lượt xem trang (**Page Views** - PV) tổng thể và theo từng ngày.
2. Số lượng khách truy cập duy nhất (**Unique Visitors** - UV) mỗi ngày.
3. Danh sách các trang/tính năng được xem nhiều nhất (**Top Pages breakdown**).
4. Khả năng lọc dữ liệu theo khoảng thời gian tùy chọn (7 ngày, 30 ngày, 90 ngày hoặc tùy chỉnh).

> [!IMPORTANT]
> **Không sử dụng công cụ tracking bên thứ ba (Google Analytics, Mixpanel...)**: Nhằm bảo vệ tối đa dữ liệu người dùng, không làm nặng bundle frontend (giữ Page Speed cao), tránh bị các trình duyệt và tiện ích AdBlock/Brave chặn, và độc lập hoàn toàn về hạ tầng.

### 1.2 User Story

- **Là một Quản trị viên (Admin)**, tôi muốn xem biểu đồ và bảng số liệu về số lượt xem trang và số khách duy nhất mỗi ngày để nắm bắt mức độ sử dụng thực tế của website.
- **Là một Quản trị viên (Admin)**, tôi muốn xem các trang nào được truy cập nhiều nhất (như `/`, `/converter`, `/community`, `/s/:code`) để biết tính năng nào thu hút người dùng nhất.
- **Là một Người dùng (User / Guest)**, tôi muốn hành vi duyệt web của mình không bị thu thập thông tin cá nhân (không lưu IP thô, không bám đuổi qua cookie quảng cáo) và trải nghiệm lướt web không bị giật lag bởi các script tracking nặng.

### 1.3 Functional Requirements

1. **Thu thập tự động (Automatic Tracking)**:
   - Ghi nhận mỗi khi người dùng truy cập trang web (cả SSR tải lần đầu lẫn chuyển trang SPA ở client).
   - Tự động gắn thiết bị với một mã định danh ngẫu nhiên ẩn danh (`ts_did` - ToneShift Device ID) qua cookie `httpOnly`.
2. **Khử trùng khách duy nhất (Deduplication)**:
   - Xác định duy nhất 1 visitor trong ngày dựa trên hàm băm một chiều kết hợp Device ID, ngày và Secret Salt.
   - Bỏ qua các lần tải lại trang liên tục (refresh spam) trên cùng một thiết bị trong vòng 30 giây.
3. **Phân rã theo trang (Page Breakdown)**:
   - Gom các đường dẫn động (dynamic routes) thành mẫu đại diện (pattern template) để tránh phân mảnh dữ liệu (ví dụ: `/community/[slug]` gom thành `/community/:slug`, `/s/[code]` gom thành `/s/:code`).
   - Giới hạn tối đa 500 path khác nhau trong một ngày; các path vượt giới hạn gom vào nhóm `(other)`.
4. **Dashboard Quản trị (Admin Analytics UI)**:
   - Trang `/admin/analytics` chỉ hiển thị cho tài khoản có vai trò `ADMIN`.
   - Cung cấp các thẻ tổng số (Summary Cards): Tổng Page Views, Tổng Unique Visitors (tổng theo ngày), Trung bình Views/ngày.
   - Biểu đồ cột SVG hiển thị xu hướng truy cập theo ngày (tự dựng, không dùng thư viện ngoài).
   - Bảng số liệu chi tiết từng ngày và Bảng Top 10 / Top 20 trang xem nhiều nhất.
   - Lọc nhanh: 7 ngày qua, 30 ngày qua (mặc định), 90 ngày qua hoặc tùy chọn ngày `from` - `to`.

### 1.4 Non-Functional Requirements

- **Hiệu năng cao, không chặn UI (Non-blocking)**: Việc gửi tín hiệu theo dõi phải dùng `navigator.sendBeacon` (hoặc `fetch` với `keepalive: true`), chạy nền và không làm chậm quá trình render hay chuyển trang của người dùng.
- **Phản hồi tức thì**: API thu thập phía backend xử lý bất đồng bộ hoặc dùng atomic upsert trong thời gian dưới 5ms, luôn phản hồi HTTP `204 No Content`.
- **Bảo mật & Quyền riêng tư (Privacy by Design)**:
  - Tuyệt đối không lưu IP thô, không lưu User-Agent thô, không lưu thông tin tài khoản người dùng (`user_id`) trong bảng thống kê.
  - Sử dụng băm HMAC-SHA256 với Salt nội bộ (`ANALYTICS_HASH_SALT`).
  - Dữ liệu định danh dùng để khử trùng trong ngày (`daily_visitors`) chỉ được lưu tối đa 3 ngày, sau đó cron job tự động xóa vĩnh viễn.

### 1.5 Phân quyền (Permissions)

| Đối tượng | Gửi tracking (`/api/track`) | Xem Dashboard (`/admin/analytics`) | Gọi API Admin (`/api/admin/analytics/*`) |
|---|---|---|---|
| **Guest / Anonymous** | ✅ Cho phép (tự động) | ❌ 404 Not Found | ❌ 401 / 403 Forbidden |
| **User (thường)** | ✅ Cho phép (tự động) | ❌ 404 Not Found (ẩn hoàn toàn) | ❌ 403 Forbidden |
| **Admin** | ✅ Cho phép | ✅ Toàn quyền xem và tương tác | ✅ Toàn quyền truy xuất |

> [!NOTE]
> Để bảo mật và tránh lộ đường dẫn quản trị, khi người dùng không phải Admin truy cập `/admin/analytics`, hệ thống sẽ trả về **404 Not Found** (sử dụng hàm `notFound()` của Next.js) thay vì hiển thị thông báo "403 Forbidden".

---

## 2. Khái niệm & Quy tắc Nghiệp vụ Cốt lõi

### 2.1 Định nghĩa Page View vs Unique Visitor

```mermaid
flowchart TD
    Req[Yêu cầu duyệt trang từ Client] --> CheckBot{Bot hoặc Crawler?}
    CheckBot -- Có --> Ignore[Bỏ qua không đếm]
    CheckBot -- Không --> Gate{Cùng Device & Path trong 30s?}
    Gate -- Có --> IgnoreSpam[Chống spam: Bỏ qua]
    Gate -- Không --> CountPV[Tăng +1 Page View cho Day & Path]
    CountPV --> CalcHash[Tính visitor_hash = HMAC day + deviceId]
    CalcHash --> InsertUV{Ghi nhận visitor_hash vào daily_visitors?}
    InsertUV -- Đã tồn tại --> Done[Hoàn tất ghi nhận]
    InsertUV -- Mới trong ngày --> CountUV[Tăng +1 Unique Visitor cho Day]
    CountUV --> Done
```

1. **Page View (Lượt xem trang)**:
   - Được kích hoạt mỗi khi đường dẫn trang thay đổi trên trình duyệt (`pathname` thay đổi).
   - **Cơ chế chống spam (Debounce / Rate Gating)**: Nếu cùng một thiết bị gửi tracking cho cùng một `path` trong khoảng thời gian dưới **30 giây**, hệ thống coi là thao tác F5/refresh vô tình và bỏ qua không tăng bộ đếm Page View.

2. **Unique Visitor (Khách truy cập duy nhất theo ngày)**:
   - Đại diện cho 1 thiết bị/người dùng phân biệt truy cập vào website trong phạm vi một ngày lịch.
   - Một người dùng duyệt 50 trang khác nhau trong ngày chỉ được tính là **1 Unique Visitor** cho ngày hôm đó.
   - **Quy ước tổng hợp xuyên ngày (Cross-day Aggregation Note)**:
     - Giá trị "Tổng khách truy cập duy nhất" hiển thị trên đầu Dashboard trong khoảng thời gian N ngày là **Tổng số Unique Visitors của từng ngày cộng lại** (`SUM(unique_visitors)`).
     - Hệ thống **không** khử trùng xuyên ngày (cross-day deduplication) vì ToneShift tuân thủ quy tắc bảo mật không lưu trữ dài hạn danh tính hay dấu vết duyệt web của khách hàng.

### 2.2 Quy ước Múi giờ (Timezone Handling)

- Ngày thống kê (`day`) được chốt theo múi giờ chính thức của sản phẩm: **`Asia/Ho_Chi_Minh` (UTC+7)**, cấu hình thông qua biến `ANALYTICS_ZONE`.
- Ví dụ: Một request gửi lúc `2026-10-24 17:30:00 UTC` sẽ tương ứng với `2026-10-25 00:30:00 UTC+7`, được ghi nhận vào ngày `2026-10-25`.
- Mọi truy vấn thống kê từ Admin UI (`from`, `to`) đều quy chiếu theo ngày lịch của múi giờ này.

### 2.3 Chuẩn hóa Đường dẫn (Path Normalization)

Tránh nguy cơ tràn bảng và phân mảnh thống kê do các URL động chứa tham số:
- `/s/[code]` (ví dụ `/s/AbCdEf1234`) $\rightarrow$ Chuẩn hóa thành `/s/:code`
- `/community/[slug]` (ví dụ `/community/bai-ca-hy-vong-xyz`) $\rightarrow$ Chuẩn hóa thành `/community/:slug`
- Loại bỏ toàn bộ Query parameters (`?sort=new&page=2`) và Hash fragments (`#chords`).
- Đường dẫn chỉ lấy tối đa 200 ký tự.
- **Giới hạn an toàn (Bucket Limiting)**: Một ngày chỉ lưu tối đa 500 đường dẫn phân biệt. Các đường dẫn mới vượt quá ngưỡng này sẽ được quy về danh mục chung: `(other)`.

---

## 3. Edge Cases & Privacy Compliance

| Tình huống (Edge Case) | Hành vi xử lý của Hệ thống |
|---|---|
| **Bot / Web Crawler** (Googlebot, Bingbot, Yandex, curl, python-requests...) | Frontend Route Handler nhận diện qua User-Agent regex. Nếu là bot, lập tức trả về `204 No Content` và **không** gọi backend ghi nhận. |
| **Chế độ Riêng tư (Do Not Track / GPC)** | Nếu `navigator.doNotTrack === "1"` hoặc `window.doNotTrack === "1"`, script frontend chủ động không gửi tín hiệu beacon. |
| **Trang đang ở chế độ Prerender** | Kiểm tra `document.visibilityState === 'prerender'`. Chỉ gửi beacon khi trang thực sự hiển thị cho người xem (`visible`). |
| **Trình duyệt tự động (Headless / Puppeteer)** | Kiểm tra `navigator.webdriver === true`. Bỏ qua không gửi tracking. |
| **Đóng tab / chuyển trang đột ngột** | Dùng `navigator.sendBeacon` đảm bảo trình duyệt gửi gói tin ngay cả khi document đã unmount. Nếu trình duyệt không hỗ trợ beacon, fallback sang `fetch(..., { keepalive: true })`. |
| **Trình duyệt chặn Cookie (`ts_did` không có)** | Fallback tính visitor hash dựa trên `HMAC(day + "|" + IP + "|" + UserAgent)`. Vẫn đảm bảo tính duy nhất trong ngày mà không cần cookie. |
| **Ngày không có lượt truy cập nào** | Backend API truy vấn sẽ tự động điền các ngày còn thiếu với `pageViews: 0`, `uniqueVisitors: 0` (Zero-filling) để biểu đồ không bị gãy hoặc khuyết ngày. |
| **Khoảng ngày truy vấn không hợp lệ** | Nếu `from > to` hoặc khoảng thời gian vượt quá 366 ngày $\rightarrow$ Backend trả lời lỗi `400 MALFORMED_REQUEST`. |

### Quy định Lưu trữ & Dọn dẹp Dữ liệu Nhạy cảm (Retention Policy)

```
[Bảng daily_visitors] (Chứa visitor_hash) ──(Sau 3 ngày)──> [AnalyticsCleanupJob] ──> Xóa vĩnh viễn
[Bảng daily_visit_stats] (Số liệu tổng hợp) ───────────────> Lưu trữ vĩnh viễn (chỉ gồm số nguyên)
[Bảng daily_page_views]  (Số liệu theo trang) ────────────> Lưu trữ vĩnh viễn (chỉ gồm path + số nguyên)
```

- Bảng `daily_visitors` chỉ có nhiệm vụ giúp câu lệnh SQL `INSERT ... ON CONFLICT DO NOTHING` xác định xem một khách truy cập đã ghé thăm trong ngày hay chưa.
- Sau 3 ngày (đủ để bù đắp các độ trễ mạng hoặc lệch múi giờ), dữ liệu trong `daily_visitors` không còn giá trị và bị xóa hoàn toàn khỏi cơ sở dữ liệu bởi `AnalyticsCleanupJob`. Không một bản ghi danh tính nào được lưu lại.

---

## 4. Acceptance Criteria (Tiêu chí Nghiệm thu)

- [ ] **AC1**: Mọi trang công khai (`/`, `/converter`, `/community`, `/s/:code`, `/login`, `/register`) khi được người dùng duyệt đều tự động gửi request `POST /api/track` và nhận về HTTP `204`.
- [ ] **AC2**: Khi nhấn F5 liên tục trong vòng 30 giây trên cùng 1 trang, số Page View chỉ tăng đúng 1 lần.
- [ ] **AC3**: Một thiết bị truy cập nhiều trang khác nhau trong cùng một ngày, chỉ số `unique_visitors` của ngày đó trong `daily_visit_stats` chỉ tăng đúng 1 lần.
- [ ] **AC4**: Người dùng chưa đăng nhập hoặc có role `USER` khi truy cập `/admin/analytics` sẽ thấy trang `404 Not Found`. Chỉ tài khoản có role `ADMIN` mới xem được giao diện Dashboard.
- [ ] **AC5**: Dashboard hiển thị đầy đủ:
  - 3 Thẻ tổng: Tổng lượt xem, Khách duy nhất, Trung bình lượt xem/ngày.
  - Biểu đồ cột SVG co giãn theo chiều rộng màn hình, hiển thị đúng dữ liệu theo từng ngày.
  - Bảng thống kê chi tiết theo ngày (có tỷ lệ lượt xem / khách).
  - Bảng Top trang truy cập nhiều nhất.
  - Bộ chuyển đổi nhanh 7 ngày / 30 ngày / 90 ngày.
- [ ] **AC6**: Dữ liệu trong bảng `daily_visitors` cũ hơn 3 ngày tự động được dọn dẹp sạch sẽ bởi Scheduled Job định kỳ mà không gây lock bảng hay treo ứng dụng.

---

## 5. Definition of Done (DoD)

Hệ thống tính năng Thống kê Truy cập chỉ được nghiệm thu khi AI/Developer triển khai thực hiện đầy đủ các bước kiểm thử sau:
1. **Kiểm tra Frontend**:
   - `cd frontend && npx tsc --noEmit`: Không có bất kỳ lỗi TypeScript nào.
   - `npm run lint`: Không vi phạm quy chuẩn ESLint.
   - `npm run build`: Build Next.js thành công (không lỗi SSR/prerender).
2. **Kiểm tra Backend**:
   - `cd backend && ./mvnw test`: Toàn bộ Unit test và Integration test của module `analytics` vượt qua.
3. **Kiểm thử Thực tế (End-to-End Simulation)**:
   - Dùng script curl mô phỏng 100 lượt truy cập từ các IP và Device ID khác nhau.
     - Mỗi request phải giả lập trình duyệt: `-A "<User-Agent trình duyệt>"` và `-H "sec-fetch-site: same-origin"`.
       - Thiếu UA trình duyệt thì route `/api/track` coi là bot (`curl` có trong regex lọc bot).
       - Thiếu `sec-fetch-site: same-origin` thì route coi là request từ trang khác. Cả hai trường hợp đều trả 204 mà không đếm.
     - Đặt `-H "x-real-ip: <IP>"` (thay cho Nginx khi chạy local) và `-b "ts_did=<UUID>"`.
   - Đăng nhập tài khoản Admin, mở `/admin/analytics` và xác nhận số liệu hiển thị khớp với số request đã phát sinh.
   - Kiểm tra database: bảng `daily_visit_stats` và `daily_page_views` được cập nhật, bảng `daily_visitors` chứa hash chuẩn, không có IP thô nào bị lọt vào DB.
