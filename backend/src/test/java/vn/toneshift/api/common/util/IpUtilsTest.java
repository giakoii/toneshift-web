package vn.toneshift.api.common.util;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class IpUtilsTest {

    @Test
    void groupsIpv6BySlash64() {
        assertThat(IpUtils.rateLimitKey("2001:db8:1:2::1"))
                .isEqualTo(IpUtils.rateLimitKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd"))
                .isNotEqualTo(IpUtils.rateLimitKey("2001:db8:1:3::1"));
    }

    @Test
    void leavesIpv4AndGarbageAlone() {
        assertThat(IpUtils.rateLimitKey("192.0.2.1")).isEqualTo("192.0.2.1");
        assertThat(IpUtils.rateLimitKey("::ffff:192.0.2.1")).isEqualTo("192.0.2.1");
        assertThat(IpUtils.rateLimitKey("not:an:ip")).isEqualTo("not:an:ip");
    }
}
