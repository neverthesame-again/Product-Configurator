# Stage 1: Build standalone Spring Boot JAR with Maven & JDK 21
FROM maven:3.9.9-eclipse-temurin-21-alpine AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY src ./src
RUN mvn -q -B clean package -DskipTests

# Stage 2: Minimal JRE 21 runtime image for independent BaNCS server deployment
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
COPY --from=build /app/target/calculation-service-*.jar app.jar
COPY premium-scripts ./premium-scripts
EXPOSE 8081
ENV PORT=8081
ENV CONTEXT_PATH=/bancs-calc
ENV CORS_ORIGINS=*
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:${PORT}${CONTEXT_PATH}/api/v1/health || exit 1
ENTRYPOINT ["java", "-jar", "app.jar"]
