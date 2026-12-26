package vn.toneshift.api.auth.dto;

import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.NotBlank;

/**
 * Carries a refresh token, for both rotation and logout.
 *
 * @param refreshToken the raw refresh token previously issued
 */
public record RefreshRequest(@NotBlank @Size(max = 512) String refreshToken) {
}
