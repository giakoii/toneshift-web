package vn.toneshift.api.analytics.dto;

public record TopPageItem(
        String path,
        long pageViews,
        double percentage) {
}
