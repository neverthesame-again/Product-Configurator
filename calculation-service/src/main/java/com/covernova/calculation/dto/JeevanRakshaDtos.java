package com.covernova.calculation.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * DTOs and Section 10 Data Model entities for LIC Jeevan Raksha (Plan 894 | UIN 512N368V01).
 */
public final class JeevanRakshaDtos {

    private JeevanRakshaDtos() {}

    public record QuoteRequest(
            @Schema(example = "LIC-894") String productCode,
            @Schema(example = "2026-12-17") LocalDate quoteDate,
            @Schema(example = "LIC-894-PROTO-V1") String rateVersion,
            @Schema(example = "30") @NotNull Integer age,
            @Schema(example = "M", allowableValues = {"M", "F"}) @NotBlank String gender,
            @Schema(example = "false") boolean smoker,
            @Schema(example = "STANDARD") String underwritingClass,
            @Schema(example = "1000000") @NotNull BigDecimal sumAssured,
            @Schema(example = "20") @NotNull Integer policyTerm,
            @Schema(example = "REGULAR", allowableValues = {"REGULAR", "LIMITED_10", "LIMITED_15", "SINGLE"}) @NotBlank String ppt,
            @Schema(example = "ANNUAL", allowableValues = {"ANNUAL", "YEARLY", "HALF_YEARLY", "SINGLE"}) @NotBlank String paymentMode,
            @Schema(example = "DIRECT") String channel,
            @Schema(example = "LEVEL_TERM") String benefitOption,
            @Schema(example = "IN_FORCE", allowableValues = {"IN_FORCE", "GRACE_PERIOD", "LAPSED"}) String policyStatus,
            @Schema(description = "Optional total eligible base premiums paid as of date of death (excludes taxes/riders/extras/modal)")
            BigDecimal eligiblePremiumsPaidToDate,
            @Schema(description = "Optional completed policy years paid (used if eligiblePremiumsPaidToDate is omitted)")
            Integer completedPolicyYearsPaid,
            @Schema(description = "Explicitly configured channel discount % (excluded / 0 by default)")
            BigDecimal configuredChannelDiscountPct,
            @Schema(description = "Explicitly configured underwriting extra % (excluded / 0 by default)")
            BigDecimal configuredUnderwritingExtraPct,
            @Schema(description = "Explicitly configured modal loading % (excluded / 0 by default)")
            BigDecimal configuredModalLoadingPct,
            @Schema(description = "Explicitly configured rider annual premium INR (excluded from annualized premium for death benefit)")
            BigDecimal configuredRiderAnnualPremium,
            @Schema(description = "If true, reject quotes whose regular/limited instalment falls below INR 2,000 minimum")
            Boolean enforceMinimumInstalment
    ) {}

    /**
     * Request payload used by the generic POST /api/v1/benefits/calculate dispatcher for LIC-894 / 512N368V01.
     */
    public record BenefitRequest(
            @NotNull BigDecimal sumAssured,
            @NotBlank String ppt,
            BigDecimal annualizedPremium,
            BigDecimal singlePremium,
            BigDecimal eligibleBasePremiumsPaid,
            Integer completedYearsPaid,
            String policyStatus
    ) {}

    public record BenefitResponse(
            String productCode,
            String planNumber,
            String uin,
            boolean illustrative,
            String disclaimer,
            String ppt,
            String policyStatus,
            boolean claimAdmissible,
            String admissibilityReason,
            BigDecimal basicSumAssured,
            BigDecimal annualizedPremiumForBenefit,
            BigDecimal eligibleBasePremiumsPaid,
            BigDecimal sevenTimesAnnualized,
            BigDecimal floor105PctPaid,
            BigDecimal singlePay125Pct,
            BigDecimal deathBenefitPayable,
            BigDecimal maturityBenefit,
            String deathBenefitRuleApplied
    ) {}

    public record QuoteResponse(
            String quoteId,
            String productCode,
            String planNumber,
            String uin,
            boolean illustrative,
            String ratingBasisStatus,
            String disclaimer,
            boolean eligible,
            List<String> validationErrors,
            String rateKey,
            String rateVersion,
            LocalDate quoteDate,
            BigDecimal ratePer1000Display,
            BigDecimal ratePer1000Exact,
            String rateProvenance,
            BigDecimal basicSumAssured,
            int entryAge,
            int policyTerm,
            int maturityAge,
            String ppt,
            int pptYears,
            String paymentMode,
            BigDecimal grossTabularAnnualPremium,
            BigDecimal grossTabularAnnualPremiumExact,
            BigDecimal saRebatePct,
            BigDecimal saRebateAmount,
            BigDecimal saRebateAmountExact,
            BigDecimal netBaseAnnualPremium,
            BigDecimal netBaseAnnualPremiumExact,
            BigDecimal channelDiscountAmount,
            BigDecimal underwritingExtraAmount,
            BigDecimal riderAnnualPremium,
            BigDecimal modalLoadingAmount,
            BigDecimal annualizedPremium,
            BigDecimal instalmentPremium,
            int instalmentsPerYear,
            int totalScheduledInstalments,
            BigDecimal scheduledPremiumTotal,
            BigDecimal minimumInstalmentRequired,
            boolean minimumInstalmentMet,
            String minimumInstalmentNote,
            String policyStatus,
            boolean claimAdmissible,
            BigDecimal deathBenefitAtQuote,
            String deathBenefitRuleApplied,
            BigDecimal maturityBenefit,
            List<String> calculationTrace,
            String calculatedAt
    ) {}

    // ---------- Section 10 Data Model Entities ----------

    public record ProductRule(
            String productCode,
            String planNumber,
            String uin,
            LocalDate effectiveFrom,
            LocalDate effectiveTo,
            int ageMin,
            int ageMax,
            int maturityMin,
            int maturityMax,
            BigDecimal saMin,
            BigDecimal saMax,
            BigDecimal saStepLower,
            BigDecimal saStepUpper,
            BigDecimal saStepPivot,
            int termMin,
            BigDecimal minimumInstalmentPremium,
            List<String> pptTypes,
            Map<String, List<String>> allowedModesByPpt
    ) {}

    public record RateTableEntry(
            String rateVersion,
            String productCode,
            LocalDate effectiveFrom,
            LocalDate effectiveTo,
            int age,
            String gender,
            boolean smoker,
            int term,
            String pptType,
            BigDecimal ratePer1000Display,
            BigDecimal ratePer1000Exact,
            String sourceType
    ) {}

    public record RebateTableEntry(
            LocalDate effectiveFrom,
            LocalDate effectiveTo,
            String pptGroup,
            int ageFrom,
            int ageTo,
            BigDecimal saFrom,
            BigDecimal saToInclusive,
            boolean upperExclusive,
            BigDecimal percentage
    ) {}

    public record LoadDiscountRule(
            String channel,
            String rider,
            String extraClass,
            int calculationOrder,
            String valueType,
            BigDecimal amountOrPercentage
    ) {}

    public record QuoteAuditRecord(
            String quoteId,
            String productCode,
            Map<String, Object> inputSnapshot,
            Map<String, String> versionIds,
            List<String> calculationTrace,
            Map<String, Object> roundedResult,
            String timestamp
    ) {}

    public record ProductRulesSnapshot(
            String status,
            String disclaimer,
            ProductRule productRule,
            List<RateTableEntry> rateTable,
            List<RebateTableEntry> rebateTable,
            List<LoadDiscountRule> loadDiscounts
    ) {}
}
