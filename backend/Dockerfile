# Stage 1: Build JAR
FROM eclipse-temurin:21.0.13.1_2-jdk-alpine-3.24 AS builder
WORKDIR /workspace
COPY mvnw pom.xml ./
COPY .mvn .mvn
# A Windows checkout gives mvnw CRLF endings, which sh cannot run.
RUN sed -i 's/\r$//' mvnw && chmod +x mvnw && ./mvnw dependency:go-offline -B

COPY src src
RUN ./mvnw clean package -DskipTests -B

# Stage 2: Runtime JRE
FROM eclipse-temurin:21.0.13.1_2-jre-alpine-3.24 AS runner
WORKDIR /app

# Numeric ids so orchestrators can verify the container does not run as root. logs/ is the one
# directory the application writes to.
RUN addgroup -S -g 10001 toneshift && adduser -S -u 10001 toneshift -G toneshift \
    && mkdir logs && chown toneshift:toneshift logs
USER 10001:10001

COPY --from=builder /workspace/target/*.jar app.jar

ENV JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -Duser.timezone=UTC"
EXPOSE 8080

ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar app.jar"]
