package vn.toneshift.api.analytics.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;
import vn.toneshift.api.analytics.entity.DailyVisitor;
import vn.toneshift.api.analytics.entity.DailyVisitorId;

import java.time.LocalDate;

public interface DailyVisitorRepository extends JpaRepository<DailyVisitor, DailyVisitorId> {

    @Modifying
    @Transactional
    @Query(value = """
            INSERT INTO daily_visitors (day, visitor_hash, created_at)
            VALUES (:day, :visitorHash, now())
            ON CONFLICT DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(@Param("day") LocalDate day, @Param("visitorHash") String visitorHash);

    @Modifying
    @Transactional
    @Query("DELETE FROM DailyVisitor v WHERE v.day < :cutoff")
    int deleteByDayBefore(@Param("cutoff") LocalDate cutoff);
}
