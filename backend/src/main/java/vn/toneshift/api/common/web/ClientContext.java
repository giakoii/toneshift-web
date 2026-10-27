package vn.toneshift.api.common.web;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Carries the client's resolved IP address and device identifier.
 *
 * @param ip       the caller's IP: the one forwarded by the Next.js server when {@code trusted}, else the socket address
 * @param deviceId the anonymous device id forwarded by the Next.js server, or {@code null}
 * @param trusted  whether the request carried a valid internal secret, i.e. came from the Next.js server
 */
public record ClientContext(String ip, String deviceId, boolean trusted) {

    public static final String ATTRIBUTE_KEY = "vn.toneshift.client_context";

    /**
     * Resolves the {@link ClientContext} stored on the request, or creates an untrusted fallback using
     * {@link HttpServletRequest#getRemoteAddr()}.
     *
     * @param request the current request
     * @return the resolved client context
     */
    public static ClientContext from(HttpServletRequest request) {
        Object attr = request.getAttribute(ATTRIBUTE_KEY);
        if (attr instanceof ClientContext ctx) {
            return ctx;
        }
        return new ClientContext(request.getRemoteAddr(), null, false);
    }
}
