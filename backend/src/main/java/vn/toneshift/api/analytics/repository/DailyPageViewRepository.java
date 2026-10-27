package vn.toneshift.api.analytics.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;
import vn.toneshift.api.analytics.entity.DailyPageView;
import vn.toneshift.api.analytics.entity.DailyPageViewId;

import java.time.LocalDate;
import java.util.List;

public interface DailyPageViewRepository extends JpaRepository<DailyPageView, DailyPageViewId> {

    List<DailyPageView> findByDayBetweenOrderByDayAsc(LocalDate from, LocalDate to);

    @Query("SELECT COUNT(p) FROM DailyPageView p WHERE p.day = :day")
    long countPathsByDay(@Param("day") LocalDate day);

    boolean existsByDayAndPath(LocalDate day, String path);

    @Modifying
    @Transactional
    @Query(value = """
            INSERT INTO daily_page_views (day, path, page_views, updated_at)
            VALUES (:day, :path, 1, now())
            ON CONFLICT (day, path) DO UPDATE
            SET page_views = daily_page_views.page_views + 1,
                updated_at = now()
            """, nativeQuery = true)
    void upsertPageView(@Param("day") LocalDate day, @Param("path") String path);

    interface TopPageProjection {
        String getPath();
        long getPageViews();
    }

    @Query(value = """
            SELECT path, SUM(page_views) as pageViews
            FROM daily_page_views
            WHERE day BETWEEN :from AND :to
            GROUP BY path
            ORDER BY pageViews DESC
            LIMIT :limit
            """, nativeQuery = true)
    List<TopPageProjection> findTopPages(@Param("from") LocalDate from, @Param("to") LocalDate to, @Param("limit") int limit);
}
