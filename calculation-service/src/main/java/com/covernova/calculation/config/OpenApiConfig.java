package com.covernova.calculation.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.servers.Server;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;

@Configuration
public class OpenApiConfig {

    @Value("${server.servlet.context-path:/bancs-calc}")
    private String contextPath;

    @Bean
    public OpenAPI bancsCalculationOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("CoverNova — BaNCS Core Calculation Microservice")
                        .version("1.0.0")
                        .description("Dedicated standalone Java Spring Boot calculation microservice deployed on the BaNCS server and integrated exclusively with the CoverNova Insurance Portal. All endpoints are generic and routed by productCode.")
                        .contact(new Contact()
                                .name("CoverNova x BaNCS Integration Team")
                                .email("calc-engine@covernova.local")))
                .servers(List.of(
                        new Server().url(contextPath).description("BaNCS Calculation Engine (Context Path)")
                ));
    }
}
