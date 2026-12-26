package vn.toneshift.api.config;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.boot.jackson.autoconfigure.JsonMapperBuilderCustomizer;
import tools.jackson.databind.cfg.DateTimeFeature;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.TimeZone;

/**
 * Configures JSON serialization: ISO-8601 UTC dates and null fields kept in responses.
 */
@Configuration
public class JacksonConfig {

    /**
     * Customizes the Jackson mapper builder with the project's JSON conventions.
     *
     * @return the builder customizer
     */
    @Bean
    public JsonMapperBuilderCustomizer jacksonCustomizer() {
        return builder -> builder
                .disable(DateTimeFeature.WRITE_DATES_AS_TIMESTAMPS)
                .changeDefaultPropertyInclusion(value -> value.withValueInclusion(JsonInclude.Include.ALWAYS))
                .defaultTimeZone(TimeZone.getTimeZone("UTC"));
    }
}
