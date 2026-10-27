package vn.toneshift.api.common.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import vn.toneshift.api.common.exception.ErrorCode;
import vn.toneshift.api.config.InternalSecurityProperties;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.regex.Pattern;

/**
 * Validates the internal shared secret from Next.js server-to-server calls.
 *
 * <p>When the secret matches, headers {@code X-Client-IP} and {@code X-Device-Id} are trusted;
 * otherwise they are ignored and {@link HttpServletRequest#getRemoteAddr()} is used.
 * Calls to internal endpoints ({@code /api/internal/**}) without a valid secret are rejected with 404
 * to hide their existence.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 5)
public class ClientContextFilter extends OncePerRequestFilter {

    public static final String INTERNAL_SECRET_HEADER = "X-Internal-Secret";
    public static final String CLIENT_IP_HEADER = "X-Client-IP";
    public static final String DEVICE_ID_HEADER = "X-Device-Id";

    private static final String INTERNAL_PATH = "/api/internal";
    private static final Pattern UUID_PATTERN = Pattern.compile(
            "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

    private final InternalSecurityProperties properties;
    private final ApiErrorWriter errorWriter;

    public ClientContextFilter(InternalSecurityProperties properties, ApiErrorWriter errorWriter) {
        this.properties = properties;
        this.errorWriter = errorWriter;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String incomingSecret = request.getHeader(INTERNAL_SECRET_HEADER);
        boolean secretMatches = isSecretValid(incomingSecret);

        // Written directly rather than via sendError: the container would forward to /error, which goes
        // back through Spring Security and comes out as a 401 that reveals the endpoint exists.
        if (!secretMatches && isInternalPath(RequestPaths.of(request))) {
            errorWriter.write(request, response, ErrorCode.NOT_FOUND);
            return;
        }

        String ip = request.getRemoteAddr();
        String deviceId = null;

        if (secretMatches) {
            String forwardedIp = request.getHeader(CLIENT_IP_HEADER);
            if (forwardedIp != null && !forwardedIp.isBlank()) {
                ip = forwardedIp.trim();
            }

            String rawDeviceId = request.getHeader(DEVICE_ID_HEADER);
            if (rawDeviceId != null && UUID_PATTERN.matcher(rawDeviceId.trim()).matches()) {
                deviceId = rawDeviceId.trim();
            }
        }

        request.setAttribute(ClientContext.ATTRIBUTE_KEY, new ClientContext(ip, deviceId, secretMatches));
        filterChain.doFilter(request, response);
    }

    private static boolean isInternalPath(String path) {
        return path.equals(INTERNAL_PATH) || path.startsWith(INTERNAL_PATH + "/");
    }

    private boolean isSecretValid(String incomingSecret) {
        if (incomingSecret == null || incomingSecret.isBlank()) {
            return false;
        }
        String expected = properties.internalSecret();
        if (expected == null || expected.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
                incomingSecret.getBytes(StandardCharsets.UTF_8),
                expected.getBytes(StandardCharsets.UTF_8));
    }
}
