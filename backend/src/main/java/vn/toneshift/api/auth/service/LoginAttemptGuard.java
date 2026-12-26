package vn.toneshift.api.auth.service;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.EstimationProbe;
import org.springframework.stereotype.Component;
import vn.toneshift.api.common.exception.RateLimitedException;
import vn.toneshift.api.common.logging.AppLog;
import vn.toneshift.api.common.util.HashUtils;
import vn.toneshift.api.common.util.IpUtils;
import vn.toneshift.api.config.RateLimitProperties;

import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Limits failed sign-ins twice over: tightly per account and client address, so a stranger cannot
 * lock the owner out, and loosely per account across all addresses against distributed guessing.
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
     * Checks that neither the address nor the account as a whole has used up its failed attempts.
     *
     * @param email    the login email
     * @param clientIp the client address
     * @throws RateLimitedException if the sign-in is currently locked out
     */
    public void checkAllowed(String email, String clientIp) {
        checkBucket(sourceKey(email, clientIp));
        checkBucket(accountKey(email));
    }

    /**
     * Records a failed login attempt.
     *
     * @param email    the login email
     * @param clientIp the client address
     */
    public void recordFailure(String email, String clientIp) {
        consume(sourceKey(email, clientIp), properties.loginAccountPerHour());
        consume(accountKey(email), properties.loginAccountGlobalPerHour());
    }

    /**
     * Clears this address's failed attempts upon a successful login. The account-wide count is left
     * to refill on its own, so the owner signing in does not reset a distributed attack.
     *
     * @param email    the login email
     * @param clientIp the client address
     */
    public void recordSuccess(String email, String clientIp) {
        buckets.remove(sourceKey(email, clientIp));
    }

    private void checkBucket(String key) {
        Bucket bucket = buckets.get(key);
        if (bucket == null) {
            return;
        }
        // Only estimates: tokens count failures, so a check must not spend one before the password is known.
        EstimationProbe probe = bucket.estimateAbilityToConsume(1);
        if (!probe.canBeConsumed()) {
            long retryAfter = Math.max(TimeUnit.NANOSECONDS.toSeconds(probe.getNanosToWaitForRefill()), 1);
            log.warn("Tài khoản đang bị tạm khoá do thử sai nhiều lần: key={}", key);
            throw new RateLimitedException(retryAfter,
                    "Tài khoản tạm thời bị giới hạn do đăng nhập sai nhiều lần. Vui lòng thử lại sau.");
        }
    }

    private void consume(String key, int capacity) {
        buckets.computeIfAbsent(key, ignored -> Bucket.builder()
                        .addLimit(Bandwidth.builder()
                                .capacity(capacity)
                                .refillGreedy(capacity, WINDOW)
                                .build())
                        .build())
                .tryConsume(1);
    }

    private String accountKey(String email) {
        return HashUtils.sha256Hex(email.trim().toLowerCase(Locale.ROOT));
    }

    private String sourceKey(String email, String clientIp) {
        return accountKey(email) + ":" + IpUtils.rateLimitKey(clientIp);
    }
}
