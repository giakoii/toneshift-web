package vn.toneshift.api.common.ratelimit;

import io.github.bucket4j.ConsumptionProbe;
import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

class RateLimiterTest {

    private final RateLimiter limiter = new RateLimiter();

    @Test
    void consumesTokensUntilCapacityExhausted() {
        String key = "test:consume";
        int capacity = 3;

        for (int i = 0; i < capacity; i++) {
            ConsumptionProbe probe = limiter.tryConsume(key, capacity, Duration.ofMinutes(1));
            assertThat(probe.isConsumed()).isTrue();
        }

        // 4th consume fails
        ConsumptionProbe probe = limiter.tryConsume(key, capacity, Duration.ofMinutes(1));
        assertThat(probe.isConsumed()).isFalse();
        assertThat(probe.getRemainingTokens()).isEqualTo(0);
    }

    @Test
    void tryGateAllowsFirstAttemptAndGatesSubsequentWithinWindow() {
        String key = "test:gate";
        Duration window = Duration.ofMinutes(1);

        // 1st attempt passes
        assertThat(limiter.tryGate(key, window)).isTrue();

        // 2nd attempt within window is blocked
        assertThat(limiter.tryGate(key, window)).isFalse();

        // Different key passes
        assertThat(limiter.tryGate("test:gate:other", window)).isTrue();
    }

    @Test
    void resetClearsBucket() {
        String key = "test:reset";
        limiter.tryConsume(key, 1, Duration.ofMinutes(1));

        // Exhausted
        assertThat(limiter.tryConsume(key, 1, Duration.ofMinutes(1)).isConsumed()).isFalse();

        // Reset
        limiter.reset(key);

        // Can consume again
        assertThat(limiter.tryConsume(key, 1, Duration.ofMinutes(1)).isConsumed()).isTrue();
    }
}
