package vn.toneshift.api.analytics.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.toneshift.api.analytics.config.AnalyticsProperties;
import vn.toneshift.api.analytics.repository.DailyPageViewRepository;
import vn.toneshift.api.analytics.repository.DailyVisitStatsRepository;
import vn.toneshift.api.analytics.repository.DailyVisitorRepository;
import vn.toneshift.api.common.ratelimit.RateLimiter;
import vn.toneshift.api.common.util.HashUtils;
import vn.toneshift.api.common.web.ClientContext;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;

/**
 * Records page views and unique visitors atomically.
 */
@Service
@RequiredArgsConstructor
public class VisitTrackingService {

    private static final Duration DEBOUNCE_WINDOW = Duration.ofSeconds(30);
    private static final int MAX_DISTINCT_PATHS_PER_DAY = 500;

    private final PathNormalizer pathNormalizer;
    private final RateLimiter rateLimiter;
    private final AnalyticsProperties properties;
    private final Clock clock;
    private final DailyVisitStatsRepository visitStatsRepository;
    private final DailyPageViewRepository pageViewRepository;
    private final DailyVisitorRepository visitorRepository;

    /**
     * Records a page view for the current client.
     *
     * @param rawPath   the raw path visited
     * @param client    the resolved client context
     * @param userAgent the client user agent
     */
    @Transactional
    public void recordPageView(String rawPath, ClientContext client, String userAgent) {
        String path = pathNormalizer.normalize(rawPath);

        // 1. Debounce rapid refresh spam on same path & client within 30s
        String identityKey = (client.deviceId() != null && !client.deviceId().isBlank())
                ? client.deviceId()
                : client.ip();
        String gateKey = "track:gate:" + identityKey + ":" + path;
        if (!rateLimiter.tryGate(gateKey, DEBOUNCE_WINDOW)) {
            return;
        }

        // 2. Resolve current date in the configured timezone
        LocalDate today = LocalDate.now(clock.withZone(properties.zone()));

        // 3. Compute privacy-preserving visitor hash
        String effectiveIdentity = (client.deviceId() != null && !client.deviceId().isBlank())
                ? client.deviceId()
                : (client.ip() + "|" + (userAgent != null ? userAgent : ""));
        String visitorHash = HashUtils.hmacSha256Hex(properties.hashSalt(), today + "|" + effectiveIdentity);

        // 4. Atomic deduplication: insert into daily_visitors
        int inserted = visitorRepository.insertIfAbsent(today, visitorHash);
        int uniqueIncrement = inserted > 0 ? 1 : 0;

        // 5. Atomic upsert into daily_visit_stats
        visitStatsRepository.upsertVisitStats(today, uniqueIncrement);

        // 6. Path bucket limiting: cap distinct paths per day at 500
        String storedPath = path;
        if (!pageViewRepository.existsByDayAndPath(today, path)) {
            long currentPathCount = pageViewRepository.countPathsByDay(today);
            if (currentPathCount >= MAX_DISTINCT_PATHS_PER_DAY) {
                storedPath = PathNormalizer.OTHER;
            }
        }

        // 7. Atomic upsert into daily_page_views
        pageViewRepository.upsertPageView(today, storedPath);
    }
}
