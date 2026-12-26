package vn.toneshift.api.common.web;

import vn.toneshift.api.common.util.IpUtils;
import io.github.bucket4j.ConsumptionProbe;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import vn.toneshift.api.common.exception.ErrorCode;
import vn.toneshift.api.common.logging.AppLog;
import vn.toneshift.api.common.ratelimit.RateLimiter;
import vn.toneshift.api.config.RateLimitProperties;

import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.TimeUnit;

/**
 * Pre-auth rate limit filter: protects endpoints against volumetric abuse, brute force, and spam
 * based on client IP address and device identifier.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RateLimitFilter extends OncePerRequestFilter {

    private static final AppLog log = AppLog.get(RateLimitFilter.class);

    private final ApiErrorWriter errorWriter;
    private final RateLimiter rateLimiter;
    private final RateLimitProperties properties;

    public RateLimitFilter(ApiErrorWriter errorWriter, RateLimiter rateLimiter, RateLimitProperties properties) {
        this.errorWriter = errorWriter;
        this.rateLimiter = rateLimiter;
        this.properties = properties;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        ClientContext client = ClientContext.from(request);
        String uri = RequestPaths.of(request);
        String method = request.getMethod();

        // 1. Endpoint-specific rules
        if ("POST".equalsIgnoreCase(method)) {
            if ("/api/auth/login".equals(uri)) {
                if (!checkLimit(request, response, "auth:login", client, properties.loginPerMinute(), properties.loginPerMinuteDevice(), Duration.ofMinutes(1))) {
                    return;
                }
            } else if ("/api/auth/register".equals(uri)) {
                // Check 1-minute window
                if (!checkLimit(request, response, "auth:register:min", client, properties.registerPerMinute(), properties.registerPerMinuteDevice(), Duration.ofMinutes(1))) {
                    return;
                }
                // Check 1-hour window for IP
                if (!checkIpOnly(request, response, "auth:register:hr", client.ip(), properties.registerPerHourIp(), Duration.ofHours(1))) {
                    return;
                }
            } else if ("/api/auth/forgot-password".equals(uri)) {
                if (!checkLimit(request, response, "auth:forgot", client, properties.forgotPasswordPerMinute(), properties.forgotPasswordPerMinuteDevice(), Duration.ofMinutes(1))) {
                    return;
                }
            } else if (uri.startsWith("/api/auth/oauth/")) {
                if (!checkLimit(request, response, "auth:oauth", client, properties.oauthPerMinuteIp(), properties.oauthPerMinuteDevice(), Duration.ofMinutes(1))) {
                    return;
                }
            } else if ("/api/auth/refresh".equals(uri)) {
                if (!checkLimit(request, response, "auth:refresh", client, properties.refreshPerMinuteIp(), properties.refreshPerMinuteDevice(), Duration.ofMinutes(1))) {
                    return;
                }
            } else if ("/api/internal/analytics/page-views".equals(uri)) {
                if (!checkLimit(request, response, "analytics:track", client, properties.trackPerMinuteIp(), properties.trackPerMinuteDevice(), Duration.ofMinutes(1))) {
                    return;
                }
            } else {
                // Default write limit
                if (!checkLimit(request, response, "write:default", client, properties.defaultWritePerMinuteIp(), properties.defaultWritePerMinuteDevice(), Duration.ofMinutes(1))) {
                    return;
                }
            }
        } else if ("PUT".equalsIgnoreCase(method) || "PATCH".equalsIgnoreCase(method) || "DELETE".equalsIgnoreCase(method)) {
            if (!checkLimit(request, response, "write:default", client, properties.defaultWritePerMinuteIp(), properties.defaultWritePerMinuteDevice(), Duration.ofMinutes(1))) {
                return;
            }
        } else if ("GET".equalsIgnoreCase(method) || "HEAD".equalsIgnoreCase(method)) {
            // General read limit (exclude swagger/actuator)
            if (uri.startsWith("/api/")) {
                if (!checkLimit(request, response, "read:default", client, properties.defaultReadPerMinuteIp(), properties.defaultReadPerMinuteDevice(), Duration.ofMinutes(1))) {
                    return;
                }
            }
        }

        filterChain.doFilter(request, response);
    }

    private boolean checkLimit(HttpServletRequest request, HttpServletResponse response, String rulePrefix,
                               ClientContext client, int ipCapacity, int deviceCapacity, Duration window) throws IOException {
        // IP check
        if (!checkIpOnly(request, response, rulePrefix, client.ip(), ipCapacity, window)) {
            return false;
        }

        // Device check (if deviceId is present)
        if (client.deviceId() != null && !client.deviceId().isBlank()) {
            String deviceKey = rulePrefix + ":device:" + client.deviceId();
            ConsumptionProbe deviceProbe = rateLimiter.tryConsume(deviceKey, deviceCapacity, window);
            if (!deviceProbe.isConsumed()) {
                reject(request, response, deviceProbe, deviceCapacity, client.ip(), client.deviceId());
                return false;
            }
        }

        return true;
    }

    private boolean checkIpOnly(HttpServletRequest request, HttpServletResponse response, String rulePrefix,
                                String ip, int capacity, Duration window) throws IOException {
        String ipKey = rulePrefix + ":ip:" + IpUtils.rateLimitKey(ip);
        ConsumptionProbe ipProbe = rateLimiter.tryConsume(ipKey, capacity, window);
        if (!ipProbe.isConsumed()) {
            reject(request, response, ipProbe, capacity, ip, null);
            return false;
        }
        return true;
    }

    private void reject(HttpServletRequest request, HttpServletResponse response,
                        ConsumptionProbe probe, int limit, String ip, String deviceId) throws IOException {
        long retryAfterSeconds = Math.max(TimeUnit.NANOSECONDS.toSeconds(probe.getNanosToWaitForRefill()), 1);
        log.warn("Chặn vì quá giới hạn: {} {} từ IP {} (device: {})",
                request.getMethod(), request.getRequestURI(), ip, deviceId);
        response.setHeader(HttpHeaders.RETRY_AFTER, String.valueOf(retryAfterSeconds));
        response.setHeader("X-RateLimit-Limit", String.valueOf(limit));
        response.setHeader("X-RateLimit-Remaining", "0");
        errorWriter.write(request, response, ErrorCode.RATE_LIMITED);
    }
}
