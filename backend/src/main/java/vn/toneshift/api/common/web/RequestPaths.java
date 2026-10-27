package vn.toneshift.api.common.web;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.util.UrlPathHelper;

/**
 * Resolves the request path the same way Spring MVC and Spring Security match it.
 *
 * <p>Filters must not match on {@link HttpServletRequest#getRequestURI()}: it is not decoded, so
 * {@code /api/auth/l%6Fgin} would miss a {@code /api/auth/login} rule while MVC still routes it to the
 * login handler, letting a caller swap a strict limit for a looser one or skip a secret check.
 */
public final class RequestPaths {

    private static final UrlPathHelper PATH_HELPER = new UrlPathHelper();

    // Holder class, not instantiable.
    private RequestPaths() {
    }

    /**
     * Returns the decoded path within the application, without any {@code ;} path parameters.
     *
     * @param request the current request
     * @return the decoded path, e.g. {@code /api/auth/login}
     */
    public static String of(HttpServletRequest request) {
        return PATH_HELPER.getPathWithinApplication(request);
    }
}
