This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

### Chia sẻ, Setlist và kiểm duyệt

Trong một bài đã lưu ở Thư viện, tạo hoặc thu hồi link xem. Link hiển thị bản đã lưu tại lúc tạo. Bài gửi lên Cộng đồng cần được duyệt trước khi xuất hiện công khai. Mở Setlist từ menu Tài khoản để sắp xếp bài trong Thư viện cho một buổi diễn.

Quyền kiểm duyệt được cấp theo UID Firebase Auth. Người có quyền quản lý dự án tạo tài liệu `communityModerators/{uid}` trong Firestore cho từng tài khoản được giao kiểm duyệt. Tài khoản đó dùng trang `/admin/community`. Xóa tài liệu thành viên để thu hồi quyền.

Chạy kiểm thử quy tắc từ thư mục gốc repo với Firestore Emulator.

```sh
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-toneshift-stage "npm --prefix frontend run test:firestore"
```

Khi phát hành các tính năng này, triển khai cả rules và indexes cho dự án đích. Kiểm tra index đã sẵn sàng trước khi mở luồng Cộng đồng.

### Đọc và đổi tone từ sheet nhạc

Mở `/sheet` để nhập MusicXML, chọn phần nhạc, khuông hoặc bè, sửa nốt theo ô nhịp và xuất tên nốt theo Đô–Rê–Mi hoặc C–D–E. Trình duyệt đọc trực tiếp các tệp `.musicxml`, `.xml` và `.mxl` tối đa 8 MiB. Khi sao chép hoặc tải `.txt`, `|` phân cách ô nhịp, `[ ]` nhóm các nốt đồng thời, `—` biểu thị dấu lặng và số sau tên nốt chỉ quãng tám. Kết quả tách theo khuông và bè khi chọn nhiều bè. Trường độ vẫn có trong màn hình rà soát.

PDF, PNG và JPEG tối đa 4 MiB được gửi tới worker Audiveris. Worker nhận dạng **bản nhạc in** và trả MusicXML tối đa 4 MiB để rà soát. Công cụ đọc cao độ được viết trên khuông, kể cả với nhạc cụ chuyển giọng. Kết quả nhận dạng ảnh cần được đối chiếu với bản gốc.

Từ thư mục gốc repo, chạy worker và frontend cục bộ bằng PowerShell:

```powershell
$env:OMR_WORKER_TOKEN = node -p "require('node:crypto').randomBytes(32).toString('hex')"
docker build -t toneshift-omr ./omr-worker
docker run --detach --rm --name toneshift-omr --publish 127.0.0.1:3451:8080 --memory 2g --cpus 2 --pids-limit 128 --read-only --tmpfs /tmp:size=128m,exec,nosuid,nodev --cap-drop ALL --security-opt no-new-privileges --env OMR_WORKER_TOKEN toneshift-omr
$env:OMR_WORKER_URL = "http://127.0.0.1:3451"
npm --prefix frontend run dev
```

Khi chạy cả stack bằng Docker Compose, bật profile `omr`. Đặt `OMR_WORKER_URL=http://omr-worker:8080` và `OMR_WORKER_TOKEN` trong tệp môi trường của Compose. Nếu frontend chạy trên Vercel, đặt hai biến này ở môi trường server của dự án và dùng địa chỉ HTTPS mà Vercel có thể gọi tới worker. Native worker chạy trên Linux x86-64. [Tài liệu Audiveris](https://audiveris.github.io/audiveris/_pages/handbook/)

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
