# 10 – Rate Limit v2 & Client Identity Architecture

> **Tài liệu thiết kế kiến trúc Rate Limit Đa tầng (Multi-tier Rate Limiting) và Nhận diện Danh tính Client**  
> Dành cho Backend & Frontend Architects/Engineers đọc và triển khai độc lập.

---

## 1. Phân tích Lỗi Nghiêm trọng Đang Tồn Tại (P0 Issue)

> [!CAUTION]
> ### LỖI P0: Rate Limit Hiện tại Chặn Toàn Toàn bộ Người dùng Khi Có 1 Kẻ Spam
>
> **Hiện trạng**:
> 1. Trong Next.js, form đăng nhập và đăng ký (`frontend/app/(auth)/actions.ts`) sử dụng **Server Actions**, chạy trên server Node.js.
> 2. Các Server Action này gọi sang backend Java thông qua hàm `apiFetch` (`frontend/lib/api-client.ts`). Hiện tại, `apiFetch` **không chuyển tiếp bất kỳ header nào về IP hay Device của người dùng thật**.
> 3. Phía backend Spring Boot, lớp `RateLimitFilter` (`backend/.../common/web/RateLimitFilter.java`) đang xác định danh tính client bằng:
>    ```java
>    private String clientIp(HttpServletRequest request) {
>        return request.getRemoteAddr();
>    }
>    ```
> 4. **Hậu quả trên Production**:
>    - Khi triển khai qua Docker trên VPS, mọi request từ Server Action của Next.js gọi sang Spring Boot đều có `request.getRemoteAddr()` là **địa chỉ IP của container Next.js** (ví dụ `172.18.0.3` hoặc `127.0.0.1`).
>    - Toàn bộ người dùng truy cập web đều **dùng chung một IP duy nhất** dưới góc nhìn của Backend.
>    - Cấu hình `loginPerMinute: 10` thực chất biến thành: **Toàn hệ thống chỉ cho phép đăng nhập tối đa 10 lần/phút!**
>    - Chỉ cần 1 kẻ tấn công hoặc 1 người dùng nhập sai mật khẩu 10 lần trong 1 phút, **tất cả người dùng khác trên toàn cầu đều bị chặn đăng nhập với lỗi 429 RATE_LIMITED** (Denial of Service diện rộng).

---

## 2. Kiến trúc Nhận diện Danh tính Client (Client Identity Flow)

Để giải quyết triệt để lỗi P0 và tạo nền tảng vững chắc cho cả Rate Limit lẫn Thống kê Truy cập (Analytics), hệ thống thiết lập chuỗi nhận diện danh tính 3 lớp có xác thực tin cậy:

```mermaid
flowchart LR
    Browser[Browser / Khách thật] -->|1. HTTP Request| Nginx[Nginx Reverse Proxy]
    Nginx -->|2. Ghi đè X-Real-IP| Next[Next.js Server / BFF]
    Next -->|3. Gắn X-Internal-Secret, X-Client-IP, X-Device-Id| Spring[Spring Boot Container]

    subgraph Docker Network Nội Bộ
        Next
        Spring
    end
```

### 2.1 Lớp 1: Nginx (Cửa ngõ Internet)
- Nginx là thành phần duy nhất tiếp xúc trực tiếp với IP công khai của Client.
- **Bắt buộc ghi đè** các header IP để ngăn chặn client tự ý giả mạo (IP Spoofing):
  ```nginx
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $remote_addr;
  ```
- Nginx tích hợp lớp `limit_req` đầu tiên để chống các đợt tấn công ngập lụt kết nối (Volumetric DDoS) ở tầng mạng trước khi request chạm vào Node.js.

### 2.2 Lớp 2: Next.js Server & `apiFetch`
- **Cookie Thiết bị (`ts_did`)**: Next.js `proxy.ts` tự động phát hành cookie `ts_did` (UUID v4, HttpOnly, 1 năm) cho client.
- **Chuyển tiếp qua `apiFetch` (`frontend/lib/api-client.ts`)**:
  Mọi request từ server Next.js gọi sang Spring Boot đều tự động đọc từ `next/headers` và gắn 3 headers:
  1. `X-Internal-Secret`: Giá trị bí mật nội bộ (`INTERNAL_API_SECRET`), chỉ Next.js và Spring Boot biết.
  2. `X-Client-IP`: Địa chỉ IP thật của người dùng lấy từ header `x-real-ip`.
  3. `X-Device-Id`: Mã thiết bị lấy từ cookie `ts_did`.

### 2.3 Lớp 3: Backend `ClientContextFilter` (`common/web/`)
Filter `ClientContextFilter` chạy đầu tiên trong chuỗi Servlet (`@Order(Ordered.HIGHEST_PRECEDENCE + 5)`), trước `RateLimitFilter`:
- Đọc header `X-Internal-Secret` và so sánh với `app.security.internal-secret` (env `INTERNAL_API_SECRET`, binding qua `InternalSecurityProperties`) bằng `MessageDigest.isEqual` (chống timing attack).
- **Nếu Secret khớp**: tin `X-Client-IP` làm IP client; nhận `X-Device-Id` nếu đúng định dạng UUID, sai định dạng thì bỏ qua.
- **Nếu Secret sai hoặc thiếu**: dùng `request.getRemoteAddr()` làm IP, `deviceId = null`.
- **Route `/api/internal/**` thiếu/sai secret** → trả 404 JSON chuẩn (`ErrorResponse`, `code = NOT_FOUND`) qua `ApiErrorWriter`.
  - **Không dùng `response.sendError(404)`**: container sẽ forward sang `/error`, request đó đi lại qua Spring Security và bị trả 401, làm lộ sự tồn tại của endpoint.
- Lưu `ClientContext(String ip, String deviceId, boolean trusted)` vào request attribute. `trusted = secret khớp`.
  - `InternalAnalyticsController` kiểm lại `trusted` (phòng thủ lớp 2), vì `/api/internal/**` là `permitAll` trong `PublicEndpoints`.

> [!IMPORTANT]
> **So khớp đường dẫn phải dùng path đã decode** (`RequestPaths.of(request)` → `UrlPathHelper.getPathWithinApplication`), **không dùng `getRequestURI()`**.
> - `getRequestURI()` chưa decode. Nếu dùng nó:
>   - `/api/%69nternal/...` lọt qua kiểm tra secret.
>   - `/api/auth/l%6Fgin` bị tính theo giới hạn ghi mặc định 120/phút thay vì 10/phút.
> - Trong khi đó Spring MVC và Spring Security vẫn decode và route các path này tới đúng handler.
> - `RateLimitFilter`, `UserRateLimitFilter` và `ClientContextFilter` đều dùng `RequestPaths.of`.

---

## 3. Thiết kế Rate Limit v2 (`vn.toneshift.api.common.ratelimit`)

### 3.1 Cấu trúc Cấu hình (`config/RateLimitProperties.java`)

`RateLimitProperties` (prefix `app.rate-limit`) là một record phẳng: mỗi giới hạn là 1 field `int` có `@Min(1)` và `@DefaultValue`. Chọn dạng phẳng thay cho cấu trúc `Map` rule động vì:
- dễ override bằng biến môi trường;
- sai tên property thì báo lỗi ngay khi khởi động.

| Property (`app.rate-limit.*`) | Mặc định | Biến môi trường |
|---|---|---|
| `login-per-minute` / `login-per-minute-device` | 10 / 10 | `RATE_LIMIT_LOGIN_IP_PER_MIN` / `APP_RATELIMIT_LOGINPERMINUTEDEVICE` |
| `register-per-minute` / `register-per-minute-device` / `register-per-hour-ip` | 5 / 5 / 20 | `RATE_LIMIT_REGISTER_IP_PER_MIN` / `APP_RATELIMIT_REGISTERPERMINUTEDEVICE` / `APP_RATELIMIT_REGISTERPERHOURIP` |
| `forgot-password-per-minute` / `forgot-password-per-minute-device` | 5 / 5 | `RATE_LIMIT_FORGOT_IP_PER_MIN` / `APP_RATELIMIT_FORGOTPASSWORDPERMINUTEDEVICE` |
| `oauth-per-minute-ip` / `oauth-per-minute-device` | 20 / 20 | `APP_RATELIMIT_OAUTHPERMINUTEIP` / `…DEVICE` |
| `refresh-per-minute-ip` / `refresh-per-minute-device` | 30 / 30 | `APP_RATELIMIT_REFRESHPERMINUTEIP` / `…DEVICE` |
| `track-per-minute-ip` / `track-per-minute-device` | 120 / 60 | `APP_RATELIMIT_TRACKPERMINUTEIP` / `…DEVICE` |
| `default-write-per-minute-ip` / `-device` / `-user` | 120 / 60 / 60 | `APP_RATELIMIT_DEFAULTWRITEPERMINUTEIP` / … |
| `default-read-per-minute-ip` / `-device` / `-user` | 600 / 300 / 300 | `APP_RATELIMIT_DEFAULTREADPERMINUTEIP` / … |
| `admin-analytics-per-minute-user` | 60 | `APP_RATELIMIT_ADMINANALYTICSPERMINUTEUSER` |
| `login-account-per-hour` | 20 | `APP_RATELIMIT_LOGINACCOUNTPERHOUR` |

**Cách đặt tên biến môi trường:**
- Có 3 biến tên ngắn `RATE_LIMIT_*_IP_PER_MIN`, được khai báo placeholder trong `application.yml`.
- Các giới hạn còn lại dùng relaxed binding của Spring Boot: viết hoa, bỏ dấu `-`, đổi `.` thành `_`, ví dụ `APP_RATELIMIT_REGISTERPERHOURIP=50`.

### 3.2 Bảng Quy tắc Giới hạn Mặc định (Default Rate Limit Rules)

Mọi cấu hình đều có thể điều chỉnh qua biến môi trường (bảng 3.1):

| Rule ID | Method & Pattern | IP Limit | Device Limit | User Limit | Mục đích bảo vệ |
|---|---|---|---|---|---|
| `login` | `POST /api/auth/login` | 10 / phút | 10 / phút | — | Chống brute-force mật khẩu |
| `register` | `POST /api/auth/register` | 5 / phút, 20 / giờ | 5 / phút | — | Chống tạo tài khoản rác hàng loạt |
| `forgot-password`| `POST /api/auth/forgot-password`| 5 / phút | 5 / phút | — | Chống spam gửi mail reset mật khẩu |
| `oauth` | `POST /api/auth/oauth/**` | 20 / phút | 20 / phút | — | Chống lạm dụng xác thực Google |
| `refresh` | `POST /api/auth/refresh` | 30 / phút | 30 / phút | — | Chống flood xoay vòng refresh token |
| `track` | `POST /api/internal/analytics/page-views` | 120 / phút | 60 / phút | — | Chống spam làm sai lệch thống kê |
| `write-default` | `POST,PUT,PATCH,DELETE /**` | 120 / phút | 60 / phút | 60 / phút | Giới hạn chung cho mọi thao tác ghi |
| `read-default` | `GET /**` | 600 / phút | 300 / phút | 300 / phút | Giới hạn chung cho mọi thao tác đọc |
| `admin-analytics`| `GET /api/admin/analytics/**` | — | — | 60 / phút | Bảo vệ tài nguyên tính toán báo cáo |

### 3.3 Hai Filter Độc lập (Two Filter Strategy)

```mermaid
flowchart TD
    Req[Incoming HTTP Request] --> CCF[1. ClientContextFilter: Xác thực IP & Device]
    CCF --> RLF[2. RateLimitFilter: Kiểm tra IP & DEVICE]
    RLF -- Vượt ngưỡng --> Err429A[Trả 429 Too Many Requests]
    RLF -- Hợp lệ --> Sec[3. Spring Security Filter Chain: JWT Auth]
    Sec --> URLF[4. UserRateLimitFilter: Kiểm tra USER name]
    URLF -- Vượt ngưỡng --> Err429B[Trả 429 Too Many Requests]
    URLF -- Hợp lệ --> Ctrl[5. Rest Controller]
```

1. **`RateLimitFilter` (Chạy trước Security Chain, `@Order(Ordered.HIGHEST_PRECEDENCE + 10)`)**:
   - Chỉ kiểm tra 2 chiều: `IP` và `DEVICE`.
   - Chặn đứng các cuộc tấn công DDoS, quét mật khẩu ngay từ cửa vào mà không làm tiêu tốn CPU giải mã JWT hay truy vấn database.
2. **`UserRateLimitFilter` (Chạy trong Security Chain, sau `BearerTokenAuthenticationFilter`)**:
   - Được gắn vào filter chain thông qua `SecurityConfig.java`:
     ```java
     http.addFilterAfter(userRateLimitFilter, BearerTokenAuthenticationFilter.class);
     ```
   - **Bắt buộc tắt auto-registration**: mọi bean `Filter` đều được Spring Boot tự đăng ký làm servlet filter. `SecurityConfig` khai báo `FilterRegistrationBean<UserRateLimitFilter>` với `setEnabled(false)`, để filter chỉ chạy trong security chain, nơi đã có `Authentication`.
   - Lấy danh tính người dùng đã xác thực từ `SecurityContextHolder.getContext().getAuthentication().getName()`.
   - Nếu là Guest (chưa đăng nhập), bỏ qua chiều `USER`.
   - Nếu đã đăng nhập, áp dụng bucket theo `userId`. Ngăn chặn người dùng đã đăng nhập dùng script spam bình luận, like, tạo bài hát...

> [!IMPORTANT]
> **Cách áp rule:**
> - **Mỗi request chỉ khớp 1 rule** theo thứ tự ưu tiên: rule riêng (login, register, …, track) trước, rule mặc định ghi/đọc sau. Rule riêng **thay thế** rule mặc định chứ không cộng dồn.
> - Trong rule đó, request phải qua **mọi chiều có dữ liệu**: IP luôn có, Device khi có device id, User ở `UserRateLimitFilter` khi đã đăng nhập. Bucket nào cạn thì trả 429 ngay.
> - Register có thêm cửa sổ 1 giờ theo IP.

---

## 4. Chống Tấn công Dò Mật khẩu Theo Tài khoản (`LoginAttemptGuard`)

Ngoài việc giới hạn theo IP và Thiết bị, kẻ tấn công có thể sử dụng mạng Botnet phân tán (hàng nghìn IP khác nhau) để cùng dò mật khẩu của **1 tài khoản email cụ thể** (Distributed Brute Force / Credential Stuffing).

### 4.1 Giải pháp: `LoginAttemptGuard` tại Service Layer
- **Không xử lý trong Filter**: Do body request là InputStream chỉ đọc được 1 lần, việc đọc email trong filter sẽ làm hỏng dữ liệu của Spring MVC Controller.
- **Triển khai tại `AuthService.login()`** (`auth/service/LoginAttemptGuard.java`):
  1. **Key:** `accountKey = HashUtils.sha256Hex(email.trim().toLowerCase(Locale.ROOT))`. Không lưu email thô.
  2. **Chỉ đếm lần sai.**
     - `checkAllowed(email)` chạy trước khi so mật khẩu và chỉ **ước lượng** (`estimateAbilityToConsume`), không tiêu token.
     - `recordFailure(email)` tiêu 1 token khi sai mật khẩu hoặc email không tồn tại.
     - `recordSuccess(email)` xoá bucket.
  3. **Giới hạn:** tối đa `app.rate-limit.login-account-per-hour` lần sai/giờ (mặc định 20, env `APP_RATELIMIT_LOGINACCOUNTPERHOUR`), refill dần trong 1 giờ.
  4. **Khi vượt ngưỡng:**
     - Không so mật khẩu.
     - Log WARN kèm hash email.
     - Ném `RateLimitedException(retryAfterSeconds)`. `GlobalExceptionHandler` trả 429 kèm `Retry-After`.
  5. **Bộ nhớ:** bucket nằm trong map LRU riêng (10.000 tài khoản), tách khỏi map của `RateLimiter`. Nhờ vậy lưu lượng đọc thông thường không đẩy được bộ đếm tài khoản ra khỏi bộ nhớ.

> [!WARNING]
> **Đánh đổi đã chấp nhận:** kẻ tấn công có thể cố tình nhập sai 20 lần để khoá đăng nhập bằng mật khẩu của một nạn nhân trong tối đa 1 giờ.
> - Nạn nhân vẫn đăng nhập được bằng Google.
> - Nếu cần chặt hơn, nâng cấp sau: khoá theo cặp `(email, device)` với ngưỡng thấp, và chỉ khoá toàn tài khoản ở ngưỡng cao hơn hoặc kèm CAPTCHA.

---

## 5. Chuẩn Hóa Phản Hồi 429 & Tích Hợp Frontend

### 5.1 Headers Phản hồi Khi Bị Chặn
Khi một request bị từ chối do vượt rate limit, backend trả về mã HTTP `429 Too Many Requests` với các header tiêu chuẩn:
- `Retry-After: <số giây còn lại>`: Số giây client cần đợi trước khi có thể thử lại.
- `X-RateLimit-Limit: <n>`: Định mức tối đa của bucket.
- `X-RateLimit-Remaining: 0`: Số token còn lại trong cửa sổ hiện tại.
- Body sử dụng `ApiErrorWriter` trả về JSON `ErrorResponse` chuẩn (`code = "RATE_LIMITED"`).

### 5.2 Xử lý Phía Frontend (`frontend/lib/api-client.ts`)
Cập nhật class `ApiError` để bóc tách thông tin `retryAfterSeconds` từ response header:

```typescript
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fieldErrors: FieldErrorItem[] = [],
    public readonly retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}
```

Trong `apiFetch`:
```typescript
if (!res.ok) {
  const retryAfterHeader = res.headers.get("Retry-After");
  const retryAfterSeconds = retryAfterHeader ? parseInt(retryAfterHeader, 10) : undefined;

  throw new ApiError(
    res.status,
    body?.code ?? "UNKNOWN_ERROR",
    body?.message ?? "Đã xảy ra lỗi không xác định",
    body?.errors ?? [],
    retryAfterSeconds
  );
}
```

### 5.3 Trải nghiệm Người dùng trên Form Đăng nhập / Đăng ký
Trong `frontend/app/(auth)/actions.ts` và các form client:
- Khi nhận được `ApiError` có `code === "RATE_LIMITED"`:
  Hiển thị thông báo thân thiện: `"Bạn đã thao tác quá nhanh hoặc thử quá nhiều lần. Vui lòng thử lại sau ${retryAfterSeconds} giây."`.
- Có thể kết hợp vô hiệu hóa (disable) nút Submit kèm bộ đếm ngược thời gian thực (Countdown Timer).

---

## 6. Giới hạn Bộ nhớ & Lộ trình Nâng cấp (Scalability)

### 6.1 Giới hạn Hiện tại (In-Memory Single Instance)
- **Thư viện:** bộ đếm dùng `bucket4j_jdk17-core` (đã có sẵn trong `pom.xml`).
- **`RateLimiter` có 2 map LRU riêng**, mỗi map tối đa 10.000 key (`LinkedHashMap` access-order bọc `Collections.synchronizedMap`):
  - `buckets`: bucket rate limit theo `rule:dimension:value`.
  - `gateTimestamps`: dùng cho `tryGate` (chống đếm trùng page view trong 30 giây).
  - Gate tách riêng để lượng lớn cặp `device × path` không đẩy bucket rate limit ra khỏi bộ nhớ.
- **Khi đầy:** key ít dùng nhất bị loại. Bucket bị loại coi như được reset, nên số lượng key đang hoạt động quá lớn sẽ làm giới hạn lỏng đi.
- **Phạm vi phù hợp:** MVP chạy 1 instance trên 1 VPS.

### 6.2 Lộ trình Nâng cấp Đa Instance (Multi-instance / Horizontal Scaling)
- Khi hệ thống mở rộng lên nhiều container backend chạy sau Load Balancer, bộ đếm in-memory sẽ không đồng bộ giữa các instance.
- Giải pháp: Chỉ cần thay thế adapter lưu trữ của Bucket4j từ In-Memory sang Redis bằng dependency `bucket4j-redis` mà không cần thay đổi bất kỳ logic kiểm tra hay giao diện của `RateLimiter`.

---

## 7. Step-by-Step Implementation Checklist

| Module | File | Logic cốt lõi / Edge case cần bẫy |
|---|---|---|
| `common/web` | `ClientContext.java` | Record `(ip, deviceId, trusted)`. Hằng số `ATTRIBUTE_KEY`. |
| `common/web` | `RequestPaths.java` | Path đã decode (`UrlPathHelper`) dùng cho mọi so khớp trong filter. |
| `common/web` | `ClientContextFilter.java` | So sánh `X-Internal-Secret` an toàn (`isEqual`). Đọc `X-Client-IP` & validate UUID `X-Device-Id`. `/api/internal/**` sai secret → 404 qua `ApiErrorWriter`. |
| `config` | `RateLimitProperties.java` | Record phẳng, mỗi giới hạn 1 field `@Min(1) @DefaultValue` (bảng 3.1). |
| `ratelimit` | `RateLimiter.java` | Bucket4j service: 2 map LRU 10k key (bucket / gate), `tryConsume(key, capacity, window)`, `tryGate(key, duration)`. |
| `ratelimit` | `RateLimitFilter.java` | Thay thế filter cũ: Lấy context từ request attribute, kiểm tra IP & Device, ghi header `Retry-After`. |
| `ratelimit` | `UserRateLimitFilter.java` | Filter mới trong Spring Security: Kiểm tra User limit cho người dùng đã đăng nhập. |
| `auth` | `LoginAttemptGuard.java` | Khoá brute-force theo `hash(email)`, max 20 lần/giờ. Tích hợp vào `AuthService.login()`. |
| `fe/lib` | `frontend/lib/api-client.ts` | Gắn `X-Internal-Secret`, `X-Client-IP`, `X-Device-Id`. Đọc header `Retry-After` vào `ApiError`. |
| `fe/auth` | `frontend/app/(auth)/actions.ts` | Xử lý lỗi `RATE_LIMITED` hiển thị đếm ngược giây cho người dùng. |

- [ ] Tạo `ClientContext` và `ClientContextFilter` trong package `vn.toneshift.api.common.web`.
- [ ] Xây dựng module `vn.toneshift.api.common.ratelimit` với cấu hình động `RateLimitProperties`.
- [ ] Triển khai `RateLimiter` service (Bucket4j in-memory + LRU Map).
- [ ] Nâng cấp `RateLimitFilter` và tạo mới `UserRateLimitFilter`.
- [ ] Đăng ký `UserRateLimitFilter` vào `SecurityConfig.java` sau `BearerTokenAuthenticationFilter`.
- [ ] Triển khai `LoginAttemptGuard` và tích hợp vào `AuthService`.
- [ ] Cập nhật `frontend/lib/api-client.ts` để chuyển tiếp danh tính và parse `Retry-After`.
- [ ] Cập nhật integration tests.

---

## 8. Testing Plan

Cập nhật và mở rộng file: `backend/src/test/java/vn/toneshift/api/common/web/RateLimitIntegrationTest.java`

1. **Test Giả mạo IP Không Kèm Secret Bị Vô Hiệu**:
   - Gửi request trực tiếp kèm header `X-Client-IP: 8.8.8.8` nhưng **không có** `X-Internal-Secret`.
   - Kết quả: Backend bỏ qua header giả mạo, vẫn dùng `request.getRemoteAddr()`.
2. **Test 2 Client Khác Nhau Qua Next.js Server Action Có Bucket Riêng**:
   - Client A gửi 3 request với `X-Internal-Secret: đúng` và `X-Client-IP: 1.1.1.1` $\rightarrow$ Nhận 429.
   - Client B gửi 1 request với `X-Internal-Secret: đúng` và `X-Client-IP: 2.2.2.2` $\rightarrow$ Vẫn thành công (không bị ảnh hưởng bởi Client A).
3. **Test Giới hạn Theo Thiết bị (Device ID)**:
   - Thay đổi IP liên tục nhưng giữ nguyên `X-Device-Id: same-device-uuid`.
   - Kết quả: Sau 10 lần vẫn bị chặn 429 do vi phạm Device limit.
4. **Test Giới hạn Theo Tài khoản Bị Tấn công (`LoginAttemptGuard`)** (`locksAnAccountGuessedFromManyAddresses`):
   - Test đặt `login-account-per-hour=5`, sau đó login sai vào `victim@example.com` từ 5 IP khác nhau.
   - Lần thứ 6 (IP mới): bị chặn 429.
5. **Test đường dẫn encode không lách được giới hạn** (`encodedLoginPathCannotDodgeTheLoginLimit`, `encodedInternalPathWithoutSecretIsStill404`):
   - `/api/auth/l%6Fgin` vẫn bị giới hạn login.
   - `/api/%69nternal/...` không có secret vẫn trả 404 `NOT_FOUND`.

> [!IMPORTANT]
> **Cấu hình test (`application-test.yml`) phải đặt mọi giới hạn ở mức 100000.**
> - Mọi test gọi từ cùng `127.0.0.1` và dùng chung `RateLimiter` của Spring context được cache.
> - Một giới hạn để mặc định, ví dụ 20 lần đăng ký/giờ/IP, sẽ làm các test suite đăng ký user ở mỗi test fail ngẫu nhiên.
> - Với cùng lý do, các test trong `RateLimitIntegrationTest` dùng `X-Client-IP` riêng cho từng test. Chỉ test "IP giả không kèm secret" mới dùng IP socket `127.0.0.1`.

---

## 9. Definition of Done (DoD)

- [ ] Lệnh `./mvnw test -Dtest=RateLimitIntegrationTest` vượt qua 100%.
- [ ] Chạy vòng lặp curl 15 lần vào endpoint `/api/auth/login`:
  ```bash
  for i in {1..15}; do curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:8080/api/auth/login -H "Content-Type: application/json" -d '{"email":"test@example.com","password":"123"}'; done
  ```
  Kết quả: 10 lần đầu trả về 401, 5 lần sau trả về đúng **429** kèm header `Retry-After`.
