package vn.toneshift.api.analytics;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import vn.toneshift.api.analytics.config.AnalyticsProperties;
import vn.toneshift.api.analytics.dto.VisitStatsResponse;
import vn.toneshift.api.analytics.entity.DailyVisitStats;
import vn.toneshift.api.analytics.repository.DailyPageViewRepository;
import vn.toneshift.api.analytics.repository.DailyVisitStatsRepository;
import vn.toneshift.api.analytics.service.AnalyticsQueryService;
import vn.toneshift.api.common.exception.ApiException;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AnalyticsQueryServiceTest {

    @Mock
    private DailyVisitStatsRepository visitStatsRepository;

    @Mock
    private DailyPageViewRepository pageViewRepository;

    private AnalyticsQueryService queryService;
    private final ZoneId zone = ZoneId.of("Asia/Ho_Chi_Minh");
    private final Clock fixedClock = Clock.fixed(Instant.parse("2026-10-24T10:00:00Z"), zone);

    @BeforeEach
    void setUp() {
        AnalyticsProperties properties = new AnalyticsProperties(zone, "test-analytics-hash-salt-min-32-chars-long");
        queryService = new AnalyticsQueryService(properties, fixedClock, visitStatsRepository, pageViewRepository);
    }

    @Test
    void zeroFillsDaysWhenNoDataInDatabase() {
        LocalDate from = LocalDate.of(2026, 10, 20);
        LocalDate to = LocalDate.of(2026, 10, 24);

        when(visitStatsRepository.findByDayBetweenOrderByDayAsc(from, to)).thenReturn(List.of());

        VisitStatsResponse response = queryService.getVisitStats(from, to);

        assertThat(response.days()).hasSize(5);
        assertThat(response.totals().totalPageViews()).isEqualTo(0);
        assertThat(response.totals().totalUniqueVisitors()).isEqualTo(0);
        assertThat(response.days()).allMatch(d -> d.pageViews() == 0 && d.uniqueVisitors() == 0);
    }

    @Test
    void correctlyAggregatesExistingDaysWithMissingDays() {
        LocalDate from = LocalDate.of(2026, 10, 22);
        LocalDate to = LocalDate.of(2026, 10, 24);

        DailyVisitStats day23 = new DailyVisitStats(
                LocalDate.of(2026, 10, 23), 100L, 20L, Instant.now());
        when(visitStatsRepository.findByDayBetweenOrderByDayAsc(from, to)).thenReturn(List.of(day23));

        VisitStatsResponse response = queryService.getVisitStats(from, to);

        assertThat(response.days()).hasSize(3);
        assertThat(response.totals().totalPageViews()).isEqualTo(100);
        assertThat(response.totals().totalUniqueVisitors()).isEqualTo(20);
        assertThat(response.totals().averageViewsPerDay()).isEqualTo(33.3);

        // Day 22 zero-filled
        assertThat(response.days().get(0).pageViews()).isEqualTo(0);
        // Day 23 filled from DB
        assertThat(response.days().get(1).pageViews()).isEqualTo(100);
        // Day 24 zero-filled
        assertThat(response.days().get(2).pageViews()).isEqualTo(0);
    }

    @Test
    void rejectsWhenFromIsAfterTo() {
        LocalDate from = LocalDate.of(2026, 10, 25);
        LocalDate to = LocalDate.of(2026, 10, 20);

        assertThatThrownBy(() -> queryService.getVisitStats(from, to))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Ngày bắt đầu (from) không được lớn hơn ngày kết thúc (to)");
    }

    @Test
    void rejectsRangeExceedingMaxDays() {
        LocalDate from = LocalDate.of(2025, 1, 1);
        LocalDate to = LocalDate.of(2026, 5, 1);

        assertThatThrownBy(() -> queryService.getVisitStats(from, to))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Khoảng thời gian thống kê tối đa");
    }
}
