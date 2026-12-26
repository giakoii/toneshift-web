package vn.toneshift.api.common.util;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.HexFormat;

/**
 * Helpers for client addresses.
 */
public final class IpUtils {

    private static final int IPV6_PREFIX_BYTES = 8;

    // Holder class, not instantiable.
    private IpUtils() {
    }

    /**
     * Returns the value to rate limit an address by. A subscriber usually holds a whole IPv6 /64, so
     * those are grouped; IPv4 addresses and anything unparseable are returned unchanged.
     *
     * @param ip the client address
     * @return the grouping key
     */
    public static String rateLimitKey(String ip) {
        // Only strings with a colon are parsed: Java treats those as literals and never resolves them.
        if (ip == null || ip.indexOf(':') < 0) {
            return ip;
        }
        try {
            InetAddress address = InetAddress.getByName(ip);
            if (address instanceof Inet6Address) {
                return HexFormat.of().formatHex(address.getAddress(), 0, IPV6_PREFIX_BYTES) + "/64";
            }
            // IPv4-mapped form (::ffff:a.b.c.d).
            return address.getHostAddress();
        } catch (UnknownHostException e) {
            return ip;
        }
    }
}
