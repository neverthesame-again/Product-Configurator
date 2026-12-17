package com.covernova.calculation.controller;

import com.covernova.calculation.dto.GenericBenefitDtos;
import com.covernova.calculation.dto.JeevanRakshaDtos;
import com.covernova.calculation.dto.PremiumDtos;
import com.covernova.calculation.exception.CalculationDomainException;
import com.covernova.calculation.service.BenefitCalculationDispatcher;
import com.covernova.calculation.service.JeevanRakshaCalculationService;
import com.covernova.calculation.service.PremiumCalculationService;
import com.covernova.calculation.service.ProductRateCatalogService;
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
 * 100% generic, product-code-driven REST API for the standalone BaNCS Calculation Engine.
 * Zero product-specific endpoints — every calculation resolves rules, rates, and rebates
 * from static JSON configuration keyed by productCode (or IRDAI UIN).
 *
 * Served under the Spring Boot context path (default: /bancs-calc):
 * - GET  /bancs-calc/api/v1/health
 * - GET  /bancs-calc/api/v1/products/{productCode}/rules
 * - POST /bancs-calc/api/v1/quotes/calculate
 * - GET  /bancs-calc/api/v1/quotes/audit/{quoteId}
 * - POST /bancs-calc/api/v1/benefits/calculate
 * - POST /bancs-calc/api/v1/premium/calculate
 */
@RestController
@RequestMapping("/api/v1")
@Tag(
        name = "BaNCS Calculation Engine",
        description = "Generic product-code-driven insurance quote, premium, benefit, and rules APIs backed by static JSON rate tables"
)
public class CalculationController {

    private final ProductRateCatalogService catalog;
    private final BenefitCalculationDispatcher benefitDispatcher;
    private final PremiumCalculationService premiumService;
    private final JeevanRakshaCalculationService quoteService;

    @Value("${server.servlet.context-path:/bancs-calc}")
    private String contextPath;

    public CalculationController(
            ProductRateCatalogService catalog,
            BenefitCalculationDispatcher benefitDispatcher,
            PremiumCalculationService premiumService,
            JeevanRakshaCalculationService quoteService
    ) {
        this.catalog = catalog;
        this.benefitDispatcher = benefitDispatcher;
        this.premiumService = premiumService;
        this.quoteService = quoteService;
    }

    @GetMapping("/health")
    @Operation(summary = "Health check and dynamically loaded product codes from static JSON")
    public Map<String, Object> health() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", "UP");
        out.put("service", "bancs-calculation-service");
        out.put("contextPath", contextPath);
        out.put("runtime", "Java " + System.getProperty("java.version") + " / Spring Boot 3.4");
        out.put("rateTableSource", "static JSON (config/product_rules.json, config/rate_tables.json, config/rebate_tables.json)");
        out.put("timestamp", Instant.now().toString());
        out.put("supportedProductCodes", catalog.supportedProductCodes());
        return out;
    }

    @GetMapping("/products/{productCode}/rules")
    @Operation(
            summary = "Inspect PRODUCT_RULE, RATE_TABLE, and REBATE_TABLE for any productCode or UIN",
            description = "Returns the static JSON configuration for any supported product (e.g., LIC-894, LIC-BJ, LIC-JA, AVIVA-LSP, AVIVA-DS, or IRDAI UIN)."
    )
    public Map<String, Object> getProductRules(@PathVariable String productCode) {
        return catalog.getProductRulesPayload(productCode);
    }

    @PostMapping("/quotes/calculate")
    @Operation(
            summary = "Generic product-code-driven quote calculation (eligibility, rates, rebates, benefits & QUOTE_AUDIT)",
            description = "Routes dynamically by productCode (or UIN) using static JSON product_rules.json, rate_tables.json, and rebate_tables.json. No product-specific API required."
    )
    public JeevanRakshaDtos.QuoteResponse calculateQuote(@Valid @RequestBody JeevanRakshaDtos.QuoteRequest request) {
        return quoteService.calculateQuote(request);
    }

    @GetMapping("/quotes/audit/{quoteId}")
    @Operation(summary = "Retrieve persisted QUOTE_AUDIT record and calculation trace by quoteId")
    public JeevanRakshaDtos.QuoteAuditRecord getQuoteAudit(@PathVariable String quoteId) {
        return quoteService.findAudit(quoteId)
                .orElseThrow(() -> new CalculationDomainException(
                        "QUOTE_NOT_FOUND",
                        "No QUOTE_AUDIT found for quoteId: " + quoteId,
                        404,
                        List.of("Quote ID not found")
                ));
    }

    @PostMapping("/benefits/calculate")
    @Operation(summary = "Generic product benefit & payout calculation routed by productCode or UIN")
    public GenericBenefitDtos.Response calculateBenefits(@Valid @RequestBody GenericBenefitDtos.Request request) {
        return benefitDispatcher.dispatch(request);
    }

    @PostMapping("/premium/calculate")
    @Operation(summary = "Generic premium, statutory GST, modal loading & HLV/PIR calculation routed by product_code or UIN")
    public PremiumDtos.Response calculatePremium(@Valid @RequestBody PremiumDtos.Request request) {
        return premiumService.calculate(request);
    }
}
