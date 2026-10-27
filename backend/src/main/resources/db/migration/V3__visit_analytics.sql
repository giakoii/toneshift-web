-- 1. Bảng lưu số liệu tổng hợp theo ngày (Lưu vĩnh viễn)
CREATE TABLE daily_visit_stats (
    day              DATE        PRIMARY KEY,
    page_views       BIGINT      NOT NULL DEFAULT 0,
    unique_visitors  BIGINT      NOT NULL DEFAULT 0,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_daily_visit_stats_counts CHECK (page_views >= 0 AND unique_visitors >= 0)
);

-- 2. Bảng lưu số liệu phân rã theo từng trang mỗi ngày (Lưu vĩnh viễn)
-- Không cần index riêng cho day: cột day đứng đầu primary key nên truy vấn theo khoảng ngày đã dùng được PK.
CREATE TABLE daily_page_views (
    day              DATE         NOT NULL,
    path             VARCHAR(200) NOT NULL,
    page_views       BIGINT       NOT NULL DEFAULT 0,
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (day, path),
    CONSTRAINT ck_daily_page_views_count CHECK (page_views >= 0)
);

-- 3. Bảng tạm khử trùng khách truy cập trong ngày (Chỉ giữ 3 ngày, job định kỳ tự dọn)
-- VARCHAR thay vì CHAR: entity map String thành varchar, ddl-auto=validate từ chối cột bpchar.
CREATE TABLE daily_visitors (
    day              DATE         NOT NULL,
    visitor_hash     VARCHAR(64)  NOT NULL, -- HMAC-SHA256 hex
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (day, visitor_hash)
);
