package vn.toneshift.api.analytics.web;

import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import vn.toneshift.api.analytics.dto.TopPagesResponse;
import vn.toneshift.api.analytics.dto.VisitStatsResponse;
import vn.toneshift.api.analytics.service.AnalyticsQueryService;

import java.time.LocalDate;

/**
 * Admin endpoints for traffic and page view statistics.
 */
@RestController
@RequestMapping("/api/admin/analytics")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class AdminAnalyticsController {

    private final AnalyticsQueryService queryService;

    @GetMapping("/visits")
    public ResponseEntity<VisitStatsResponse> getVisits(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(queryService.getVisitStats(from, to));
    }

    @GetMapping("/top-pages")
    public ResponseEntity<TopPagesResponse> getTopPages(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) Integer limit) {
        return ResponseEntity.ok(queryService.getTopPages(from, to, limit));
    }
}
