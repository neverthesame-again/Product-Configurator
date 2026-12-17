package com.covernova.calculation.controller;

import com.covernova.calculation.dto.GenericBenefitDtos;
import com.covernova.calculation.dto.PremiumDtos;
import com.covernova.calculation.service.BenefitCalculationDispatcher;
import com.covernova.calculation.service.PremiumCalculationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Generic, product-code-driven REST API for the standalone BaNCS Calculation Engine.
 *
 * Served under the Spring Boot context path (default: /bancs-calc):
 * - GET  /bancs-calc/api/v1/health
 * - POST /bancs-calc/api/v1/benefits/calculate
 * - POST /bancs-calc/api/v1/premium/calculate
 */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "BaNCS Calculation Engine", description = "Generic product-code-driven insurance benefit and premium calculation APIs")
public class CalculationController {

    private final BenefitCalculationDispatcher benefitDispatcher;
    private final PremiumCalculationService premiumService;

    @Value("${server.servlet.context-path:/bancs-calc}")
    private String contextPath;

    public CalculationController(
            BenefitCalculationDispatcher benefitDispatcher,
            PremiumCalculationService premiumService
    ) {
        this.benefitDispatcher = benefitDispatcher;
        this.premiumService = premiumService;
    }

    @GetMapping("/health")
    @Operation(summary = "Health check for the BaNCS Calculation Engine")
    public Map<String, Object> health() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", "UP");
        out.put("service", "bancs-calculation-service");
        out.put("contextPath", contextPath);
        out.put("runtime", "Java " + System.getProperty("java.version") + " / Spring Boot 3.4");
        out.put("timestamp", Instant.now().toString());
        out.put("supportedProductCodes", List.of("LIC-JA", "LIC-BJ", "AVIVA-LSP", "AVIVA-DS", "LIC-894"));
        return out;
    }

    @PostMapping("/benefits/calculate")
    @Operation(summary = "Generic product benefit & payout calculation routed by productCode")
    public GenericBenefitDtos.Response calculateBenefits(@Valid @RequestBody GenericBenefitDtos.Request request) {
        return benefitDispatcher.dispatch(request);
    }

    @PostMapping("/premium/calculate")
    @Operation(summary = "Generic premium, statutory GST, modal loading & HLV/PIR calculation routed by product_code")
    public PremiumDtos.Response calculatePremium(@Valid @RequestBody PremiumDtos.Request request) {
        return premiumService.calculate(request);
    }
}
