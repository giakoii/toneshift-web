package vn.toneshift.api.analytics.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import vn.toneshift.api.analytics.dto.RecordPageViewRequest;
import vn.toneshift.api.analytics.service.VisitTrackingService;
import vn.toneshift.api.common.exception.ErrorCode;
import vn.toneshift.api.common.exception.NotFoundException;
import vn.toneshift.api.common.web.ClientContext;

/**
 * Internal endpoint called by Next.js BFF server to record page views.
 *
 * <p>Protected by {@code ClientContextFilter} verifying {@code X-Internal-Secret}.
 */
@RestController
@RequestMapping("/api/internal/analytics")
@RequiredArgsConstructor
public class InternalAnalyticsController {

    private final VisitTrackingService trackingService;

    @PostMapping("/page-views")
    public ResponseEntity<Void> recordPageView(@Valid @RequestBody RecordPageViewRequest request,
                                               HttpServletRequest servletRequest) {
        ClientContext client = ClientContext.from(servletRequest);
        // ClientContextFilter already rejects untrusted calls; checked again here because this route is
        // permitAll in Spring Security, so the secret is the only thing standing in front of it.
        if (!client.trusted()) {
            throw new NotFoundException(ErrorCode.NOT_FOUND);
        }
        String userAgent = servletRequest.getHeader(HttpHeaders.USER_AGENT);
        trackingService.recordPageView(request.path(), client, userAgent);
        return ResponseEntity.noContent().build();
    }
}
