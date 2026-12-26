# Triển khai Production & Quản lý Biến Môi trường (Deployment & Environment Guide)

> **Tài liệu hướng dẫn triển khai Production trên 1 VPS bằng Docker, Nginx Reverse Proxy, cấu hình Biến môi trường và Bảo mật Secret**  
> Dành cho DevOps, Backend và Frontend Engineers đọc và thực thi.

---

## 1. Nguyên tắc Quản lý Secret & Fail-Fast Validation

1. **Tuyệt đối không commit Secret vào Git**: Mọi giá trị mật (`JWT_KEY`, `SESSION_SECRET`, `INTERNAL_API_SECRET`, mật khẩu DB) không bao giờ được hardcode hoặc lưu trong repo.
2. **Fail-Fast khi Khởi động**: Ứng dụng phải tự động kiểm tra tính hợp lệ của toàn bộ biến môi trường ngay khi boot. Nếu thiếu bất kỳ secret bắt buộc nào trên môi trường Production, ứng dụng phải lập tức dừng lại (crash) với thông báo lỗi rõ ràng thay vì chạy ngầm rồi lỗi lúc phục vụ người dùng.
3. **Phân biệt Build-time và Runtime của Next.js**:
   - Biến tiền tố `NEXT_PUBLIC_*` được nhúng cứng vào mã JavaScript tĩnh trong lúc chạy `npm run build`. Phải truyền thông qua `ARG` trong Dockerfile.
   - Các biến server (`SESSION_SECRET`, `INTERNAL_API_SECRET`, `API_BASE_URL`) chỉ được đọc lúc runtime trên Node.js server.
4. **Mạng Nội bộ Cách ly (Zero Public Ports)**: Trên VPS, cơ sở dữ liệu PostgreSQL và container Spring Boot **tuyệt đối không được mở port ra Internet**. Chỉ có Nginx mở port 80/443 để tiếp nhận lưu lượng web.

---

## 2. Bảng Danh mục Toàn bộ Biến Môi trường

### 2.1 Backend (Spring Boot)

| Tên biến | Bắt buộc ở Prod | Kiểu / Ràng buộc | Giá trị mặc định (Dev) | Mục đích / Mô tả |
|---|---|---|---|---|
| `SERVER_PORT` | Không | Integer | `8080` | Cổng HTTP của ứng dụng Spring Boot. |
| `DB_URL` | **Có** | JDBC URL | `jdbc:postgresql://localhost:5432/toneshift` | Đường dẫn kết nối PostgreSQL. Prod dùng container name: `jdbc:postgresql://postgres:5432/toneshift`. |
| `DB_USERNAME` | **Có** | String | `toneshift` | Tên người dùng database. |
| `DB_PASSWORD` | **Có** | String | *(trống)* | Mật khẩu kết nối database. |
| `JWT_KEY` | **Có** | Base64 $\ge$ 32 bytes | *(trống)* | Khóa bí mật ký JWT Access Token. Sinh bằng: `openssl rand -base64 32`. |
| `INTERNAL_API_SECRET` | **Có** | String $\ge$ 32 ký tự | *(trống)* | Khóa xác thực các cuộc gọi nội bộ giữa Next.js và Spring Boot (chuyển tiếp IP/Device, analytics). |
| `ANALYTICS_HASH_SALT` | **Có** | String $\ge$ 32 ký tự | *(trống)* | Salt bảo mật dùng cho hàm HMAC-SHA256 băm danh tính khách truy cập hàng ngày. |
| `ANALYTICS_ZONE` | Không | Timezone ID | `Asia/Ho_Chi_Minh` | Múi giờ chốt số liệu thống kê ngày (mặc định giờ Việt Nam UTC+7). |
| `PUBLIC_WEB_URL` | **Có** | URL | `http://localhost:3000` | Domain chính thức của web (ví dụ `https://toneshift.vn`), dùng trong email reset mật khẩu. |
| `CORS_ORIGINS` | **Có** | URL List | `http://localhost:3000` | Danh sách origin được phép gọi API (ví dụ `https://toneshift.vn`). |
| `GOOGLE_CLIENT_ID` | **Có** | String | `dev-google-client-id` | OAuth Client ID từ Google Cloud Console để verify aud của ID Token. |
| `MAIL_HOST` | **Có** | Hostname | `localhost` (MailHog) | Địa chỉ SMTP server gửi mail reset password. |
| `MAIL_PORT` | Không | Integer | `587` (Prod) / `1025` (Dev) | Cổng kết nối SMTP (thường là 587 STARTTLS). |
| `MAIL_USERNAME` | **Có** | String | `dev` | Tài khoản SMTP. |
| `MAIL_PASSWORD` | **Có** | String | `dev` | Mật khẩu SMTP / App Password. |
| `MAIL_FROM` | Không | Email | `no-reply@toneshift.vn` | Địa chỉ người gửi hiển thị trên email. |
| `RATE_LIMIT_LOGIN_IP_PER_MIN` | Không | Integer | `10` | Định mức đăng nhập tối đa/phút theo IP. |
| `RATE_LIMIT_REGISTER_IP_PER_MIN` | Không | Integer | `5` | Định mức đăng ký tối đa/phút theo IP. |
| `RATE_LIMIT_FORGOT_IP_PER_MIN` | Không | Integer | `5` | Định mức quên mật khẩu tối đa/phút theo IP. |
| `APP_RATELIMIT_*` | Không | Integer | xem bảng 3.1 của [`10-Rate-Limit-Design.md`](../backend/10-Rate-Limit-Design.md) | Mọi giới hạn khác (device, user, register/giờ, oauth, refresh, track, đọc/ghi mặc định, khoá tài khoản) override bằng relaxed binding của Spring, ví dụ `APP_RATELIMIT_REGISTERPERHOURIP=50`. |
| `SPRING_PROFILES_ACTIVE` | Không | String | *(trống)* | Production **không** đặt profile: chỉ dùng `application.yml` (không có giá trị mặc định cho secret, nên thiếu secret là app dừng ngay). Không dùng `dev` ở production vì profile đó có secret dev mặc định. |

### 2.2 Frontend (Next.js)

| Tên biến | Phạm vi | Bắt buộc ở Prod | Ràng buộc | Mục đích / Mô tả |
|---|---|---|---|---|
| `API_BASE_URL` | Runtime (Server) | **Có** | URL hợp lệ | URL gọi sang backend Spring Boot. Prod chạy cùng Docker network: `http://backend:8080`. |
| `SESSION_SECRET` | Runtime (Server) | **Có** | Base64 của đúng 32 bytes | Khóa mã hóa AES-256-GCM cho cookie session người dùng. |
| `INTERNAL_API_SECRET` | Runtime (Server) | **Có** | String $\ge$ 32 ký tự | Khóa bí mật gửi trong header `X-Internal-Secret` sang Spring Boot. Phải khớp với backend. |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID`| Build-time (Client) | **Có** | String | Client ID Google để render nút đăng nhập Google ở trình duyệt. Phải khớp với backend. |
| `PUBLIC_WEB_URL` | Runtime (Server) | **Có** | URL | Domain công khai dùng trong `robots.txt` và `sitemap.xml`. Mặc định `http://localhost:3000`. |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Build-time (Client) | **Có** | String | API key của Firebase Web app. |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Build-time (Client) | **Có** | String | Auth domain. |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Build-time (Client) | **Có** | String | Project ID. |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Build-time (Client) | **Có** | String | App ID. |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Build-time (Client) | Không | String | Storage bucket. |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Build-time (Client) | Không | String | Messaging sender ID. |
| `OMR_WORKER_URL` | Runtime (Server) | Không | URL | Địa chỉ `omr-worker` để nhận dạng PDF/ảnh. Khi bật profile `omr`: `http://omr-worker:8080`. Trống thì tắt nhận dạng. |
| `OMR_WORKER_TOKEN` | Runtime (Server) | Khi dùng OMR | String | Token Bearer giữa frontend và worker, tối thiểu 32 ký tự (`openssl rand -hex 32`), phải giống nhau ở hai service. |

Các biến `NEXT_PUBLIC_FIREBASE_*` là cấu hình công khai (không phải secret), lấy từ Firebase Console. Compose truyền chúng làm build args từ `--env-file`; đổi giá trị thì phải build lại image frontend.

### 2.3 OMR Worker (`omr-worker`, profile `omr`)

| Tên biến | Bắt buộc | Mặc định | Mô tả |
|---|---|---|---|
| `OMR_WORKER_TOKEN` | **Có** | *(trống)* | Token xác thực request, tối thiểu 32 ký tự (`openssl rand -hex 32`); thiếu hoặc ngắn hơn thì worker dừng ngay. |
| `OMR_WORKER_TIMEOUT_MS` | Không | `90000` | Thời gian tối đa cho một lượt nhận dạng (1–300000 ms). Compose hiện không truyền biến này. |

### 2.4 PostgreSQL (tuỳ chọn, tách superuser)

| Tên biến | Bắt buộc | Mặc định | Mô tả |
|---|---|---|---|
| `DB_ADMIN_USERNAME` | Không | `DB_USERNAME` | Superuser của cluster, chỉ service `postgres` dùng. |
| `DB_ADMIN_PASSWORD` | Không | `DB_PASSWORD` | Mật khẩu superuser, chỉ có tác dụng khi khởi tạo volume. |

Cách tạo role ứng dụng không phải superuser, tường lửa và sao lưu: [`Server-Hardening.md`](Server-Hardening.md).

---

## 3. Cơ chế Validate Fail-Fast

### 3.1 Backend: Spring Boot `@ConfigurationProperties` + Jakarta Validation
Khai báo record cấu hình được kiểm tra tự động khi Spring Boot nạp context:

Tạo file: `backend/src/main/java/vn/toneshift/api/config/InternalSecurityProperties.java`
```java
package vn.toneshift.api.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

@Validated
@ConfigurationProperties(prefix = "app.security")
public record InternalSecurityProperties(
        @NotBlank(message = "INTERNAL_API_SECRET không được để trống")
        @Size(min = 32, message = "INTERNAL_API_SECRET phải có tối thiểu 32 ký tự")
        String internalSecret) {
}
```

Cập nhật `backend/src/main/resources/application.yml`:
```yaml
app:
  security:
    internal-secret: ${INTERNAL_API_SECRET}
```

> Nếu biến `INTERNAL_API_SECRET` không được định nghĩa, Spring Boot sẽ ném `ConfigurationPropertiesBindException` và dừng ứng dụng ngay trong 2 giây đầu khởi động.

### 3.2 Frontend: Module `frontend/lib/env.ts` Fail-Fast
Tạo module thẩm định biến môi trường tập trung cho Next.js server. Sử dụng package `server-only` để đảm bảo code này không bao giờ bị lọt vào trình duyệt:

Tạo file: `frontend/lib/env.ts`

> [!IMPORTANT]
> - **Miễn trừ lúc build** (`NEXT_PHASE === "phase-production-build"`):
>   - `next build` chạy với `NODE_ENV=production` và nạp các module server khi thu thập page data.
>   - Trong Dockerfile, secret chỉ được truyền lúc runtime, không truyền lúc build.
>   - Thiếu miễn trừ này thì build Docker sẽ lỗi `[FATAL]`.
> - **Thời điểm kiểm tra:** `env` được kiểm khi module được nạp lần đầu. Standalone server của Next không nạp route lúc khởi động, nên thiếu biến sẽ lỗi ở **request đầu tiên** dùng `apiFetch`/session, không phải lúc `node server.js` khởi động. Sau mỗi lần deploy hãy mở `/login` một lần để xác nhận (checklist mục 7).
> - **`session.ts` không bao giờ dùng khoá mặc định.** Thiếu `SESSION_SECRET` thì throw. Dùng một khoá cố định (vd toàn số 0) đồng nghĩa ai cũng tự ký được cookie session, kể cả gán `role: "ADMIN"`.
```typescript
import "server-only";

interface ServerEnv {
  API_BASE_URL: string;
  SESSION_SECRET: string;
  INTERNAL_API_SECRET: string;
}

function validateEnv(): ServerEnv {
  const isProd = process.env.NODE_ENV === "production";
  // Next.js sets NEXT_PHASE to phase-production-build during `next build`
  const isBuildPhase =
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.npm_lifecycle_event === "build";

  // 1. Validate API_BASE_URL
  const apiBaseUrl =
    process.env.API_BASE_URL || (isProd && !isBuildPhase ? "" : "http://localhost:8080");
  if (!apiBaseUrl) {
    throw new Error("[FATAL] Thiếu biến môi trường bắt buộc: API_BASE_URL");
  }

  // 2. Validate SESSION_SECRET (Bắt buộc phải là Base64 giải mã ra đúng 32 bytes)
  const sessionSecret = process.env.SESSION_SECRET || "";
  if (!sessionSecret) {
    if (isProd && !isBuildPhase) {
      throw new Error("[FATAL] Thiếu biến môi trường bắt buộc: SESSION_SECRET");
    }
  } else {
    // Buffer.from(…, "base64") không throw với chuỗi sai định dạng, nó bỏ qua ký tự lạ,
    // nên chỉ cần kiểm độ dài sau giải mã.
    const decoded = Buffer.from(sessionSecret, "base64");
    if (decoded.length !== 32) {
      throw new Error(
        `[FATAL] SESSION_SECRET không hợp lệ: độ dài sau giải mã là ${decoded.length} bytes (yêu cầu base64 của đúng 32 bytes)`
      );
    }
  }

  // 3. Validate INTERNAL_API_SECRET (Tối thiểu 32 ký tự)
  const internalSecret =
    process.env.INTERNAL_API_SECRET ||
    (isProd && !isBuildPhase ? "" : "dev-internal-secret-min-32-chars-long");
  if (!internalSecret) {
    if (isProd && !isBuildPhase) {
      throw new Error("[FATAL] Thiếu biến môi trường bắt buộc: INTERNAL_API_SECRET");
    }
  } else if (internalSecret.length < 32 && !isBuildPhase) {
    throw new Error("[FATAL] INTERNAL_API_SECRET phải có độ dài tối thiểu 32 ký tự");
  }

  return {
    API_BASE_URL: apiBaseUrl,
    SESSION_SECRET: sessionSecret,
    INTERNAL_API_SECRET: internalSecret,
  };
}

export const env = validateEnv();
```

Cập nhật `frontend/lib/api-client.ts` và `frontend/lib/session.ts` để nhập cấu hình từ `env` thay vì đọc `process.env` rải rác:
```typescript
import { env } from "@/lib/env";

const baseUrl = env.API_BASE_URL;
// Gắn header nội bộ
headers.set("X-Internal-Secret", env.INTERNAL_API_SECRET);
```

---

## 4. Cải tiến Trải nghiệm Phát triển (Developer Experience - DX)

Hiện tại, dev phải gõ `export $(grep -v '^#' .env | xargs)` thủ công mỗi khi mở terminal. Để khắc phục:

Cập nhật `backend/src/main/resources/application-dev.yml`:
```yaml
spring:
  config:
    # Tự động nạp file .env ở thư mục gốc của backend khi chạy dev profile
    import: "optional:file:.env[.properties]"
```
> Nhờ cấu hình này, lập trình viên chỉ cần tạo file `backend/.env`, Spring Boot sẽ tự động nạp mà không cần thao tác export thủ công.

---

## 5. Kiến trúc Triển khai trên 1 VPS (Docker & Nginx)

```
                            INTERNET
                                │
                        Port 80/443 (TLS)
                                ▼
                   ┌─────────────────────────┐
                   │   Nginx (Reverse Proxy) │
                   └────────────┬────────────┘
                                │
                    proxy_pass 127.0.0.1:3000
                                │
 ──VPS HOST ────────────────────┼───────────────────────────────────────────
  DOCKER NETWORK: toneshift-net │
                                ▼
                   ┌─────────────────────────┐
                   │      Next.js (FE)       │
                   │    Container: frontend  │
                   │    Port: 3000           │
                   └────────────┬────────────┘
                                │
                    http://backend:8080
                    (Gắn X-Internal-Secret)
                                │
                                ▼
                   ┌─────────────────────────┐
                   │    Spring Boot (BE)     │
                   │    Container: backend   │
                   │    Port: 8080 (No host) │
                   └────────────┬────────────┘
                                │
                                ▼
                   ┌─────────────────────────┐
                   │     PostgreSQL 16       │
                   │    Container: postgres  │
                   │    Port: 5432 (No host) │
                   └─────────────────────────┘
```

### 5.1 Cấu hình Next.js Standalone Build
Cập nhật `frontend/next.config.ts`:
```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // Xuất ra file server node tối giản cực nhẹ cho Docker
  experimental: {
    turbopackFileSystemCacheForDev: true,
  },
};

export default nextConfig;
```

### 5.2 Dockerfile Mẫu cho Frontend (`frontend/Dockerfile`)
```dockerfile
# Stage 1: Dependencies
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# Stage 2: Builder
FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Khai báo build-arg cho các biến NEXT_PUBLIC_*
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ENV NEXT_PUBLIC_GOOGLE_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_CLIENT_ID
ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build

# Stage 3: Runner
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
```

### 5.3 Dockerfile Mẫu cho Backend (`backend/Dockerfile`)
```dockerfile
# Stage 1: Build JAR
FROM eclipse-temurin:21-jdk-alpine AS builder
WORKDIR /workspace
COPY mvnw pom.xml ./
COPY .mvn .mvn
RUN chmod +x mvnw && ./mvnw dependency:go-offline -B

COPY src src
RUN ./mvnw clean package -DskipTests -B

# Stage 2: Runtime JRE
FROM eclipse-temurin:21-jre-alpine AS runner
WORKDIR /app

RUN addgroup -S toneshift && adduser -S toneshift -G toneshift
USER toneshift

COPY --from=builder /workspace/target/*.jar app.jar

ENV JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -Duser.timezone=UTC"
EXPOSE 8080

ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar app.jar"]
```

### 5.4 File Compose Mẫu (`docker-compose.prod.yml`)
> [!IMPORTANT]
> - Tệp này **không chứa bất kỳ mật khẩu nào**. Mọi giá trị nằm trong `.env.prod` (quyền `chmod 600`).
> - **Luôn chạy kèm `--env-file`:** `docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build`
>   - Các `${VAR}` trong `environment:` được Compose thay giá trị từ `--env-file` (hoặc file `.env`), **không** từ khoá `env_file:`.
>   - Quên `--env-file` thì mọi secret thành chuỗi rỗng và backend dừng ngay khi khởi động (fail-fast).
> - **Không dùng `env_file:` cho các service.** Khoá đó đưa toàn bộ secret vào mọi container (Postgres nhận cả `JWT_KEY`, frontend nhận cả `DB_PASSWORD`). Mỗi service chỉ khai báo đúng biến nó cần trong `environment:`.
> - Backend chờ Postgres `service_healthy` (healthcheck `pg_isready`) để Flyway không chạy khi DB chưa sẵn sàng.
> - Bản thật nằm ở `docker-compose.prod.yml` ở gốc repo, cùng `frontend/Dockerfile`, `backend/Dockerfile`, `nginx/toneshift.conf`.

```yaml
services:
  postgres:
    image: postgres:16-alpine
    container_name: toneshift-postgres
    restart: unless-stopped
    environment:
      POSTGRES_DB: ${DB_NAME:-toneshift}
      POSTGRES_USER: ${DB_USERNAME:-toneshift}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    networks:
      - toneshift-net
    # Không publish port ra host VPS!

  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: toneshift-backend
    restart: unless-stopped
    depends_on:
      - postgres
    environment:
      DB_URL: jdbc:postgresql://postgres:5432/${DB_NAME:-toneshift}
      DB_USERNAME: ${DB_USERNAME:-toneshift}
      DB_PASSWORD: ${DB_PASSWORD}
      JWT_KEY: ${JWT_KEY}
      INTERNAL_API_SECRET: ${INTERNAL_API_SECRET}
      ANALYTICS_HASH_SALT: ${ANALYTICS_HASH_SALT}
      ANALYTICS_ZONE: ${ANALYTICS_ZONE:-Asia/Ho_Chi_Minh}
      PUBLIC_WEB_URL: ${PUBLIC_WEB_URL}
      CORS_ORIGINS: ${CORS_ORIGINS}
      GOOGLE_CLIENT_ID: ${GOOGLE_CLIENT_ID}
      MAIL_HOST: ${MAIL_HOST}
      MAIL_PORT: ${MAIL_PORT:-587}
      MAIL_USERNAME: ${MAIL_USERNAME}
      MAIL_PASSWORD: ${MAIL_PASSWORD}
      MAIL_FROM: ${MAIL_FROM:-no-reply@toneshift.vn}
    networks:
      - toneshift-net
    # Không publish port ra host VPS!

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
      args:
        NEXT_PUBLIC_GOOGLE_CLIENT_ID: ${GOOGLE_CLIENT_ID}
    container_name: toneshift-frontend
    restart: unless-stopped
    depends_on:
      - backend
    environment:
      API_BASE_URL: http://backend:8080
      SESSION_SECRET: ${SESSION_SECRET}
      INTERNAL_API_SECRET: ${INTERNAL_API_SECRET}
    ports:
      # Chỉ lắng nghe kết nối nội bộ từ Nginx trên host
      - "127.0.0.1:3000:3000"
    networks:
      - toneshift-net

networks:
  toneshift-net:
    driver: bridge

volumes:
  postgres_data:
```

### 5.5 Cấu hình Nginx (`/etc/nginx/sites-available/toneshift.conf`)
```nginx
# 1. Giới hạn tốc độ request chống DDoS ở tầng Nginx
limit_req_zone $binary_remote_addr zone=toneshift_limit:10m rate=30r/s;

# 2. Chuyển hướng toàn bộ HTTP sang HTTPS
server {
    listen 80;
    listen [::]:80;
    server_name toneshift.vn www.toneshift.vn;
    return 301 https://$host$request_uri;
}

# 3. Server HTTPS chính
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name toneshift.vn www.toneshift.vn;

    # SSL do Certbot quản lý
    ssl_certificate /etc/letsencrypt/live/toneshift.vn/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/toneshift.vn/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    # Security Headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # Giới hạn kích thước upload
    client_max_body_size 2M;

    location / {
        limit_req zone=toneshift_limit burst=50 nodelay;

        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;

        # GHI ĐÈ BẮT BUỘC để ngăn giả mạo IP
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## 6. Hướng dẫn Tạo Secret & Quy trình Vận hành

### 6.1 Lệnh Tạo Secret Mạnh
Chạy các lệnh sau trên terminal để sinh các chuỗi secret đạt chuẩn:

```bash
# 1. Sinh JWT_KEY (32 byte base64)
openssl rand -base64 32

# 2. Sinh SESSION_SECRET (32 byte base64)
openssl rand -base64 32

# 3. Sinh INTERNAL_API_SECRET (chuỗi ngẫu nhiên 48 ký tự)
openssl rand -hex 24

# 4. Sinh ANALYTICS_HASH_SALT (chuỗi ngẫu nhiên 48 ký tự)
openssl rand -hex 24

# 5. Sinh mật khẩu database ngẫu nhiên
openssl rand -base64 24
```

### 6.2 Phân quyền Tệp Secret trên VPS
Trên VPS Production:
```bash
# Tạo file môi trường
touch .env.prod
# Giới hạn chỉ có user chủ sở hữu được đọc và ghi (chống user khác trên server đọc trộm)
chmod 600 .env.prod
```

### 6.3 Quy trình Xoay Vòng Secret (Secret Rotation)
1. **Khi xoay vòng `INTERNAL_API_SECRET`**:
   - Cần cập nhật đồng thời trong `.env.prod` và khởi động lại cả 2 container `frontend` và `backend` cùng lúc (`docker compose --env-file .env.prod -f docker-compose.prod.yml up -d`).
2. **Khi xoay vòng `JWT_KEY`**:
   - Tất cả người dùng hiện tại sẽ bị đăng xuất sau khi access token cũ hết hạn (tối đa 15 phút), do backend không còn giải mã được token cũ. Người dùng chỉ cần đăng nhập lại.
3. **Khi xoay vòng `SESSION_SECRET`**:
   - Toàn bộ cookie session trên trình duyệt người dùng sẽ không giải mã được nữa, Next.js sẽ tự động xóa cookie và yêu cầu người dùng đăng nhập lại.

---

## 7. Checklist Go-Live An Toàn (Production Readiness Checklist)

Trước khi công bố ứng dụng ra Internet, AI hoặc Kỹ sư triển khai phải tick đủ các ô kiểm tra sau:

- [ ] **1. Bảo vệ Mã nguồn**: Xác nhận file `.env`, `.env.prod`, `.env.local` đã nằm trong `.gitignore` và không bị commit lên bất kỳ branch nào.
- [ ] **2. Quét Secret (Gitleaks)**: Cài đặt và chạy công cụ quét secret để đảm bảo lịch sử git sạch:
  ```bash
  gitleaks detect --source . -v
  ```
- [ ] **3. Cách ly Cổng Database & Backend**: Chạy lệnh `sudo netstat -tlpn` hoặc `sudo ss -tulpn` trên VPS để kiểm tra: Port 5432 và 8080 **không** được xuất hiện trong danh sách `0.0.0.0:*`.
- [ ] **4. Xác thực Nginx IP Forwarding**: Gửi 1 request từ máy ngoài, xem log của Next.js: Header `x-real-ip` phải đúng là IP mạng ngoài của máy test, không phải `127.0.0.1`.
- [ ] **5. Kiểm tra Fail-Fast**:
  - Xoá `INTERNAL_API_SECRET` ở backend: Spring Boot phải dừng ngay lúc khởi động.
  - Xoá ở frontend rồi mở `/login`: request đầu tiên phải báo lỗi `[FATAL]` trong log của container `frontend`.
- [ ] **6. Cấu hình Chứng chỉ SSL/TLS**: Kiểm tra HTTPS bằng trình duyệt, đảm bảo ổ khóa xanh và SSL Labs đạt điểm A/A+.
- [ ] **7. Phân quyền Chặt chẽ File Môi trường**: Xác nhận file `.env.prod` trên VPS có quyền `chmod 600`.
- [ ] **8. Sao lưu Cơ sở dữ liệu Tự động (Backup)**: Đã thiết lập cron job sao lưu `pg_dump` định kỳ hàng ngày lưu trữ ngoài VPS.
