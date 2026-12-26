# Gia cố máy chủ production

Áp dụng cho triển khai 1 VPS bằng `docker-compose.prod.yml` và `nginx/toneshift.conf`.

## 1. Nginx

Yêu cầu nginx >= 1.19.4 (`ssl_reject_handshake`).

```bash
sudo rm /etc/nginx/sites-enabled/default        # nếu không sẽ lỗi "duplicate default server"
sudo cp nginx/toneshift.conf /etc/nginx/sites-available/toneshift.conf
sudo ln -sf /etc/nginx/sites-available/toneshift.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

| Giới hạn (theo IPv4 hoặc IPv6 /64) | Giá trị |
|---|---|
| Mọi request | 30 r/s, burst 50; 60 request đồng thời |
| Mọi `POST` (Server Action) | 5 r/s, burst 20 |
| `POST /login`, `POST /register` | 10 r/phút, burst 5 |
| `/api/sheet/recognize` | 6 r/phút, burst 3; 1 lượt đồng thời |

- Vượt giới hạn trả `429`. Người dùng chung một IP (NAT) dùng chung hạn mức.
- Server Action có thể được POST vào đường dẫn khác `/login`; khi đó chỉ còn zone `POST` chung và rate limit của backend.
- Nếu đặt CDN/proxy phía trước nginx, phải cấu hình `set_real_ip_from` + `real_ip_header` cho đúng dải IP của nó, nếu không mọi người dùng chung một hạn mức.
- HSTS chưa bật `includeSubDomains`; chỉ thêm khi mọi subdomain đã chạy HTTPS.

## 2. Tường lửa (ufw)

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw limit OpenSSH          # đổi thành cổng SSH thực tế nếu khác 22, làm TRƯỚC khi enable
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

Docker ghi trực tiếp vào iptables nên **cổng publish của container đi vòng qua ufw**. Chỉ publish dạng
`127.0.0.1:cổng:cổng` (compose hiện chỉ publish `127.0.0.1:3000`). Kiểm tra bằng `sudo ss -tlnp`.

Nên làm thêm: SSH chỉ dùng key (`PasswordAuthentication no`, `PermitRootLogin no`), bật
`unattended-upgrades`, cài `fail2ban` cho SSH.

## 3. Mạng và container

| Mạng | Thành viên | Ra Internet |
|---|---|---|
| `db` (internal) | postgres, backend | Không |
| `app` | backend, frontend | Có (SMTP, khoá Google) |
| `omr` (internal) | frontend, omr-worker | Không |

Backend ghi log ra stdout và vào volume `backend_logs` (`/app/logs`). Xem log:
`docker compose --env-file .env.prod -f docker-compose.prod.yml logs -f backend`.

## 4. Role cơ sở dữ liệu tối thiểu quyền

Mặc định `DB_USERNAME` là `POSTGRES_USER`, tức **superuser**. Tách ra như sau: superuser chỉ dùng để quản trị,
backend dùng `toneshift_app` (sở hữu database để Flyway chạy được migration, không có quyền superuser).

1. Sao lưu (mục 5).
2. Dừng backend: `docker compose --env-file .env.prod -f docker-compose.prod.yml stop backend`
   (cài mới: chỉ chạy `up -d postgres`).
3. Lưu đoạn SQL dưới đây thành `app-role.sql` rồi chạy (thay `toneshift` nếu user/database khác):

```bash
read -rs APP_DB_PASSWORD && export APP_DB_PASSWORD     # mật khẩu mới, openssl rand -hex 32
docker compose --env-file .env.prod -f docker-compose.prod.yml exec -T -e APP_DB_PASSWORD postgres \
  sh -c 'psql -v ON_ERROR_STOP=1 -v pw="$APP_DB_PASSWORD" -U toneshift -d toneshift' < app-role.sql
```

<!-- app-role.sql -->
```sql
CREATE ROLE toneshift_app LOGIN PASSWORD :'pw'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

SELECT format('ALTER DATABASE %I OWNER TO toneshift_app', current_database()) \gexec
ALTER SCHEMA public OWNER TO toneshift_app;

-- Chuyển quyền sở hữu các đối tượng đã có (trừ đối tượng của extension).
-- Sequence gắn với cột tự đổi chủ theo bảng.
SELECT format('ALTER TABLE %s OWNER TO toneshift_app', c.oid::regclass)
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass
                  AND d.objid = c.oid AND (d.deptype = 'e' OR (c.relkind = 'S' AND d.deptype IN ('a', 'i'))))
\gexec

SELECT format('ALTER ROUTINE %s OWNER TO toneshift_app', p.oid::regprocedure)
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass
                  AND d.objid = p.oid AND d.deptype = 'e')
\gexec

SELECT format('ALTER TYPE %s OWNER TO toneshift_app', t.oid::regtype)
FROM pg_type t
WHERE t.typnamespace = 'public'::regnamespace AND t.typtype IN ('e', 'd')
  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_type'::regclass
                  AND d.objid = t.oid AND d.deptype = 'e')
\gexec
```

4. Sửa `.env.prod`:

```ini
DB_ADMIN_USERNAME=toneshift
DB_ADMIN_PASSWORD=<mật khẩu superuser hiện tại>
DB_USERNAME=toneshift_app
DB_PASSWORD=<mật khẩu mới ở bước 3>
```

5. `docker compose --env-file .env.prod -f docker-compose.prod.yml up -d` và kiểm tra backend `healthy`.

Đổi biến `DB_ADMIN_PASSWORD` không đổi mật khẩu trong volume đã khởi tạo; muốn đổi thì dùng `\password`.

## 5. Sao lưu

Dữ liệu cần giữ: PostgreSQL, Firestore, `.env.prod` (cất trong trình quản lý mật khẩu, không để chung với bản dump).

`/usr/local/bin/toneshift-backup.sh` (quyền `700`, chủ `root`; cần `age`, khoá riêng cất **ngoài** VPS):

```bash
#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/toneshift                       # thư mục chứa repo và .env.prod
dir=/var/backups/toneshift
mkdir -p "$dir"
out="$dir/db-$(date +%F-%H%M).dump.age"
docker compose --env-file .env.prod -f docker-compose.prod.yml exec -T postgres \
  sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' | age -r "age1...khoá-công-khai" > "$out.tmp"
mv "$out.tmp" "$out"
find "$dir" -name 'db-*.dump.age' -mtime +14 -delete
# Đồng bộ ra ngoài VPS, ví dụ: rclone copy "$out" remote:toneshift-backup
```

Cron: `30 2 * * * /usr/local/bin/toneshift-backup.sh` (`sudo crontab -e`), theo dõi lỗi của cron.

**Thử khôi phục định kỳ** (bản sao lưu chưa khôi phục thử thì chưa đáng tin), trên máy khác:

```bash
docker run -d --name restore-test -e POSTGRES_PASSWORD=temp-only postgres:16-alpine
sleep 10
age -d -i key.txt db-....dump.age | docker exec -i restore-test pg_restore -U postgres -d postgres --no-owner
docker exec restore-test psql -U postgres -c '\dt'
docker rm -f -v restore-test
```

Khôi phục thật vào hệ thống đã tách role: `pg_restore --no-owner --role=toneshift_app`.

Firestore: bật Point-in-time recovery hoặc lịch backup trong Google Cloud Console (cần gói Blaze).
