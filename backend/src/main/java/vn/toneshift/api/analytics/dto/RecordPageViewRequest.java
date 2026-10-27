package vn.toneshift.api.analytics.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RecordPageViewRequest(
        @NotBlank(message = "Path không được để trống")
        @Size(max = 200, message = "Path tối đa 200 ký tự")
        String path) {
}
