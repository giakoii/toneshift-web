package vn.toneshift.api.common.ratelimit;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * In-memory rate limiter using Bucket4j with an LRU cache to cap memory usage.
 */
@Component
public class RateLimiter {

    /** Maximum number of buckets tracked before the oldest entry is evicted. */
    public static final int MAX_TRACKED_ENTRIES = 10_000;

    private final Map<String, Bucket> buckets = Collections.synchronizedMap(
            new LinkedHashMap<>(16, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Bucket> eldest) {
                    return size() > MAX_TRACKED_ENTRIES;
                }
            });

    private final Map<String, Instant> gateTimestamps = Collections.synchronizedMap(
            new LinkedHashMap<>(16, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Instant> eldest) {
                    return size() > MAX_TRACKED_ENTRIES;
                }
            });

    /**
     * Attempts to consume 1 token from the bucket identified by {@code key}.
     *
     * @param key            the bucket key (e.g., endpoint + dimension + identifier)
     * @param capacity       maximum tokens
     * @param refillDuration time required to refill the full capacity
     * @return the consumption probe
     */
    public ConsumptionProbe tryConsume(String key, int capacity, Duration refillDuration) {
        Bucket bucket = buckets.computeIfAbsent(key, ignored -> Bucket.builder()
                .addLimit(Bandwidth.builder()
                        .capacity(capacity)
                        .refillGreedy(capacity, refillDuration)
                        .build())
                .build());
        return bucket.tryConsumeAndReturnRemaining(1);
    }

    /**
     * Debounce / gating check: returns {@code true} and records the timestamp if this key has NOT been seen
     * within the specified {@code window}; returns {@code false} if called again too soon.
     *
     * @param key    the identifier
     * @param window minimum elapsed duration required between actions
     * @return {@code true} if allowed, {@code false} if gated
     */
    public boolean tryGate(String key, Duration window) {
        Instant now = Instant.now();
        synchronized (gateTimestamps) {
            Instant previous = gateTimestamps.get(key);
            if (previous != null && Duration.between(previous, now).compareTo(window) < 0) {
                return false;
            }
            gateTimestamps.put(key, now);
            return true;
        }
    }

    /**
     * Clears the bucket for a key (e.g., upon successful login to reset failed attempt counts).
     *
     * @param key the bucket key to remove
     */
    public void reset(String key) {
        buckets.remove(key);
        gateTimestamps.remove(key);
    }
}
