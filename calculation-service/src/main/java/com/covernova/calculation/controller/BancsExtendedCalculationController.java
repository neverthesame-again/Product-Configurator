package com.covernova.calculation.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Additional generic BaNCS calculation & microservice-identity endpoints
 * exposed in Swagger UI to identify this standalone microservice for CoverNova.
 */
@RestController
@RequestMapping("/api/v1")
@Tag(
        name = "CoverNova BaNCS Servicing & Actuarial APIs",
        description = "Dedicated CoverNova microservice identity and supplementary generic BaNCS calculation endpoints"
)
public class BancsExtendedCalculationController {

    @Value("${server.servlet.context-path:/bancs-calc}")
    private String contextPath;

    public record SurrenderCalcRequest(
            @Schema(example = "LIC-BJ") @NotBlank String productCode,
            @Schema(example = "10") @Min(1) int policyYear,
            @Schema(example = "600000") @Min(0) double totalPremiumsPaid,
            @Schema(example = "250000") @Min(0) double accruedAdditions
    ) {}

    public record LoanEligibilityRequest(
            @Schema(example = "LIC-BJ") @NotBlank String productCode,
            @Schema(example = "420000") @Min(0) double surrenderValue,
            @Schema(example = "true") boolean inForce
    ) {}

    public record RevivalQuoteRequest(
            @Schema(example = "AVIVA-DS") @NotBlank String productCode,
            @Schema(example = "50000") @Min(1) double unpaidRegularPremium,
            @Schema(example = "6") @Min(1) int monthsDelayed
    ) {}

    public record RiderCalcRequest(
            @Schema(example = "AVIVA-LSP") @NotBlank String productCode,
            @Schema(example = "10000000") @Min(100000) double baseSumAssured,
            @Schema(example = "[\"ADB\", \"PTD_WAIVER\"]") List<String> riderCodes
    ) {}

    @GetMapping("/service-info")
    @Operation(
            summary = "CoverNova BaNCS Microservice Fingerprint",
            description = "Identifies this standalone BaNCS calculation microservice instance deployed exclusively for the CoverNova Insurance Portal."
    )
    public Map<String, Object> serviceInfo() {
        Map<String, Object> info = new LinkedHashMap<>();
        info.put("applicationId", "covernova-bancs-calc-engine");
        info.put("integratedPortal", "CoverNova Insurance Portal");
        info.put("serverRole", "Dedicated BaNCS Calculation Microservice");
        info.put("contextPath", contextPath);
        info.put("routingStrategy", "Generic productCode-based dispatch");
        info.put("version", "1.0.0");
        info.put("timestamp", Instant.now().toString());
        return info;
    }

    @PostMapping("/surrender/calculate")
    @Operation(
            summary = "Calculate Generic Surrender & Paid-Up Value (Demo Stub)",
            description = "Dummy generic BaNCS surrender calculation endpoint routed by productCode for CoverNova servicing demos."
    )
    public Map<String, Object> calculateSurrender(@Valid @RequestBody SurrenderCalcRequest req) {
        double gsvFactor = Math.min(0.90, 0.30 + Math.max(0, req.policyYear() - 2) * 0.05);
        double gsv = Math.round((req.totalPremiumsPaid() * gsvFactor + req.accruedAdditions() * 0.20) * 100.0) / 100.0;
        double ssv = Math.round(gsv * 1.06 * 100.0) / 100.0;

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("productCode", req.productCode().toUpperCase());
        res.put("engine", "CoverNova BaNCS Core Calculation Engine");
        res.put("mode", "DEMO_STUB");
        res.put("policyYear", req.policyYear());
        res.put("appliedGsvFactorPct", Math.round(gsvFactor * 10000.0) / 100.0);
        res.put("guaranteedSurrenderValue", gsv);
        res.put("specialSurrenderValue", ssv);
        res.put("payableSurrenderValue", Math.max(gsv, ssv));
        res.put("calculatedAt", Instant.now().toString());
        return res;
    }

    @PostMapping("/loan/eligibility")
    @Operation(
            summary = "Calculate Generic Policy Loan Eligibility (Demo Stub)",
            description = "Dummy generic BaNCS policy loan LTV & interest calculation endpoint routed by productCode."
    )
    public Map<String, Object> calculateLoanEligibility(@Valid @RequestBody LoanEligibilityRequest req) {
        double ltv = req.inForce() ? 0.90 : 0.80;
        double maxLoan = Math.round(req.surrenderValue() * ltv * 100.0) / 100.0;

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("productCode", req.productCode().toUpperCase());
        res.put("engine", "CoverNova BaNCS Core Calculation Engine");
        res.put("mode", "DEMO_STUB");
        res.put("policyStatus", req.inForce() ? "IN_FORCE" : "PAID_UP");
        res.put("maxLtvPct", ltv * 100.0);
        res.put("eligibleLoanAmount", maxLoan);
        res.put("applicableInterestRatePct", 9.5);
        res.put("compounding", "HALF_YEARLY");
        res.put("calculatedAt", Instant.now().toString());
        return res;
    }

    @PostMapping("/revival/quote")
    @Operation(
            summary = "Calculate Generic Lapsed Policy Revival Quote (Demo Stub)",
            description = "Dummy generic BaNCS revival quotation endpoint computing overdue arrears, compounding interest, and revival fee."
    )
    public Map<String, Object> calculateRevivalQuote(@Valid @RequestBody RevivalQuoteRequest req) {
        double monthlyRate = 0.09 / 12.0;
        double compoundFactor = Math.pow(1.0 + monthlyRate, req.monthsDelayed());
        double interest = Math.round((req.unpaidRegularPremium() * (compoundFactor - 1.0)) * 100.0) / 100.0;
        double revivalFee = 250.0;
        double totalPayable = Math.round((req.unpaidRegularPremium() + interest + revivalFee) * 100.0) / 100.0;

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("productCode", req.productCode().toUpperCase());
        res.put("engine", "CoverNova BaNCS Core Calculation Engine");
        res.put("mode", "DEMO_STUB");
        res.put("unpaidRegularPremium", req.unpaidRegularPremium());
        res.put("monthsDelayed", req.monthsDelayed());
        res.put("interestRatePct", 9.0);
        res.put("accruedInterest", interest);
        res.put("revivalFee", revivalFee);
        res.put("totalRevivalPayable", totalPayable);
        res.put("calculatedAt", Instant.now().toString());
        return res;
    }

    @PostMapping("/riders/calculate")
    @Operation(
            summary = "Calculate Generic Rider Add-On Premium & Caps (Demo Stub)",
            description = "Dummy generic BaNCS rider pricing endpoint routed by productCode and riderCodes."
    )
    public Map<String, Object> calculateRiders(@Valid @RequestBody RiderCalcRequest req) {
        List<String> codes = (req.riderCodes() == null || req.riderCodes().isEmpty())
                ? List.of("ADB")
                : req.riderCodes();
        double totalAnnualRiderPremium = 0.0;
        List<Map<String, Object>> breakdown = new java.util.ArrayList<>();

        for (String code : codes) {
            String normalized = code.trim().toUpperCase();
            double cappedSa = "ADB".equals(normalized)
                    ? Math.min(req.baseSumAssured(), 5_000_000.0)
                    : Math.min(req.baseSumAssured(), 10_000_000.0);
            double ratePer1000 = "ADB".equals(normalized) ? 0.55 : 0.40;
            double annualPrem = Math.round((cappedSa / 1000.0) * ratePer1000 * 100.0) / 100.0;
            totalAnnualRiderPremium += annualPrem;

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("riderCode", normalized);
            item.put("cappedSumAssured", cappedSa);
            item.put("annualPremiumPreGst", annualPrem);
            breakdown.add(item);
        }

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("productCode", req.productCode().toUpperCase());
        res.put("engine", "CoverNova BaNCS Core Calculation Engine");
        res.put("mode", "DEMO_STUB");
        res.put("riders", breakdown);
        res.put("totalAnnualRiderPremiumPreGst", Math.round(totalAnnualRiderPremium * 100.0) / 100.0);
        res.put("calculatedAt", Instant.now().toString());
        return res;
    }
}
