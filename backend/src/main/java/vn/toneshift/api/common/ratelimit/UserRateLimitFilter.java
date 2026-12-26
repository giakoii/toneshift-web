package vn.toneshift.api.common.ratelimit;

import io.github.bucket4j.ConsumptionProbe;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import vn.toneshift.api.common.exception.ErrorCode;
import vn.toneshift.api.common.logging.AppLog;
import vn.toneshift.api.common.web.ApiErrorWriter;
import vn.toneshift.api.common.web.RequestPaths;
import vn.toneshift.api.config.RateLimitProperties;

import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.TimeUnit;

/**
 * Security-chain rate limit filter: limits authenticated users by their user identifier.
 */
@Component
public class UserRateLimitFilter extends OncePerRequestFilter {

    private static final AppLog log = AppLog.get(UserRateLimitFilter.class);

    private final ApiErrorWriter errorWriter;
    private final RateLimiter rateLimiter;
    private final RateLimitProperties properties;

    public UserRateLimitFilter(ApiErrorWriter errorWriter, RateLimiter rateLimiter, RateLimitProperties properties) {
        this.errorWriter = errorWriter;
        this.rateLimiter = rateLimiter;
        this.properties = properties;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || "anonymousUser".equals(auth.getName())) {
            filterChain.doFilter(request, response);
            return;
        }

        String userId = auth.getName();
        String uri = RequestPaths.of(request);
        String method = request.getMethod();

        if (uri.startsWith("/api/admin/analytics/")) {
            if (!checkUserLimit(request, response, "admin:analytics:user", userId, properties.adminAnalyticsPerMinuteUser())) {
                return;
            }
        } else if ("POST".equalsIgnoreCase(method) || "PUT".equalsIgnoreCase(method)
                || "PATCH".equalsIgnoreCase(method) || "DELETE".equalsIgnoreCase(method)) {
            if (!checkUserLimit(request, response, "write:default:user", userId, properties.defaultWritePerMinuteUser())) {
                return;
            }
        } else if (("GET".equalsIgnoreCase(method) || "HEAD".equalsIgnoreCase(method)) && uri.startsWith("/api/")) {
            if (!checkUserLimit(request, response, "read:default:user", userId, properties.defaultReadPerMinuteUser())) {
                return;
            }
        }

        filterChain.doFilter(request, response);
    }

    private boolean checkUserLimit(HttpServletRequest request, HttpServletResponse response,
                                   String rulePrefix, String userId, int limit) throws IOException {
        String key = rulePrefix + ":" + userId;
        ConsumptionProbe probe = rateLimiter.tryConsume(key, limit, Duration.ofMinutes(1));
        if (!probe.isConsumed()) {
            long retryAfterSeconds = Math.max(TimeUnit.NANOSECONDS.toSeconds(probe.getNanosToWaitForRefill()), 1);
            log.warn("Chặn user {} quá giới hạn: {} {}", userId, request.getMethod(), request.getRequestURI());
            response.setHeader(HttpHeaders.RETRY_AFTER, String.valueOf(retryAfterSeconds));
            response.setHeader("X-RateLimit-Limit", String.valueOf(limit));
            response.setHeader("X-RateLimit-Remaining", "0");
            errorWriter.write(request, response, ErrorCode.RATE_LIMITED);
            return false;
        }
        return true;
    }
}
