package vn.toneshift.api.security;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import vn.toneshift.api.support.AbstractIntegrationTest;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

/** Runs over a real connector, so chunked bodies and container behaviour are exercised. */
@AutoConfigureTestRestTemplate
class HardeningIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    @Test
    void answersWrongMethodAndContentTypeWithClientErrors() {
        ResponseEntity<String> wrongMethod = rest.getForEntity("/api/auth/login", String.class);
        // GET is not public on /api/auth/**, so authentication is checked first.
        assertThat(wrongMethod.getStatusCode().value()).isEqualTo(401);

        ResponseEntity<String> wrongType = post("/api/auth/login", MediaType.TEXT_PLAIN, "x");
        assertThat(wrongType.getStatusCode().value()).isEqualTo(415);

        ResponseEntity<String> unknown = post("/api/auth/nope", MediaType.APPLICATION_JSON, "{}");
        assertThat(unknown.getStatusCode().value()).isEqualTo(404);

        ResponseEntity<String> method = rest.postForEntity("/actuator/health", null, String.class);
        assertThat(method.getStatusCode().value()).isIn(401, 405);
    }

    @Test
    void rejectsOversizedBodiesWithAndWithoutADeclaredLength() {
        String big = "{\"email\":\"" + "a".repeat(70_000) + "\"}";
        assertThat(post("/api/auth/login", MediaType.APPLICATION_JSON, big).getStatusCode().value())
                .isEqualTo(413);

        // A stream of unknown length is sent chunked.
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        for (String body : new String[]{big, "{}"}) {
            InputStreamResource stream = new InputStreamResource(
                    new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8))) {
                @Override
                public long contentLength() {
                    return -1;
                }
            };
            int status = rest.postForEntity("/api/auth/login", new HttpEntity<>(stream, headers), String.class)
                    .getStatusCode().value();
            assertThat(status).isEqualTo(body.length() > 2 ? 413 : 400);
        }
    }

    @Test
    void rejectsPasswordsBcryptCannotHash() {
        // 30 characters but 90 UTF-8 bytes.
        String password = "\u1ea1".repeat(29) + "1a";
        ResponseEntity<String> response = post("/api/auth/register", MediaType.APPLICATION_JSON,
                "{\"name\":\"A\",\"email\":\"long@example.com\",\"password\":\"" + password + "\"}");
        assertThat(response.getStatusCode().value()).isEqualTo(400);
        assertThat(response.getBody()).contains("VALIDATION_FAILED");
    }

    private ResponseEntity<String> post(String path, MediaType type, String body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(type);
        return rest.postForEntity(path, new HttpEntity<>(body.getBytes(StandardCharsets.UTF_8), headers),
                String.class);
    }
}
