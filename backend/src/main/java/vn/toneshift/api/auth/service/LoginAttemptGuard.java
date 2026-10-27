package vn.toneshift.api.auth.service;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.EstimationProbe;
import org.springframework.stereotype.Component;
import vn.toneshift.api.common.exception.RateLimitedException;
import vn.toneshift.api.common.logging.AppLog;
import vn.toneshift.api.common.util.HashUtils;
import vn.toneshift.api.config.RateLimitProperties;

import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Guards against distributed brute-force attacks targeting a specific account across multiple IPs.
 */
@Component
public class LoginAttemptGuard {

    private static final AppLog log = AppLog.get(LoginAttemptGuard.class);
    private static final int MAX_TRACKED = 10_000;
    private static final Duration WINDOW = Duration.ofHours(1);

    private final RateLimitProperties properties;

    private final Map<String, Bucket> buckets = Collections.synchronizedMap(
            new LinkedHashMap<>(16, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Bucket> eldest) {
                    return size() > MAX_TRACKED;
                }
            });

    public LoginAttemptGuard(RateLimitProperties properties) {
        this.properties = properties;
    }

    /**
     * Checks if the account has exceeded the allowed failed login attempts.
     *
     * @param email the login email
     * @throws RateLimitedException if the account is currently locked out
     */
    public void checkAllowed(String email) {
        if (email == null || email.isBlank()) {
            return;
        }
        String key = accountKey(email);
        Bucket bucket = buckets.get(key);
        if (bucket == null) {
            return;
        }
        // Only estimates: tokens count failures, so a check must not spend one before the password is known.
        EstimationProbe probe = bucket.estimateAbilityToConsume(1);
        if (!probe.canBeConsumed()) {
            long retryAfter = Math.max(TimeUnit.NANOSECONDS.toSeconds(probe.getNanosToWaitForRefill()), 1);
            log.warn("Tài khoản đang bị tạm khoá do thử sai nhiều lần: email_hash={}", key);
            throw new RateLimitedException(retryAfter,
                    "Tài khoản tạm thời bị giới hạn do đăng nhập sai nhiều lần. Vui lòng thử lại sau.");
        }
    }

    /**
     * Records a failed login attempt for the given email.
     *
     * @param email the login email
     */
    public void recordFailure(String email) {
        if (email == null || email.isBlank()) {
            return;
        }
        String key = accountKey(email);
        int capacity = properties.loginAccountPerHour();
        Bucket bucket = buckets.computeIfAbsent(key, ignored -> Bucket.builder()
                .addLimit(Bandwidth.builder()
                        .capacity(capacity)
                        .refillGreedy(capacity, WINDOW)
                        .build())
                .build());
        bucket.tryConsume(1);
    }

    /**
     * Clears failed attempts upon a successful login.
     *
     * @param email the login email
     */
    public void recordSuccess(String email) {
        if (email != null && !email.isBlank()) {
            buckets.remove(accountKey(email));
        }
    }

    private String accountKey(String email) {
        return HashUtils.sha256Hex(email.trim().toLowerCase(Locale.ROOT));
    }
}
