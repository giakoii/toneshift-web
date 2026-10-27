package vn.toneshift.api.analytics;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import vn.toneshift.api.analytics.config.AnalyticsProperties;
import vn.toneshift.api.analytics.repository.DailyPageViewRepository;
import vn.toneshift.api.analytics.repository.DailyVisitStatsRepository;
import vn.toneshift.api.analytics.repository.DailyVisitorRepository;
import vn.toneshift.api.analytics.service.AnalyticsCleanupJob;
import vn.toneshift.api.common.enums.Role;
import vn.toneshift.api.common.enums.UserStatus;
import vn.toneshift.api.common.ratelimit.RateLimiter;
import vn.toneshift.api.security.JwtService;
import vn.toneshift.api.support.AbstractIntegrationTest;
import vn.toneshift.api.user.entity.User;
import vn.toneshift.api.user.repository.UserRepository;

import java.time.Clock;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
class VisitAnalyticsIntegrationTest extends AbstractIntegrationTest {

    private static final String INTERNAL_SECRET = "test-internal-secret-min-32-chars-long";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private DailyVisitStatsRepository visitStatsRepository;

    @Autowired
    private DailyPageViewRepository pageViewRepository;

    @Autowired
    private DailyVisitorRepository visitorRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private RateLimiter rateLimiter;

    @Autowired
    private AnalyticsCleanupJob cleanupJob;

    @Autowired
    private AnalyticsProperties analyticsProperties;

    @Autowired
    private Clock clock;

    @BeforeEach
    void cleanUp() {
        visitorRepository.deleteAll();
        pageViewRepository.deleteAll();
        visitStatsRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void recordsPageViewsAndDeduplicatesDailyUniqueVisitors() throws Exception {
        String deviceId = UUID.randomUUID().toString();

        // Visit 3 different paths from the same device
        trackPage("/converter", "192.168.1.10", deviceId).andExpect(status().isNoContent());
        trackPage("/community", "192.168.1.10", deviceId).andExpect(status().isNoContent());
        trackPage("/s/AbCd123", "192.168.1.10", deviceId).andExpect(status().isNoContent());

        // A second device visits /converter
        String deviceId2 = UUID.randomUUID().toString();
        trackPage("/converter", "192.168.1.20", deviceId2).andExpect(status().isNoContent());

        LocalDate today = today();
        var stats = visitStatsRepository.findById(today);
        assertThat(stats).isPresent();
        assertThat(stats.get().getPageViews()).isEqualTo(4);
        assertThat(stats.get().getUniqueVisitors()).isEqualTo(2);

        // Path /s/AbCd123 should be normalized to /s/:code
        assertThat(pageViewRepository.existsByDayAndPath(today, "/s/:code")).isTrue();
    }

    @Test
    void debounceFiltersRapidRefreshOnSamePath() throws Exception {
        String deviceId = UUID.randomUUID().toString();

        // 1st request succeeds
        trackPage("/converter", "192.168.1.50", deviceId).andExpect(status().isNoContent());

        // Immediate 2nd request on same path is debounced by tryGate
        trackPage("/converter", "192.168.1.50", deviceId).andExpect(status().isNoContent());

        LocalDate today = today();
        var stats = visitStatsRepository.findById(today);
        assertThat(stats).isPresent();
        assertThat(stats.get().getPageViews()).isEqualTo(1);
    }

    @Test
    void adminEndpointsRequireRoleAdmin() throws Exception {
        // Unauthenticated -> 401
        mockMvc.perform(get("/api/admin/analytics/visits"))
                .andExpect(status().isUnauthorized());

        // Authenticated with USER role -> 403
        User user = createUser("user@test.com", Role.USER);
        String userToken = jwtService.createAccessToken(user);
        mockMvc.perform(get("/api/admin/analytics/visits")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userToken))
                .andExpect(status().isForbidden());

        // Authenticated with ADMIN role -> 200
        User admin = createUser("admin@test.com", Role.ADMIN);
        String adminToken = jwtService.createAccessToken(admin);
        mockMvc.perform(get("/api/admin/analytics/visits")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totals").exists())
                .andExpect(jsonPath("$.days").isArray());

        mockMvc.perform(get("/api/admin/analytics/top-pages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pages").isArray());
    }

    @Test
    void cleanupJobDeletesOldVisitorHashes() {
        LocalDate fourDaysAgo = today().minusDays(4);
        visitorRepository.insertIfAbsent(fourDaysAgo, "old-hash-1");
        visitorRepository.insertIfAbsent(today(), "today-hash-1");

        cleanupJob.cleanupOldVisitors();

        assertThat(visitorRepository.count()).isEqualTo(1);
    }

    private org.springframework.test.web.servlet.ResultActions trackPage(String path, String ip, String deviceId) throws Exception {
        return mockMvc.perform(post("/api/internal/analytics/page-views")
                .header("X-Internal-Secret", INTERNAL_SECRET)
                .header("X-Client-IP", ip)
                .header("X-Device-Id", deviceId)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"path\":\"" + path + "\"}"));
    }

    // The service counts days in the analytics zone, not the JVM's; a CI box on UTC would otherwise
    // look up the wrong day between 17:00 and 24:00 UTC.
    private LocalDate today() {
        return LocalDate.now(clock.withZone(analyticsProperties.zone()));
    }

    private User createUser(String email, Role role) {
        User u = new User(email, "Test User", role, UserStatus.ACTIVE);
        return userRepository.save(u);
    }
}
