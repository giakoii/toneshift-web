package vn.toneshift.api.analytics.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

import java.time.ZoneId;

/**
 * Configuration for the visit analytics module bound from {@code app.analytics}.
 */
@Validated
@ConfigurationProperties(prefix = "app.analytics")
public record AnalyticsProperties(
        @NotNull @DefaultValue("Asia/Ho_Chi_Minh") ZoneId zone,
        @NotBlank(message = "ANALYTICS_HASH_SALT không được để trống")
        @Size(min = 32, message = "ANALYTICS_HASH_SALT phải có độ dài tối thiểu 32 ký tự")
        String hashSalt) {
}
