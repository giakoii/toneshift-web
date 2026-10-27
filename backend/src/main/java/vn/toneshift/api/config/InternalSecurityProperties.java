package vn.toneshift.api.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * Secret key for internal server-to-server calls between Next.js and Spring Boot.
 */
@Validated
@ConfigurationProperties(prefix = "app.security")
public record InternalSecurityProperties(
        @NotBlank(message = "INTERNAL_API_SECRET không được để trống")
        @Size(min = 32, message = "INTERNAL_API_SECRET phải có tối thiểu 32 ký tự")
        String internalSecret) {
}
