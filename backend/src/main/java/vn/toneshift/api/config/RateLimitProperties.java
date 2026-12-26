package vn.toneshift.api.config;

import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * Multi-dimensional rate limit configuration bound from {@code app.rate-limit}.
 */
@Validated
@ConfigurationProperties(prefix = "app.rate-limit")
public record RateLimitProperties(
        @Min(1) @DefaultValue("10") int loginPerMinute,
        @Min(1) @DefaultValue("5") int registerPerMinute,
        @Min(1) @DefaultValue("5") int forgotPasswordPerMinute,
        @Min(1) @DefaultValue("10") int loginPerMinuteDevice,
        @Min(1) @DefaultValue("5") int registerPerMinuteDevice,
        @Min(1) @DefaultValue("20") int registerPerHourIp,
        @Min(1) @DefaultValue("5") int forgotPasswordPerMinuteDevice,
        @Min(1) @DefaultValue("20") int oauthPerMinuteIp,
        @Min(1) @DefaultValue("20") int oauthPerMinuteDevice,
        @Min(1) @DefaultValue("30") int refreshPerMinuteIp,
        @Min(1) @DefaultValue("30") int refreshPerMinuteDevice,
        @Min(1) @DefaultValue("120") int trackPerMinuteIp,
        @Min(1) @DefaultValue("60") int trackPerMinuteDevice,
        @Min(1) @DefaultValue("120") int defaultWritePerMinuteIp,
        @Min(1) @DefaultValue("60") int defaultWritePerMinuteDevice,
        @Min(1) @DefaultValue("60") int defaultWritePerMinuteUser,
        @Min(1) @DefaultValue("600") int defaultReadPerMinuteIp,
        @Min(1) @DefaultValue("300") int defaultReadPerMinuteDevice,
        @Min(1) @DefaultValue("300") int defaultReadPerMinuteUser,
        @Min(1) @DefaultValue("60") int adminAnalyticsPerMinuteUser,
        @Min(1) @DefaultValue("20") int loginAccountPerHour,
        @Min(1) @DefaultValue("100") int loginAccountGlobalPerHour) {
}
