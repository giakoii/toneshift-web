# 09 – Visit Analytics Backend Implementation Plan

> **Kế hoạch triển khai Backend chi tiết cho Module Thống kê Lượt truy cập (Visit Analytics)**  
> Dành cho AI / Backend Engineer đọc và triển khai độc lập mà không cần hỏi lại.  
> Đối chiếu với đặc tả tại [`docs/features/10-visit-analytics.md`](../features/10-visit-analytics.md).

---

## 1. Database Migration (Flyway DDL)

> [!IMPORTANT]
> **Đánh số Migration**: Hiện tại nhánh `main` đã có `V1__extensions_and_users.sql`, nhánh `feat/be-song-module` sở hữu `V2__songs.sql`. Do đó, migration của tính năng này được đánh số là **`V3__visit_analytics.sql`**. Khi tích hợp vào nhánh nào, AI triển khai chỉ cần kiểm tra số version trống kế tiếp trong thư mục `backend/src/main/resources/db/migration/`.

Tạo file: `backend/src/main/resources/db/migration/V3__visit_analytics.sql`

```sql
-- 1. Bảng lưu số liệu tổng hợp theo ngày (Lưu vĩnh viễn)
CREATE TABLE daily_visit_stats (
    day              DATE        PRIMARY KEY,
    page_views       BIGINT      NOT NULL DEFAULT 0,
    unique_visitors  BIGINT      NOT NULL DEFAULT 0,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_daily_visit_stats_counts CHECK (page_views >= 0 AND unique_visitors >= 0)
);

-- 2. Bảng lưu số liệu phân rã theo từng trang mỗi ngày (Lưu vĩnh viễn)
CREATE TABLE daily_page_views (
    day              DATE         NOT NULL,
    path             VARCHAR(200) NOT NULL,
    page_views       BIGINT       NOT NULL DEFAULT 0,
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (day, path),
    CONSTRAINT ck_daily_page_views_count CHECK (page_views >= 0)
);

-- 3. Bảng tạm khử trùng khách truy cập trong ngày (Chỉ giữ 3 ngày, job định kỳ tự dọn)
CREATE TABLE daily_visitors (
    day              DATE         NOT NULL,
    visitor_hash     VARCHAR(64)  NOT NULL, -- HMAC-SHA256 hex
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (day, visitor_hash)
);
```

> [!WARNING]
> - **Không dùng `CHAR(64)`.** Entity map `String` thành `varchar`, và `spring.jpa.hibernate.ddl-auto=validate` từ chối cột `bpchar`:
>   `Schema-validation: wrong column type … found [bpchar (Types#CHAR)], but expecting [varchar(64)]`
>   Khi đó ứng dụng **không khởi động được**. Lỗi này đã tái hiện thực tế.
> - **Không tạo index riêng trên `day`.** Cột `day` đứng đầu primary key `(day, …)` nên truy vấn theo khoảng ngày đã dùng được PK. Index thừa chỉ làm chậm mỗi lần ghi page view.

---

## 2. Package & Class Architecture

Toàn bộ code mới nằm trong package: `vn.toneshift.api.analytics`

```
backend/src/main/java/vn/toneshift/api/analytics/
├── config/
│   └── AnalyticsProperties.java             # app.analytics (zone, hash-salt); secret nội bộ nằm ở config/InternalSecurityProperties
├── dto/
│   ├── RecordPageViewRequest.java           # DTO nhận từ internal route
│   ├── VisitStatsResponse.java              # Response cho GET /api/admin/analytics/visits
│   ├── VisitTotals.java                     # Thẻ tổng hợp (totals)
│   ├── DailyStatItem.java                   # Dòng thống kê từng ngày
│   ├── TopPagesResponse.java                # Response cho GET /api/admin/analytics/top-pages
│   └── TopPageItem.java                     # Dòng top trang
├── entity/
│   ├── DailyVisitStats.java                 # Entity JPA ánh xạ bảng daily_visit_stats
│   ├── DailyPageView.java                   # Entity JPA ánh xạ bảng daily_page_views
│   ├── DailyPageViewId.java                 # Composite ID (day, path)
│   ├── DailyVisitor.java                    # Entity JPA ánh xạ bảng daily_visitors
│   └── DailyVisitorId.java                  # Composite ID (day, visitor_hash)
├── repository/
│   ├── DailyVisitStatsRepository.java       # Truy vấn & native atomic upsert
│   ├── DailyPageViewRepository.java        # Truy vấn & native atomic upsert
│   └── DailyVisitorRepository.java         # Insert on conflict do nothing & dọn rác
├── service/
│   ├── VisitTrackingService.java            # Ghi nhận lượt xem, hash, debounce, upsert
│   ├── AnalyticsQueryService.java           # Truy vấn dữ liệu cho admin, zero-fill ngày thiếu
│   ├── PathNormalizer.java                  # Chuẩn hóa path động thành template (:slug, :code)
│   └── AnalyticsCleanupJob.java             # Scheduled job dọn daily_visitors > 3 ngày
└── web/
    ├── InternalAnalyticsController.java     # POST /api/internal/analytics/page-views
    └── AdminAnalyticsController.java        # GET /api/admin/analytics/*
```

---

## 3. Configuration Properties

Tạo file: `backend/src/main/java/vn/toneshift/api/analytics/config/AnalyticsProperties.java`

```java
package vn.toneshift.api.analytics.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.time.ZoneId;

@Validated
@ConfigurationProperties(prefix = "app.analytics")
public record AnalyticsProperties(
        @NotNull ZoneId zone,
        @NotBlank @Size(min = 32, message = "ANALYTICS_HASH_SALT phải có độ dài tối thiểu 32 ký tự")
        String hashSalt) {
}
```

Cập nhật `backend/src/main/resources/application.yml`:
```yaml
app:
  analytics:
    zone: ${ANALYTICS_ZONE:Asia/Ho_Chi_Minh}
    hash-salt: ${ANALYTICS_HASH_SALT}
```

---

## 4. DTO Contract & Model Signatures

### 4.1 Request & Response DTOs

```java
// RecordPageViewRequest.java
package vn.toneshift.api.analytics.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RecordPageViewRequest(
        @NotBlank(message = "Path không được để trống")
        @Size(max = 200, message = "Path tối đa 200 ký tự")
        String path) {
}
```

```java
// VisitStatsResponse.java & các bản ghi liên quan
package vn.toneshift.api.analytics.dto;

import java.time.LocalDate;
import java.util.List;

public record VisitStatsResponse(
        LocalDate from,
        LocalDate to,
        String zone,
        VisitTotals totals,
        List<DailyStatItem> days) {
}

public record VisitTotals(
        long totalPageViews,
        long totalUniqueVisitors,
        double averageViewsPerDay) {
}

public record DailyStatItem(
        LocalDate date,
        long pageViews,
        long uniqueVisitors) {
}

// TopPagesResponse.java & TopPageItem.java
package vn.toneshift.api.analytics.dto;

import java.util.List;

public record TopPagesResponse(
        List<TopPageItem> pages) {
}

public record TopPageItem(
        String path,
        long pageViews,
        double percentage) {
}
```

---

## 5. Core Services Logic

### 5.1 `PathNormalizer.java`

Trách nhiệm: nhận chuỗi `rawPath` từ request, chuẩn hoá và gom các đường dẫn động thành template để bảng `daily_page_views` không phình to.

Quy tắc đã triển khai, theo thứ tự:
1. `null`/rỗng trả `/`.
2. Cắt query (`?`) và hash (`#`).
3. Thêm `/` đầu nếu thiếu.
4. Gộp nhiều `/` liên tiếp.
5. Cắt còn 200 ký tự.
6. Bỏ `/` cuối (trừ path `/`).
7. Path không khớp `^(/[A-Za-z0-9._~-]+)*/?$` hoặc có segment `.`/`..` trả hằng số `PathNormalizer.OTHER` (`"(other)"`).
   - Bất kỳ ai cũng POST được path tuỳ ý vào route tracking, nên không để chuỗi rác thành dòng riêng.
8. Gom `/s/{code}` thành `/s/:code`, `/community/{slug}` thành `/community/:slug`.

Code tham khảo ban đầu bên dưới **chưa có bước 4, 6, 7**. Xem bản đã triển khai trong `analytics/service/PathNormalizer.java`.

```java
package vn.toneshift.api.analytics.service;

import org.springframework.stereotype.Component;

import java.util.regex.Pattern;

@Component
public class PathNormalizer {

    private static final Pattern SHARE_PATTERN = Pattern.compile("^/s/[A-Za-z0-9_-]+$");
    private static final Pattern COMMUNITY_PATTERN = Pattern.compile("^/community/[A-Za-z0-9_.-]+$");

    public String normalize(String rawPath) {
        if (rawPath == null || rawPath.isBlank()) {
            return "/";
        }
        // Tách query string hoặc hash nếu còn sót
        String path = rawPath.split("\\?")[0].split("#")[0].trim();
        if (!path.startsWith("/")) {
            path = "/" + path;
        }
        // Rút gọn nếu dài quá 200 ký tự
        if (path.length() > 200) {
            path = path.substring(0, 200);
        }
        // Gom route động
        if (SHARE_PATTERN.matcher(path).matches()) {
            return "/s/:code";
        }
        if (COMMUNITY_PATTERN.matcher(path).matches()) {
            return "/community/:slug";
        }
        return path;
    }
}
```

### 5.2 `VisitTrackingService.java`

Logic ghi nhận một lượt xem:
1. Chuẩn hóa path bằng `PathNormalizer`.
2. Kiểm tra chống spam (Debounce): Dùng `RateLimiter.tryGate(deviceId + ":" + normalizedPath, Duration.ofSeconds(30))`. Nếu vi phạm (gọi lại quá nhanh) $\rightarrow$ thoát sớm mà không ghi nhận DB.
3. Xác định ngày thống kê `today = LocalDate.now(clock.withZone(properties.zone()))`.
4. Tính toán `visitor_hash = HashUtils.hmacSha256(properties.hashSalt(), today + "|" + effectiveIdentity)`:
   - `effectiveIdentity`: Ưu tiên `ClientContext.deviceId()`. Nếu client không có cookie Device ID, dùng `ClientContext.ip() + "|" + userAgent`.
5. Thực hiện Atomic Transaction:
   - Bước a: Thực hiện native SQL chèn vào `daily_visitors` với `ON CONFLICT DO NOTHING`. Đọc số dòng bị ảnh hưởng (`affectedRows`).
     - Nếu `affectedRows > 0`: Khách này là khách duy nhất mới trong ngày $\rightarrow$ `uniqueIncrement = 1`.
     - Nếu `affectedRows == 0`: Khách này đã ghé thăm trước đó trong ngày $\rightarrow$ `uniqueIncrement = 0`.
   - Bước b: Upsert vào bảng `daily_visit_stats`:
     ```sql
     INSERT INTO daily_visit_stats (day, page_views, unique_visitors, updated_at)
     VALUES (:day, 1, :uniqueIncrement, now())
     ON CONFLICT (day) DO UPDATE
     SET page_views = daily_visit_stats.page_views + 1,
         unique_visitors = daily_visit_stats.unique_visitors + :uniqueIncrement,
         updated_at = now();
     ```
   - Bước c: Upsert vào bảng `daily_page_views`:
     Kiểm tra số lượng path đã lưu trong ngày hôm nay: nếu đã đạt ngưỡng 500 path khác nhau và path hiện tại chưa tồn tại trong DB, gom path vào `(other)`.
     ```sql
     INSERT INTO daily_page_views (day, path, page_views, updated_at)
     VALUES (:day, :path, 1, now())
     ON CONFLICT (day, path) DO UPDATE
     SET page_views = daily_page_views.page_views + 1,
         updated_at = now();
     ```

### 5.3 `AnalyticsQueryService.java`

Logic truy vấn dữ liệu cho Admin:
- Validate tham số `from` và `to`:
  - Mặc định: `to = today`, `from = today.minusDays(29)` (30 ngày).
  - Kiểm tra: `from` không được lớn hơn `to`.
  - Giới hạn: Số ngày giữa `from` và `to` không quá 366 ngày (tránh quét cạn bộ nhớ).
- Truy vấn DB: Lấy toàn bộ record trong bảng `daily_visit_stats` từ `from` đến `to`.
- **Zero-filling**: Dùng vòng lặp từ ngày `from` đến ngày `to`:
  - Ngày nào DB có record $\rightarrow$ lấy dữ liệu thực tế.
  - Ngày nào DB chưa có record $\rightarrow$ tạo `DailyStatItem(currentDate, 0L, 0L)`.
- Tính toán `totals`:
  - `totalPageViews = sum(pageViews)`
  - `totalUniqueVisitors = sum(uniqueVisitors)` (tổng cộng dồn các ngày)
  - `averageViewsPerDay = totalPageViews / số ngày`
- Truy vấn Top Pages:
  - `SELECT path, SUM(page_views) as views FROM daily_page_views WHERE day BETWEEN :from AND :to GROUP BY path ORDER BY views DESC LIMIT :limit`
  - Tính tỷ lệ phần trăm: `percentage = (pageViews / totalViews) * 100` (làm tròn 1 chữ số thập phân).

### 5.4 `AnalyticsCleanupJob.java`

Dọn dẹp bảng `daily_visitors` định kỳ (tương tự mẫu `TokenCleanupJob.java`):

```java
package vn.toneshift.api.analytics.service;

import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import vn.toneshift.api.analytics.config.AnalyticsProperties;
import vn.toneshift.api.analytics.repository.DailyVisitorRepository;
import vn.toneshift.api.common.logging.AppLog;

import java.time.Clock;
import java.time.LocalDate;

@Component
@RequiredArgsConstructor
public class AnalyticsCleanupJob {

    private static final AppLog log = AppLog.get(AnalyticsCleanupJob.class);
    private static final int RETENTION_DAYS = 3;
    private static final long RUN_INTERVAL_MS = 24 * 60 * 60 * 1000L; // 1 lần mỗi ngày

    private final DailyVisitorRepository dailyVisitors;
    private final AnalyticsProperties properties;
    private final Clock clock;

    @Scheduled(fixedDelay = RUN_INTERVAL_MS, initialDelay = 60_000L)
    @Transactional
    public void cleanupOldVisitors() {
        LocalDate cutoffDay = LocalDate.now(clock.withZone(properties.zone())).minusDays(RETENTION_DAYS);
        int deletedCount = dailyVisitors.deleteByDayBefore(cutoffDay);
        if (deletedCount > 0) {
            log.info("Dọn dẹp analytics: Đã xóa {} bản ghi visitor hash cũ hơn ngày {}", deletedCount, cutoffDay);
        }
    }
}
```

---

## 6. Controller & Security Integration

### 6.1 `InternalAnalyticsController.java`

Endpoint tiếp nhận lượt xem từ server Next.js:
- Đường dẫn: `POST /api/internal/analytics/page-views`
- Request Body: `RecordPageViewRequest`
- Response: HTTP `204 No Content`
- Bảo vệ: endpoint nằm dưới `/api/internal/**`, yêu cầu secret nội bộ `X-Internal-Secret`.
  - Secret thiếu/sai → HTTP `404` (`ErrorResponse`, `code = NOT_FOUND`) để giấu sự tồn tại của endpoint.
  - **Hai lớp kiểm tra:**
    1. `ClientContextFilter` chặn sớm, so khớp trên path đã decode.
    2. Controller kiểm lại `ClientContext.trusted()` và ném `NotFoundException`.
  - Cần lớp thứ hai vì route này là `permitAll` trong `PublicEndpoints`: secret là thứ duy nhất đứng trước nó.
- `User-Agent` dùng để tính danh tính dự phòng (khi không có cookie thiết bị) là UA **của trình duyệt** do route `/api/track` chuyển tiếp, không phải UA của server Next.
- Các method `@Modifying` trong 3 repository đều có `@Transactional`:
  - Gọi bên trong `VisitTrackingService` thì gộp vào transaction của service.
  - Gọi trực tiếp (job, test) cũng không lỗi `TransactionRequiredException`.

### 6.2 `AdminAnalyticsController.java`

Endpoint cung cấp dữ liệu cho Admin Dashboard:
- `GET /api/admin/analytics/visits?from=2026-10-01&to=2026-10-24` $\rightarrow$ trả về `VisitStatsResponse`.
- `GET /api/admin/analytics/top-pages?from=2026-10-01&to=2026-10-24&limit=10` $\rightarrow$ trả về `TopPagesResponse`.
- Phân quyền: Đã được bảo vệ tự động bởi `SecurityConfig.java`:
  ```java
  .requestMatchers("/api/admin/**").hasRole("ADMIN")
  ```

---

## 7. Step-by-Step Implementation Checklist

| Module | File | Logic cốt lõi / Edge case cần bẫy |
|---|---|---|
| `analytics` | `db/migration/V3__visit_analytics.sql` | Tạo 3 bảng `daily_visit_stats`, `daily_page_views`, `daily_visitors` kèm primary key và index. |
| `analytics` | `config/AnalyticsProperties.java` | Binding `app.analytics` (`zone`, `hashSalt`), validate `@NotBlank @Size(min=32)`. |
| `analytics` | `entity/*`, `repository/*` | Entities JPA và các câu Native Query atomic upsert (`ON CONFLICT DO UPDATE`). |
| `analytics` | `service/PathNormalizer.java` | Chuẩn hóa regex cho `/s/:code`, `/community/:slug`, cắt query/hash. |
| `analytics` | `service/VisitTrackingService.java` | Chống spam 30s (`tryGate`), hash HMAC-SHA256, upsert atomic trong 1 transaction. |
| `analytics` | `service/AnalyticsQueryService.java` | Validate ngày (`from <= to`, max 366d), zero-filling các ngày trống, tính totals & percentage. |
| `analytics` | `service/AnalyticsCleanupJob.java` | Job `@Scheduled` xóa `daily_visitors` cũ hơn 3 ngày. |
| `analytics` | `web/InternalAnalyticsController.java` | `POST /api/internal/analytics/page-views`, validate DTO, trả 204. |
| `analytics` | `web/AdminAnalyticsController.java` | `GET /api/admin/analytics/visits`, `GET /api/admin/analytics/top-pages`. |
| `security`  | `security/PublicEndpoints.java` | Cho phép `/api/internal/**` đi qua Security chain để Filter nội bộ tự xử lý kiểm tra secret. |

- [ ] Viết migration SQL `V3__visit_analytics.sql`.
- [ ] Tạo các entity, repository, DTO của package `vn.toneshift.api.analytics`.
- [ ] Triển khai `PathNormalizer` và Unit test các trường hợp regex.
- [ ] Triển khai `VisitTrackingService` với atomic upsert và test chống race condition.
- [ ] Triển khai `AnalyticsQueryService` với logic zero-filling ngày trống.
- [ ] Tạo `AnalyticsCleanupJob` và cấu hình `@EnableScheduling` (đã có sẵn trong dự án).
- [ ] Tạo `InternalAnalyticsController` và `AdminAnalyticsController`.
- [ ] Cập nhật `PublicEndpoints.java` và tích hợp `ClientContextFilter`.

---

## 8. Testing Plan

### 8.1 Unit Tests
- `PathNormalizerTest`:
  - Test `/s/XyZ12345` $\rightarrow$ `/s/:code`
  - Test `/community/bai-hat-hay` $\rightarrow$ `/community/:slug`
  - Test `/converter?key=C#chords` $\rightarrow$ `/converter`
  - Test chuỗi rỗng / null $\rightarrow$ `/`
  - Test chuỗi siêu dài (>200 ký tự) $\rightarrow$ cắt đúng 200 ký tự.
- `AnalyticsQueryServiceTest`:
  - Test trường hợp DB không có dòng nào trong 7 ngày $\rightarrow$ trả về đúng 7 phần tử với `pageViews = 0, uniqueVisitors = 0`.
  - Test trường hợp `from > to` $\rightarrow$ ném `ValidationException` (HTTP 400).
  - Test trường hợp khoảng thời gian 400 ngày $\rightarrow$ ném lỗi vượt quá 366 ngày.

### 8.2 Integration Tests (`MockMvc` + Testcontainers)

> [!IMPORTANT]
> **Ngày trong test phải tính theo `AnalyticsProperties.zone()`** (inject `Clock` + `AnalyticsProperties`), không dùng `LocalDate.now()`.
> - Service chốt ngày theo `Asia/Ho_Chi_Minh`.
> - CI chạy UTC sẽ tra nhầm ngày trong khung 17:00–24:00 UTC và test fail ngẫu nhiên.
>
> Device id trong test phải là UUID hợp lệ, vì `ClientContextFilter` bỏ qua giá trị khác.
Tạo file: `backend/src/test/java/vn/toneshift/api/analytics/VisitAnalyticsIntegrationTest.java` (kế thừa `AbstractIntegrationTest`):
1. **Test Ghi nhận & Khử trùng Unique Visitor**:
   - Gửi 3 request cùng `X-Device-Id: did-1` tới `/api/internal/analytics/page-views` cho 3 path khác nhau (`/`, `/converter`, `/community`).
   - Kết quả: `daily_visit_stats` ghi nhận `page_views = 3`, nhưng `unique_visitors = 1`.
2. **Test Chống Refresh Spam**:
   - Gửi 2 request liên tiếp trong 2 giây cùng `X-Device-Id: did-1` và cùng path `/converter`.
   - Kết quả: `page_views` chỉ tăng 1, request thứ 2 bị bỏ qua bởi `tryGate`.
3. **Test Phân quyền Admin**:
   - Gửi request `GET /api/admin/analytics/visits` không có token $\rightarrow$ 401 Unauthorized.
   - Gửi request với token của user thông thường (`ROLE_USER`) $\rightarrow$ 403 Forbidden.
   - Gửi request với token của admin (`ROLE_ADMIN`) $\rightarrow$ 200 OK với đầy đủ dữ liệu thống kê.
4. **Test Dọn dẹp Dữ liệu**:
   - Chèn thủ công các bản ghi vào `daily_visitors` với ngày của 4 ngày trước.
   - Kích hoạt `AnalyticsCleanupJob.cleanupOldVisitors()`.
   - Xác nhận các bản ghi cũ bị xóa sạch, các bản ghi trong vòng 3 ngày giữ nguyên.

---

## 9. Definition of Done (DoD)

- [ ] Lệnh `./mvnw test` chạy thành công 100% không có lỗi (bao gồm cả Testcontainers).
- [ ] Không có câu lệnh SQL nào gây Full Table Scan trên bảng lớn (mọi truy vấn đều bám theo index `day`).
- [ ] Upsert hoạt động chính xác khi có 50 thread đồng thời ghi nhận page view (không bị `Deadlock` hay `Unique constraint violation`).
