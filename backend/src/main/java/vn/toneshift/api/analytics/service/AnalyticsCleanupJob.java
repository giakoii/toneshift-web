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

/**
 * Removes temporary visitor hash entries older than 3 days to preserve database space and enforce data privacy.
 */
@Component
@RequiredArgsConstructor
public class AnalyticsCleanupJob {

    private static final AppLog log = AppLog.get(AnalyticsCleanupJob.class);

    /** Daily visitor hash deduplication records are retained for 3 days. */
    private static final int RETENTION_DAYS = 3;
    private static final long ONE_DAY_MS = 24 * 60 * 60 * 1000L;
    private static final long INITIAL_DELAY_MS = 60 * 1000L;

    private final DailyVisitorRepository dailyVisitors;
    private final AnalyticsProperties properties;
    private final Clock clock;

    /**
     * Deletes temporary visitor hashes past retention.
     */
    @Scheduled(fixedDelay = ONE_DAY_MS, initialDelay = INITIAL_DELAY_MS)
    @Transactional
    public void cleanupOldVisitors() {
        LocalDate cutoffDay = LocalDate.now(clock.withZone(properties.zone())).minusDays(RETENTION_DAYS);
        int deletedCount = dailyVisitors.deleteByDayBefore(cutoffDay);
        if (deletedCount > 0) {
            log.info("Dọn dẹp analytics: Đã xóa {} bản ghi visitor hash cũ hơn ngày {}", deletedCount, cutoffDay);
        }
    }
}
