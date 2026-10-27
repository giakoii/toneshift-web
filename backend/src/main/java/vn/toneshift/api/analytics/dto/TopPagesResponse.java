package vn.toneshift.api.analytics.dto;

import java.util.List;

public record TopPagesResponse(
        List<TopPageItem> pages) {
}
