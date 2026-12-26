package vn.toneshift.api.common.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Rejects passwords longer than the 72 UTF-8 bytes BCrypt can hash. {@code @Size} counts
 * characters, so it lets through multi-byte passwords that are too long.
 */
@Documented
@Constraint(validatedBy = BcryptLengthValidator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
public @interface BcryptLength {

    String message() default "mật khẩu quá dài (tối đa 72 byte)";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
