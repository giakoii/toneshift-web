# ToneShift

Sổ tay hợp âm trực tuyến cho người chơi nhạc Việt Nam. Dán lời bài hát kèm hợp âm, chọn tone mới và xem kết quả ngay. ToneShift cũng đọc được sheet nhạc (MusicXML, PDF, ảnh) và xuất tên nốt theo Đô–Rê–Mi hoặc C–D–E.

![Trang chủ ToneShift](docs/images/home.jpg)

## Mục lục

- [Tính năng](#tính-năng)
- [Ảnh màn hình](#ảnh-màn-hình)
- [Kiến trúc](#kiến-trúc)
- [Luồng xử lý chính](#luồng-xử-lý-chính)
- [Cấu trúc repo](#cấu-trúc-repo)
- [Chạy cục bộ](#chạy-cục-bộ)
- [Biến môi trường](#biến-môi-trường)
- [Kiểm thử](#kiểm-thử)
- [Triển khai](#triển-khai)
- [Tài liệu](#tài-liệu)

## Tính năng

| Tính năng | Trang | Mô tả |
|---|---|---|
| Đổi tone hợp âm | `/converter` | Nhận hợp âm Western (`Am`, `F#m7/C#`) và tên nốt tiếng Việt (`Sol`, `Đô7`, `La#m`). Lời bài hát và dòng tab được giữ nguyên. Xem cả hai, chỉ hợp âm hoặc chỉ lời; nhớ tone và 10 bản gần đây; in/PDF; chia sẻ ngay từ trang này. |
| Tự nhận diện tone gốc | `/converter` | Đọc `{key: Em}` nếu có, nếu không thì đoán từ hợp âm và nốt. Khi chưa đủ chắc chắn sẽ gợi ý vài tone để chọn. |
| Viết tên nốt theo tone | `/converter`, `/sheet` | Dùng thăng hay giáng theo hoá biểu của tone đích, kể cả bậc 6 và 7 nâng của giọng thứ (ví dụ `F##` trong G#m). |
| Chế độ biểu diễn | `/performance` | Chữ lớn, tự cuộn, chỉnh tốc độ và cỡ chữ, giữ màn hình sáng khi trình duyệt hỗ trợ. |
| Đọc và đổi tone sheet | `/sheet` | Đọc trực tiếp MusicXML (`.musicxml`, `.xml`, `.mxl`). Ảnh và PDF bản nhạc in được nhận dạng bằng Audiveris. Có thể chọn hoặc dán nhiều ảnh trang, sắp xếp rồi ghép thành PDF để tải về hoặc nhận dạng. Có rà soát, sửa nốt, nghe thử bản gốc và bản đã đổi tone. |
| Tài khoản | `/login`, `/register`, `/account` | Đăng ký, đăng nhập bằng email hoặc Google qua Firebase Auth, quản lý hồ sơ, đổi mật khẩu. |
| Thư viện cá nhân | `/library` | Lưu bài và kết quả đổi tone vào tài khoản (Firestore). |
| Setlist | `/setlists`, `/setlists/[id]/play` | Sắp xếp bài trong thư viện cho một buổi diễn (tối đa 30 bài), rồi mở màn hình diễn và chuyển bài bằng nút, phím mũi tên hoặc vuốt. Sắp xếp bằng kéo thả. |
| Link chia sẻ | `/s/[code]` | Tạo hoặc thu hồi link chỉ xem của một bài đã lưu; người xem đổi tone tạm được. |
| Cộng đồng | `/community` | Đăng bài, tìm và lọc theo tone, sắp xếp mới nhất hoặc điểm cao, bình luận (sửa, trả lời, thích, báo cáo), chấm điểm. Bài chỉ hiện công khai sau khi được duyệt tại `/admin/community`; moderator có thể khoá người dùng. |
| Giao diện | menu Tài khoản | Sáng, tối hoặc theo hệ thống. |
| Thống kê truy cập | `/admin/analytics` | Lượt xem theo ngày và trang hay được xem, lấy từ backend Spring Boot. Chỉ dành cho tài khoản legacy (`/login?legacy=1`) có vai trò `ADMIN` trong PostgreSQL. |

## Ảnh màn hình

**Đổi tone hợp âm.** Kết quả cập nhật ngay khi gõ, hợp âm đã đổi được tô màu.

![Màn hình đổi tone](docs/images/converter.jpg)

**Chế độ biểu diễn.** Dùng khi đàn hát trên sân khấu.

![Chế độ biểu diễn](docs/images/performance.jpg)

**Đọc sheet nhạc.** Nhập MusicXML, chọn tone đích, nghe thử rồi xuất tên nốt.

![Đọc và đổi tone sheet nhạc](docs/images/sheet.jpg)

## Kiến trúc

Phần chuyển tone, nhận diện tone và đọc MusicXML chạy hoàn toàn trên trình duyệt. Dịch vụ bên ngoài chỉ được gọi cho tài khoản, dữ liệu người dùng, thống kê và nhận dạng ảnh.

```mermaid
flowchart LR
    U([Người dùng]) --> FE

    subgraph FE["Frontend · Next.js 16 (App Router)"]
        UI["Trang và component<br/>React 19 · Tailwind v4 · Zustand"]
        LIB["lib/<br/>transpose · detect-key · key-spelling<br/>sheet/musicxml · sheet/transpose · sheet/playback"]
        API["Phía server<br/>route handler /api/* · server action đăng nhập legacy"]
        UI --> LIB
        UI --> API
    end

    UI -- "Auth · thư viện · setlist<br/>chia sẻ · cộng đồng" --> FB[("Firebase<br/>Auth + Firestore")]
    API -- "PDF / PNG / JPEG" --> OMR["omr-worker<br/>Audiveris"]
    API -- "Thống kê truy cập<br/>đăng nhập legacy" --> BE["backend<br/>Spring Boot 3 · Java 21"]
    BE --> PG[("PostgreSQL 16")]
```

| Thành phần | Công nghệ | Vai trò |
|---|---|---|
| `frontend/` | Next.js 16, React 19, Tailwind CSS v4, Zustand, Firebase Web SDK | Giao diện và toàn bộ logic đổi tone, đọc sheet, phát âm thanh (Web Audio). |
| Firebase | Auth, Firestore (`firestore.rules`, `firestore.indexes.json`) | Đăng nhập email/Google, hồ sơ, thư viện, setlist, link chia sẻ, cộng đồng và kiểm duyệt. |
| `backend/` | Java 21, Spring Boot 3, PostgreSQL 16, Flyway | Thống kê truy cập, giới hạn tần suất và API đăng nhập cũ (mở bằng `/login?legacy=1`). |
| `omr-worker/` | Node 24, Audiveris, sharp | Nhận dạng bản nhạc in từ PDF/ảnh, trả về MusicXML. Không bắt buộc. |
| `nginx/` | Nginx | Reverse proxy cho bản triển khai trên VPS. |

## Luồng xử lý chính

### 1. Đổi tone hợp âm

```mermaid
flowchart TD
    A["Người dùng dán hợp âm + lời"] --> B["parseTokens<br/>tách text thành token note / text"]
    B --> C{"Có {key: ...}?"}
    C -- Có --> D["Dùng tone khai báo"]
    C -- Không --> E["detectKey<br/>chấm điểm 24 tone từ hợp âm và nốt"]
    D --> F["Tone gốc + giọng trưởng/thứ"]
    E --> F
    F --> G["transposeParsedTokens<br/>dịch semitone, viết tên nốt theo getKeySpelling"]
    G --> H["outputTokens + outputText trong store"]
    H --> I["Khung kết quả<br/>tô màu hợp âm"]
    H --> J["Chế độ biểu diễn"]
    H --> K["Sao chép · Tải xuống · Lưu vào thư viện"]
```

- Hợp âm trong `[C]`, `(C7)` hoặc trên dòng chỉ có hợp âm được nhận ngay. Chữ trơn trong lời (như "La la la", "Em ơi") chỉ được coi là hợp âm khi đủ bằng chứng.
- Kết quả được hiển thị từ chính các token đã dịch, không phân tích lại text kết quả.
- Mỗi lần gõ đều chạy lại toàn bộ luồng. Giới hạn đầu vào là 50.000 ký tự.

### 2. Đọc và đổi tone sheet nhạc

```mermaid
flowchart TD
    A["Chọn hoặc kéo thả tệp<br/>riêng ảnh PNG/JPEG có thể dán, ghép nhiều trang thành PDF"] --> B{"Loại tệp"}
    B -- "MusicXML / MXL ≤ 8 MiB" --> C["Đọc ngay trên trình duyệt"]
    B -- "PDF / PNG / JPEG ≤ 4 MiB" --> D["/api/sheet/recognize"]
    D --> E["omr-worker (Audiveris)"]
    E --> F["MusicXML ≤ 4 MiB"]
    F --> C
    C --> G["Rà soát: chọn phần, khuông, bè<br/>sửa nốt theo ô nhịp"]
    G --> H["detectSheetKey<br/>hoá biểu hoặc nhận diện từ nốt"]
    H --> I["createSheetTransposer<br/>tone đích + hướng lên/xuống"]
    I --> J["Xuất text Đô–Rê–Mi / C–D–E"]
    I --> K["Nghe thử bản đã đổi tone"]
```

Định dạng text xuất ra dùng `|` để phân ô nhịp, `[ ]` cho các nốt vang cùng lúc, `—` cho dấu lặng. Số sau tên nốt là quãng tám.

### 3. Tài khoản và cộng đồng

```mermaid
flowchart LR
    A["Đăng nhập<br/>Firebase Auth"] --> B["profiles/{uid}"]
    B --> C["songs · setlists · sharing"]
    C --> D["sharedLinks/{code}<br/>link chỉ xem"]
    C --> E["communityPosts<br/>chờ duyệt"]
    E -- "người có communityModerators/{uid}<br/>duyệt tại /admin/community" --> G["Hiện công khai<br/>bình luận · chấm điểm · báo cáo"]
```

Quyền đọc và ghi của từng collection được quy định trong [`firestore.rules`](firestore.rules). Muốn cấp quyền kiểm duyệt cho một tài khoản, tạo tài liệu `communityModerators/{uid}` trong Firestore; xoá tài liệu đó để thu hồi.

## Cấu trúc repo

```text
toneshift-web/
├── frontend/                 # Ứng dụng Next.js
│   ├── app/                  # Route: converter, sheet, performance, library, setlists, community, admin, api
│   ├── components/           # converter, sheet, performance, auth, community...
│   ├── lib/
│   │   ├── transpose.ts      # Tách token và đổi tone hợp âm
│   │   ├── detect-key.ts     # Nhận diện tone gốc
│   │   ├── key-spelling.ts   # Viết tên nốt theo tone, helper cao độ dùng chung
│   │   ├── sheet/            # Đọc MusicXML, đổi tone sheet, phát âm thanh, xuất text
│   │   └── firebase-*.ts     # Firebase Auth và Firestore
│   ├── store/                # Zustand store của trang đổi tone
│   └── tests/                # node:test
├── backend/                  # Spring Boot API (xem backend/README.md)
├── omr-worker/               # Dịch vụ nhận dạng sheet bằng Audiveris
├── nginx/                    # Cấu hình reverse proxy
├── docs/                     # Tài liệu feature, thiết kế, kế hoạch backend
├── firestore.rules           # Luật bảo mật Firestore
├── firestore.indexes.json    # Index Firestore
└── docker-compose.prod.yml   # Stack triển khai
```

## Chạy cục bộ

### Yêu cầu

- Node.js 20.9 trở lên.
- Một dự án Firebase có bật Authentication (Email/Password, Google) và Firestore, để dùng tài khoản, thư viện và cộng đồng. Sau khi tạo dự án, triển khai rules và index (xem mục [Triển khai](#triển-khai)) để các tính năng này hoạt động.
- Tuỳ chọn: Java 21 và Docker để chạy backend; Docker để chạy omr-worker.

### Frontend

```bash
cd frontend
npm install
cp .env.example .env.local   # điền các biến cần dùng, xem bảng bên dưới
npm run dev
```

Mở http://localhost:3000. Đổi tone, chế độ biểu diễn và đọc MusicXML chạy được ngay mà không cần backend.

### Backend (tuỳ chọn)

```bash
cd backend
cp .env.example .env         # điền DB_PASSWORD, JWT_KEY, INTERNAL_API_SECRET, ANALYTICS_HASH_SALT
docker compose up -d         # PostgreSQL 16 cho môi trường dev
export $(grep -v '^#' .env | xargs)
./mvnw spring-boot:run -Dspring-boot.run.profiles=dev
```

Chi tiết xem [`backend/README.md`](backend/README.md).

### Nhận dạng sheet từ ảnh và PDF (tuỳ chọn)

Chạy `omr-worker` bằng Docker, sau đó đặt `OMR_WORKER_URL` và `OMR_WORKER_TOKEN` cho frontend. Lệnh đầy đủ có trong [`frontend/README.md`](frontend/README.md#đọc-và-đổi-tone-từ-sheet-nhạc). Worker chạy trên Linux x86-64.

## Biến môi trường

Frontend (`frontend/.env.local`, mẫu ở [`frontend/.env.example`](frontend/.env.example)):

| Biến | Bắt buộc khi | Ghi chú |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` | Dùng tài khoản, thư viện, setlist, chia sẻ, cộng đồng | Lấy từ Firebase Console. `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` và `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` không bắt buộc. |
| `API_BASE_URL` | Gọi backend (thống kê, đăng nhập legacy) | Ví dụ `http://localhost:8080`. |
| `SESSION_SECRET` | Dùng session của backend | Base64 của 32 byte ngẫu nhiên. |
| `INTERNAL_API_SECRET` | Gọi API nội bộ của backend | Tối thiểu 32 ký tự, phải khớp với backend. |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Đăng nhập Google qua backend | Phải khớp `GOOGLE_CLIENT_ID` của backend. |
| `OMR_WORKER_URL`, `OMR_WORKER_TOKEN` | Nhận dạng PDF/ảnh | Chỉ dùng ở server. |

Biến của backend và stack triển khai: xem [`backend/.env.example`](backend/.env.example) và [`docs/deployment/Environment-Variables.md`](docs/deployment/Environment-Variables.md).

## Kiểm thử

```bash
cd frontend
npm test          # unit test: đổi tone, nhận diện tone, store, sheet, playback, route nhận dạng
npm run lint
npm run build
```

Kiểm thử luật Firestore bằng Emulator, chạy từ thư mục gốc repo (cần Java và đã `npm install` trong `frontend/`):

```bash
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-toneshift-stage "npm --prefix frontend run test:firestore"
```

Backend và worker:

```bash
(cd backend && ./mvnw test)                  # cần Docker đang chạy (Testcontainers)
(cd omr-worker && npm install && npm test)
```

## Triển khai

Stack Compose gồm PostgreSQL, backend, frontend và (tuỳ chọn) omr-worker. Nginx được cài trên máy chủ (cấu hình mẫu [`nginx/toneshift.conf`](nginx/toneshift.conf)), không nằm trong Compose.

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
# Bật thêm nhận dạng sheet:
docker compose --env-file .env.prod -f docker-compose.prod.yml --profile omr up -d --build
```

Luôn truyền `--env-file`. Nếu thiếu, các secret sẽ rỗng và service dừng ngay khi khởi động. Khi bật profile `omr`, đặt `OMR_WORKER_URL=http://omr-worker:8080`.

Đặt các biến `NEXT_PUBLIC_FIREBASE_*` trong `.env.prod`: chúng được nhúng vào bản build của frontend.

Khi nâng cấp từ bản cũ: triển khai rules và index trước, rồi tới frontend. Sau đó một moderator bấm "Tính lại điểm đánh giá" trong `/admin/community` để bài cũ xuất hiện ở mục "Điểm cao".

Khi phát hành các tính năng dùng Firestore, triển khai cả rules lẫn index cho dự án đích, rồi kiểm tra index đã sẵn sàng trước khi mở luồng Cộng đồng:

```bash
npx -y firebase-tools@latest deploy --only firestore --project <firebase-project-id>
```

## Tài liệu

- [Tổng quan dự án](docs/OVERVIEW.md) và [lộ trình MVP](docs/MVP_ROADMAP.md) (viết từ giai đoạn đầu, một số lựa chọn công nghệ đã thay đổi)
- [Mô tả tính năng](docs/features/)
- [Thiết kế](docs/designs/)
- [Backend](docs/backend/00-Backend-Overview.md)
- [Biến môi trường khi triển khai](docs/deployment/Environment-Variables.md)

## Giấy phép

[MIT](LICENSE)
