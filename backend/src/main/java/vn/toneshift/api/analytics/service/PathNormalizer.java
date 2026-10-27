package vn.toneshift.api.analytics.service;

import org.springframework.stereotype.Component;

import java.util.regex.Pattern;

/**
 * Normalizes request paths so dynamic routes (such as song slugs and share codes) do not fragment analytics data.
 *
 * <p>The path comes from the browser and anyone can post any string to the tracking route, so only
 * well-formed paths are kept; everything else is folded into {@link #OTHER} instead of becoming its own row.
 */
@Component
public class PathNormalizer {

    /** Bucket for paths that are malformed or exceed the daily distinct-path cap. */
    public static final String OTHER = "(other)";

    private static final Pattern SHARE_PATTERN = Pattern.compile("^/s/[A-Za-z0-9_-]+$");
    private static final Pattern COMMUNITY_PATTERN = Pattern.compile("^/community/[A-Za-z0-9_.-]+$");
    private static final Pattern SAFE_PATH = Pattern.compile("^(/[A-Za-z0-9._~-]+)*/?$");
    private static final Pattern DOT_SEGMENT = Pattern.compile("(^|/)\\.{1,2}(/|$)");
    private static final Pattern REPEATED_SLASHES = Pattern.compile("/{2,}");
    private static final int MAX_PATH_LENGTH = 200;

    /**
     * Normalizes a raw path into a clean, templated path.
     *
     * @param rawPath the raw path from client
     * @return the normalized template path, or {@link #OTHER} when the path is not well-formed
     */
    public String normalize(String rawPath) {
        if (rawPath == null || rawPath.isBlank()) {
            return "/";
        }
        String path = rawPath.split("\\?", 2)[0].split("#", 2)[0].trim();
        if (!path.startsWith("/")) {
            path = "/" + path;
        }
        path = REPEATED_SLASHES.matcher(path).replaceAll("/");
        if (path.length() > MAX_PATH_LENGTH) {
            path = path.substring(0, MAX_PATH_LENGTH);
        }
        if (path.length() > 1 && path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        if (!SAFE_PATH.matcher(path).matches() || DOT_SEGMENT.matcher(path).find()) {
            return OTHER;
        }
        if (SHARE_PATTERN.matcher(path).matches()) {
            return "/s/:code";
        }
        if (COMMUNITY_PATTERN.matcher(path).matches()) {
            return "/community/:slug";
        }
        return path;
    }
}
