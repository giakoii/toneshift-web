package vn.toneshift.api.analytics;

import org.junit.jupiter.api.Test;
import vn.toneshift.api.analytics.service.PathNormalizer;

import static org.assertj.core.api.Assertions.assertThat;

class PathNormalizerTest {

    private final PathNormalizer normalizer = new PathNormalizer();

    @Test
    void normalizesShareLinksToTemplate() {
        assertThat(normalizer.normalize("/s/AbCdEf1234")).isEqualTo("/s/:code");
        assertThat(normalizer.normalize("/s/share-123_abc")).isEqualTo("/s/:code");
    }

    @Test
    void normalizesCommunityLinksToTemplate() {
        assertThat(normalizer.normalize("/community/bai-hat-so-1")).isEqualTo("/community/:slug");
        assertThat(normalizer.normalize("/community/song.slug_123")).isEqualTo("/community/:slug");
    }

    @Test
    void stripsQueryStringsAndHashes() {
        assertThat(normalizer.normalize("/converter?key=C#chords")).isEqualTo("/converter");
        assertThat(normalizer.normalize("/community?page=2&sort=new")).isEqualTo("/community");
    }

    @Test
    void handlesNullAndBlankDefaultsToRoot() {
        assertThat(normalizer.normalize(null)).isEqualTo("/");
        assertThat(normalizer.normalize("")).isEqualTo("/");
        assertThat(normalizer.normalize("   ")).isEqualTo("/");
    }

    @Test
    void ensuresLeadingSlash() {
        assertThat(normalizer.normalize("converter")).isEqualTo("/converter");
    }

    @Test
    void truncatesPathLongerThan200Chars() {
        String longPath = "/" + "a".repeat(250);
        String result = normalizer.normalize(longPath);
        assertThat(result).hasSize(200);
    }

    @Test
    void collapsesRepeatedAndTrailingSlashes() {
        assertThat(normalizer.normalize("//converter//")).isEqualTo("/converter");
        assertThat(normalizer.normalize("/converter/")).isEqualTo("/converter");
        assertThat(normalizer.normalize("/")).isEqualTo("/");
    }

    /** Anyone can post to the tracking route, so junk must not turn into its own row. */
    @Test
    void foldsMalformedPathsIntoOther() {
        assertThat(normalizer.normalize("/<script>alert(1)</script>")).isEqualTo(PathNormalizer.OTHER);
        assertThat(normalizer.normalize("/bài-hát")).isEqualTo(PathNormalizer.OTHER);
        assertThat(normalizer.normalize("/a%20b")).isEqualTo(PathNormalizer.OTHER);
        assertThat(normalizer.normalize("/../admin")).isEqualTo(PathNormalizer.OTHER);
        assertThat(normalizer.normalize("/./converter")).isEqualTo(PathNormalizer.OTHER);
    }
}
