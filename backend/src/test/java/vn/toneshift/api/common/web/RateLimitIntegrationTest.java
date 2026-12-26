package vn.toneshift.api.common.web;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import vn.toneshift.api.auth.repository.RefreshTokenRepository;
import vn.toneshift.api.common.ratelimit.RateLimiter;
import vn.toneshift.api.support.AbstractIntegrationTest;
import vn.toneshift.api.user.repository.UserRepository;

import java.net.URI;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "app.rate-limit.login-per-minute=" + RateLimitIntegrationTest.LOGIN_LIMIT_PER_MINUTE,
        "app.rate-limit.login-per-minute-device=" + RateLimitIntegrationTest.LOGIN_LIMIT_PER_MINUTE,
        "app.rate-limit.login-account-per-hour=" + RateLimitIntegrationTest.ACCOUNT_LIMIT_PER_HOUR,
        "app.rate-limit.login-account-global-per-hour=" + RateLimitIntegrationTest.GLOBAL_LIMIT_PER_HOUR,
        "app.security.internal-secret=" + RateLimitIntegrationTest.TEST_INTERNAL_SECRET
})
class RateLimitIntegrationTest extends AbstractIntegrationTest {

    static final String LOGIN_LIMIT_PER_MINUTE = "3";
    static final String TEST_INTERNAL_SECRET = "test-internal-secret-min-32-chars-long";
    /** Above LOGIN_LIMIT so the per-address tests are always stopped by the address limit first. */
    static final String ACCOUNT_LIMIT_PER_HOUR = "5";
    static final String GLOBAL_LIMIT_PER_HOUR = "8";

    private static final int GLOBAL_LIMIT = Integer.parseInt(GLOBAL_LIMIT_PER_HOUR);

    private static final int ACCOUNT_LIMIT = Integer.parseInt(ACCOUNT_LIMIT_PER_HOUR);

    private static final int LOGIN_LIMIT = Integer.parseInt(LOGIN_LIMIT_PER_MINUTE);

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository users;

    @Autowired
    private RefreshTokenRepository refreshTokens;

    @Autowired
    private RateLimiter rateLimiter;

    @BeforeEach
    void resetDatabase() {
        refreshTokens.deleteAll();
        users.deleteAll();
    }

    @Test
    void stopsRepeatedLoginAttemptsFromTheSameAddress() throws Exception {
        // A dedicated forwarded address: buckets live for the whole cached context, and the socket
        // address 127.0.0.1 is already exhausted by spoofedIpWithoutSecretIsIgnored.
        for (int attempt = 0; attempt < LOGIN_LIMIT; attempt++) {
            mockMvc.perform(login("someone@example.com")
                            .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                            .header("X-Client-IP", "192.0.2.10"))
                    .andExpect(status().isUnauthorized());
        }

        mockMvc.perform(login("someone@example.com")
                        .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                        .header("X-Client-IP", "192.0.2.10"))
                .andExpectAll(
                        status().isTooManyRequests(),
                        jsonPath("$.code").value("RATE_LIMITED"),
                        jsonPath("$.traceId").isNotEmpty(),
                        header().exists(HttpHeaders.RETRY_AFTER),
                        header().string("X-RateLimit-Remaining", "0"));
    }

    @Test
    void separateClientIpsViaNextHaveIndependentBuckets() throws Exception {
        // Client A hits limit
        for (int attempt = 0; attempt < LOGIN_LIMIT; attempt++) {
            mockMvc.perform(login("userA@example.com")
                            .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                            .header("X-Client-IP", "198.51.100.1"))
                    .andExpect(status().isUnauthorized());
        }
        mockMvc.perform(login("userA@example.com")
                        .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                        .header("X-Client-IP", "198.51.100.1"))
                .andExpect(status().isTooManyRequests());

        // Client B from a different IP is NOT blocked
        mockMvc.perform(login("userB@example.com")
                        .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                        .header("X-Client-IP", "198.51.100.2"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void spoofedIpWithoutSecretIsIgnored() throws Exception {
        // Calling with spoofed header but NO secret uses remoteAddr
        for (int attempt = 0; attempt < LOGIN_LIMIT; attempt++) {
            mockMvc.perform(login("attacker@example.com")
                            .header("X-Client-IP", "10.0.0." + attempt))
                    .andExpect(status().isUnauthorized());
        }
        // Next attempt with another spoofed IP is still blocked because all fall back to remoteAddr (127.0.0.1)
        mockMvc.perform(login("attacker@example.com")
                        .header("X-Client-IP", "10.0.0.99"))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void limitsByDeviceIdentifier() throws Exception {
        String deviceId = UUID.randomUUID().toString();
        for (int attempt = 0; attempt < LOGIN_LIMIT; attempt++) {
            mockMvc.perform(login("device@example.com")
                            .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                            .header("X-Client-IP", "203.0.113." + attempt)
                            .header("X-Device-Id", deviceId))
                    .andExpect(status().isUnauthorized());
        }

        // Even with a fresh IP, the same device is rate limited
        mockMvc.perform(login("device@example.com")
                        .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                        .header("X-Client-IP", "203.0.113.200")
                        .header("X-Device-Id", deviceId))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void internalEndpointsRejectRequestsWithoutValidSecretWith404() throws Exception {
        mockMvc.perform(post("/api/internal/analytics/page-views")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"path\":\"/converter\"}"))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/internal/analytics/page-views")
                        .header("X-Internal-Secret", "wrong-secret")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"path\":\"/converter\"}"))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/internal/analytics/page-views")
                        .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"path\":\"/converter\"}"))
                .andExpect(status().isNoContent());
    }

    @Test
    void doesNotLimitEndpointsThatAreNotCredentialChecks() throws Exception {
        for (int attempt = 0; attempt < LOGIN_LIMIT + 5; attempt++) {
            mockMvc.perform(get("/api/user/me")).andExpect(status().isUnauthorized());
        }
    }

    /** A botnet spreads guesses over many addresses; the per-account cap still stops it. */
    @Test
    void locksAnAccountGuessedFromManyAddresses() throws Exception {
        for (int attempt = 0; attempt < GLOBAL_LIMIT; attempt++) {
            mockMvc.perform(login("victim@example.com")
                            .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                            .header("X-Client-IP", "198.18.0." + attempt))
                    .andExpect(status().isUnauthorized());
        }

        mockMvc.perform(login("victim@example.com")
                        .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                        .header("X-Client-IP", "198.18.1.1"))
                .andExpectAll(
                        status().isTooManyRequests(),
                        jsonPath("$.code").value("RATE_LIMITED"),
                        header().exists(HttpHeaders.RETRY_AFTER));
    }

    /** One address using up its attempts must not lock the owner out from elsewhere. */
    @Test
    void lockoutFromOneAddressDoesNotAffectAnother() throws Exception {
        // IPv6 addresses within one /64 count as the same source.
        for (int attempt = 0; attempt < ACCOUNT_LIMIT; attempt++) {
            rateLimiter.reset("auth:login:ip:20010db800000001/64");
            mockMvc.perform(login("owner@example.com")
                            .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                            .header("X-Client-IP", "2001:db8:0:1::" + (attempt + 1)))
                    .andExpect(status().isUnauthorized());
        }
        rateLimiter.reset("auth:login:ip:20010db800000001/64");
        mockMvc.perform(login("owner@example.com")
                        .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                        .header("X-Client-IP", "2001:db8:0:1:ffff::1"))
                .andExpect(status().isTooManyRequests());

        mockMvc.perform(login("owner@example.com")
                        .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                        .header("X-Client-IP", "2001:db8:0:2::1"))
                .andExpect(status().isUnauthorized());
    }

    /** MVC decodes the path, so a percent-encoded login URL must still hit the login limit. */
    @Test
    void encodedLoginPathCannotDodgeTheLoginLimit() throws Exception {
        URI encodedLogin = URI.create("/api/auth/l%6Fgin");
        for (int attempt = 0; attempt < LOGIN_LIMIT; attempt++) {
            mockMvc.perform(post(encodedLogin)
                            .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                            .header("X-Client-IP", "192.0.2.77")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\":\"encoded@example.com\",\"password\":\"WrongPass1\"}"))
                    .andExpect(status().isUnauthorized());
        }

        mockMvc.perform(post(encodedLogin)
                        .header("X-Internal-Secret", TEST_INTERNAL_SECRET)
                        .header("X-Client-IP", "192.0.2.77")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"encoded@example.com\",\"password\":\"WrongPass1\"}"))
                .andExpect(status().isTooManyRequests());
    }

    /** A percent-encoded internal path must not slip past the secret check to the analytics endpoint. */
    @Test
    void encodedInternalPathWithoutSecretIsStill404() throws Exception {
        mockMvc.perform(post(URI.create("/api/%69nternal/analytics/page-views"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"path\":\"/converter\"}"))
                .andExpectAll(
                        status().isNotFound(),
                        jsonPath("$.code").value("NOT_FOUND"));
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder login(String email) {
        return post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email":"%s","password":"WrongPass1"}
                        """.formatted(email));
    }
}
