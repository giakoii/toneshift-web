package vn.toneshift.api.analytics.dto;

import java.time.LocalDate;
import java.util.List;

public record VisitStatsResponse(
        LocalDate from,
        LocalDate to,
        String zone,
        VisitTotals totals,
        List<DailyStatItem> days) {
}
