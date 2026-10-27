package vn.toneshift.api.analytics.dto;

public record VisitTotals(
        long totalPageViews,
        long totalUniqueVisitors,
        double averageViewsPerDay) {
}
