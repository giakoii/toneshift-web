package vn.toneshift.api.common.exception;

/**
 * Thrown when an action is rate limited, carrying the number of seconds the client must wait.
 */
public class RateLimitedException extends ApiException {

    private final long retryAfterSeconds;

    public RateLimitedException(long retryAfterSeconds) {
        super(ErrorCode.RATE_LIMITED);
        this.retryAfterSeconds = Math.max(retryAfterSeconds, 1);
    }

    public RateLimitedException(long retryAfterSeconds, String message) {
        super(ErrorCode.RATE_LIMITED, message);
        this.retryAfterSeconds = Math.max(retryAfterSeconds, 1);
    }

    public long retryAfterSeconds() {
        return retryAfterSeconds;
    }
}
