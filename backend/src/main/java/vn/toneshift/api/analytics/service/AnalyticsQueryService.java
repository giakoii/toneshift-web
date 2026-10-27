package vn.toneshift.api.analytics.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.toneshift.api.analytics.config.AnalyticsProperties;
import vn.toneshift.api.analytics.dto.DailyStatItem;
import vn.toneshift.api.analytics.dto.TopPageItem;
import vn.toneshift.api.analytics.dto.TopPagesResponse;
import vn.toneshift.api.analytics.dto.VisitStatsResponse;
import vn.toneshift.api.analytics.dto.VisitTotals;
import vn.toneshift.api.analytics.entity.DailyVisitStats;
import vn.toneshift.api.analytics.repository.DailyPageViewRepository;
import vn.toneshift.api.analytics.repository.DailyVisitStatsRepository;
import vn.toneshift.api.common.exception.ApiException;
import vn.toneshift.api.common.exception.ErrorCode;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Queries analytics data for admin dashboards with zero-filling and date validations.
 */
@Service
@RequiredArgsConstructor
public class AnalyticsQueryService {

    private static final int DEFAULT_DAYS = 30;
    private static final int MAX_DAYS = 366;
    private static final int DEFAULT_TOP_LIMIT = 20;
    private static final int MAX_TOP_LIMIT = 50;

    private final AnalyticsProperties properties;
    private final Clock clock;
    private final DailyVisitStatsRepository visitStatsRepository;
    private final DailyPageViewRepository pageViewRepository;

    /**
     * Retrieves daily visit statistics for the given date range, with zero-filling for days without traffic.
     *
     * @param from start date (inclusive)
     * @param to   end date (inclusive)
     * @return the aggregated response
     */
    @Transactional(readOnly = true)
    public VisitStatsResponse getVisitStats(LocalDate from, LocalDate to) {
        LocalDate resolvedTo = to != null ? to : LocalDate.now(clock.withZone(properties.zone()));
        LocalDate resolvedFrom = from != null ? from : resolvedTo.minusDays(DEFAULT_DAYS - 1);

        validateDateRange(resolvedFrom, resolvedTo);

        List<DailyVisitStats> dbRecords = visitStatsRepository.findByDayBetweenOrderByDayAsc(resolvedFrom, resolvedTo);
        Map<LocalDate, DailyVisitStats> recordMap = dbRecords.stream()
                .collect(Collectors.toMap(DailyVisitStats::getDay, Function.identity()));

        List<DailyStatItem> days = new ArrayList<>();
        long totalPageViews = 0;
        long totalUniqueVisitors = 0;

        LocalDate current = resolvedFrom;
        while (!current.isAfter(resolvedTo)) {
            DailyVisitStats stat = recordMap.get(current);
            long views = stat != null ? stat.getPageViews() : 0L;
            long uniques = stat != null ? stat.getUniqueVisitors() : 0L;

            days.add(new DailyStatItem(current, views, uniques));
            totalPageViews += views;
            totalUniqueVisitors += uniques;

            current = current.plusDays(1);
        }

        long dayCount = ChronoUnit.DAYS.between(resolvedFrom, resolvedTo) + 1;
        double avgViews = dayCount > 0
                ? BigDecimal.valueOf((double) totalPageViews / dayCount).setScale(1, RoundingMode.HALF_UP).doubleValue()
                : 0.0;

        VisitTotals totals = new VisitTotals(totalPageViews, totalUniqueVisitors, avgViews);
        return new VisitStatsResponse(resolvedFrom, resolvedTo, properties.zone().getId(), totals, days);
    }

    /**
     * Retrieves top visited pages for the given date range.
     *
     * @param from  start date (inclusive)
     * @param to    end date (inclusive)
     * @param limit maximum number of pages to return
     * @return the top pages response
     */
    @Transactional(readOnly = true)
    public TopPagesResponse getTopPages(LocalDate from, LocalDate to, Integer limit) {
        LocalDate resolvedTo = to != null ? to : LocalDate.now(clock.withZone(properties.zone()));
        LocalDate resolvedFrom = from != null ? from : resolvedTo.minusDays(DEFAULT_DAYS - 1);

        validateDateRange(resolvedFrom, resolvedTo);

        int resolvedLimit = (limit != null && limit > 0) ? Math.min(limit, MAX_TOP_LIMIT) : DEFAULT_TOP_LIMIT;
        List<DailyPageViewRepository.TopPageProjection> projections = pageViewRepository.findTopPages(
                resolvedFrom, resolvedTo, resolvedLimit);

        long grandTotalViews = projections.stream()
                .mapToLong(DailyPageViewRepository.TopPageProjection::getPageViews)
                .sum();

        List<TopPageItem> items = projections.stream()
                .map(p -> {
                    double pct = grandTotalViews > 0
                            ? BigDecimal.valueOf(((double) p.getPageViews() / grandTotalViews) * 100)
                            .setScale(1, RoundingMode.HALF_UP).doubleValue()
                            : 0.0;
                    return new TopPageItem(p.getPath(), p.getPageViews(), pct);
                })
                .toList();

        return new TopPagesResponse(items);
    }

    private void validateDateRange(LocalDate from, LocalDate to) {
        if (from.isAfter(to)) {
            throw new ApiException(ErrorCode.MALFORMED_REQUEST, "Ngày bắt đầu (from) không được lớn hơn ngày kết thúc (to)");
        }
        long daysBetween = ChronoUnit.DAYS.between(from, to) + 1;
        if (daysBetween > MAX_DAYS) {
            throw new ApiException(ErrorCode.MALFORMED_REQUEST, "Khoảng thời gian thống kê tối đa là " + MAX_DAYS + " ngày");
        }
    }
}
