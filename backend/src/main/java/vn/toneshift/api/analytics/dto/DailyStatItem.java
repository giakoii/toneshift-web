package vn.toneshift.api.analytics.dto;

import java.time.LocalDate;

public record DailyStatItem(
        LocalDate date,
        long pageViews,
        long uniqueVisitors) {
}
