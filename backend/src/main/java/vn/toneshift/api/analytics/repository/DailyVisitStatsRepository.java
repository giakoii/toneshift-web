package vn.toneshift.api.analytics.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;
import vn.toneshift.api.analytics.entity.DailyVisitStats;

import java.time.LocalDate;
import java.util.List;

public interface DailyVisitStatsRepository extends JpaRepository<DailyVisitStats, LocalDate> {

    List<DailyVisitStats> findByDayBetweenOrderByDayAsc(LocalDate from, LocalDate to);

    @Modifying
    @Transactional
    @Query(value = """
            INSERT INTO daily_visit_stats (day, page_views, unique_visitors, updated_at)
            VALUES (:day, 1, :uniqueIncrement, now())
            ON CONFLICT (day) DO UPDATE
            SET page_views = daily_visit_stats.page_views + 1,
                unique_visitors = daily_visit_stats.unique_visitors + :uniqueIncrement,
                updated_at = now()
            """, nativeQuery = true)
    void upsertVisitStats(@Param("day") LocalDate day, @Param("uniqueIncrement") int uniqueIncrement);
}
