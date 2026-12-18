package com.covernova.calculation.service;

import com.covernova.calculation.dto.JeevanRakshaDtos;
import com.covernova.calculation.exception.CalculationDomainException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Generic, product-code-driven Quote & Death/Maturity Benefit Calculation Engine
 * backed 100% by static JSON files loaded via {@link ProductRateCatalogService}.
 *
 * Works uniformly for ANY configured productCode (LIC-894, LIC-BJ, AVIVA-LSP, AVIVA-DS, LIC-JA, or UIN)
 * without requiring product-specific endpoints or hardcoded rate tables in Java.
 */
@Service
public class JeevanRakshaCalculationService {

    public static final String PRODUCT_CODE = "LIC-894";
    public static final String PLAN_NUMBER = "894";
    public static final String UIN = "512N368V01";
    public static final String DEFAULT_RATE_VERSION = "LIC-894-PROTO-V1";
    public static final String RATING_BASIS_STATUS = "INDICATIVE_PROTOTYPE";
    public static final String DISCLAIMER =
            "Indicative configuration for design, development and testing. Not an approved insurer rating basis.";

    private static final BigDecimal THOUSAND = new BigDecimal("1000");
    private static final BigDecimal HUNDRED = new BigDecimal("100");
    private static final LocalDate DEFAULT_QUOTE_DATE = LocalDate.of(2026, 12, 17);

    private final ProductRateCatalogService catalog;
    private final Map<String, JeevanRakshaDtos.QuoteAuditRecord> quoteAudits = new ConcurrentHashMap<>();

    public JeevanRakshaCalculationService() {
        this(new ProductRateCatalogService());
    }

    @Autowired
    public JeevanRakshaCalculationService(ProductRateCatalogService catalog) {
        this.catalog = catalog;
    }

    public static void validateNoOverlappingRatePeriods(List<JeevanRakshaDtos.RateTableEntry> entries) {
        ProductRateCatalogService.validateNoOverlappingRatePeriods(entries);
    }

    public Optional<JeevanRakshaDtos.QuoteAuditRecord> findAudit(String quoteId) {
        return Optional.ofNullable(quoteAudits.get(quoteId));
    }

    public BigDecimal resolveRebatePct(String pptNormalized, int age, BigDecimal sumAssured, LocalDate quoteDate) {
        return catalog.resolveRebatePct(PRODUCT_CODE, pptNormalized, age, sumAssured, quoteDate);
    }

    public BigDecimal resolveRebatePct(String productCode, String pptNormalized, int age, BigDecimal sumAssured, LocalDate quoteDate) {
        return catalog.resolveRebatePct(productCode, pptNormalized, age, sumAssured, quoteDate);
    }

    /**
     * Step 1: Generic eligibility validation driven completely by config/product_rules.json.
     */
    public List<String> validateEligibility(
            ProductRateCatalogService.ProductRuleConfig rule,
            int age,
            String gender,
            BigDecimal sumAssured,
            int policyTerm,
            String ppt,
            String paymentMode
    ) {
        List<String> errors = new ArrayList<>();

        if (age < rule.ageMin() || age > rule.ageMax()) {
            errors.add("Entry age " + age + " is outside eligible range " + rule.ageMin() + " to " + rule.ageMax() + " (age last birthday).");
        }
        if (!"M".equals(gender) && !"F".equals(gender)) {
            errors.add("Gender must be 'M' or 'F'.");
        }

        if (sumAssured == null) {
            errors.add("Basic Sum Assured is required.");
        } else {
            if (sumAssured.compareTo(rule.saMin()) < 0 || sumAssured.compareTo(rule.saMax()) > 0) {
                errors.add("Basic Sum Assured INR " + sumAssured.toPlainString()
                        + " is outside eligible range INR " + rule.saMin().toPlainString()
                        + " to INR " + rule.saMax().toPlainString() + ".");
            } else if (sumAssured.compareTo(rule.saStepPivot()) <= 0) {
                if (rule.saStepLower().compareTo(BigDecimal.ZERO) > 0
                        && sumAssured.subtract(rule.saMin()).remainder(rule.saStepLower()).compareTo(BigDecimal.ZERO) != 0) {
                    errors.add("Basic Sum Assured INR " + sumAssured.toPlainString()
                            + " must be in increments of INR " + rule.saStepLower().toPlainString()
                            + " from " + rule.saMin().toPlainString() + " through " + rule.saStepPivot().toPlainString() + ".");
                }
            } else {
                if (rule.saStepUpper().compareTo(BigDecimal.ZERO) > 0
                        && sumAssured.remainder(rule.saStepUpper()).compareTo(BigDecimal.ZERO) != 0) {
                    errors.add("Basic Sum Assured INR " + sumAssured.toPlainString()
                            + " must be in increments of INR " + rule.saStepUpper().toPlainString()
                            + " above " + rule.saStepPivot().toPlainString() + ".");
                }
            }
        }

        if (policyTerm < rule.termMin()) {
            errors.add("Policy term " + policyTerm + " years is below minimum " + rule.termMin() + " years.");
        }
        int maturityAge = age + policyTerm;
        if (maturityAge < rule.maturityMin() || maturityAge > rule.maturityMax()) {
            int maxTermForAge = Math.max(0, rule.maturityMax() - age);
            errors.add("Maturity age " + maturityAge + " (entry age " + age + " + term " + policyTerm
                    + ") is outside eligible range " + rule.maturityMin() + " to " + rule.maturityMax()
                    + ". Maximum term for age " + age + " is " + maxTermForAge + " years.");
        }

        if (!rule.pptTypes().contains(ppt)) {
            errors.add("Unsupported PPT option '" + ppt + "' for " + rule.productCode()
                    + ". Allowed: " + String.join(", ", rule.pptTypes()) + ".");
        } else {
            if ("LIMITED_15".equals(ppt) && policyTerm < 20) {
                errors.add("LIMITED_15 payment option requires policy term >= 20 years (requested " + policyTerm + ").");
            }
            if ("LIMITED_10".equals(ppt) && policyTerm < 15 && "LIC-894".equals(rule.productCode())) {
                errors.add("LIMITED_10 payment option requires policy term >= 15 years (requested " + policyTerm + ").");
            }
            List<String> allowedModes = rule.allowedModesByPpt().getOrDefault(ppt, List.of());
            if (!allowedModes.contains(paymentMode)) {
                errors.add("Payment mode '" + paymentMode + "' is not allowed for PPT '" + ppt
                        + "'. Allowed modes: " + String.join(", ", allowedModes) + ".");
            }
        }

        return errors;
    }

    /**
     * Generic quote calculation routed purely by request.productCode (or UIN) using static JSON tables.
     */
    public JeevanRakshaDtos.QuoteResponse calculateQuote(JeevanRakshaDtos.QuoteRequest req) {
        String code = catalog.normalizeCode(req.productCode());
        ProductRateCatalogService.ProductRuleConfig rule = catalog.getRule(code);

        LocalDate quoteDate = req.quoteDate() != null ? req.quoteDate() : DEFAULT_QUOTE_DATE;
        String gender = req.gender().trim().toUpperCase();
        String requestedPpt = req.ppt().trim().toUpperCase();
        String ppt = rule.forcedPpt() != null ? rule.forcedPpt() : requestedPpt;
        String rawMode = req.paymentMode().trim().toUpperCase();
        String normalizedMode = "YEARLY".equals(rawMode) ? "ANNUAL" : rawMode;
        String policyStatus = (req.policyStatus() == null || req.policyStatus().isBlank())
                ? "IN_FORCE"
                : req.policyStatus().trim().toUpperCase();

        List<String> trace = new ArrayList<>();

        // Step 1: Validate eligibility strictly before rating
        List<String> eligibilityErrors = validateEligibility(
                rule, req.age(), gender, req.sumAssured(), req.policyTerm(), ppt, rawMode
        );
        if (!eligibilityErrors.isEmpty()) {
            throw new CalculationDomainException(
                    "ELIGIBILITY_FAILED",
                    rule.productName() + " (" + code + ") eligibility validation failed: " + String.join(" ", eligibilityErrors),
                    422,
                    eligibilityErrors
            );
        }
        trace.add("1. Eligibility validated from product_rules.json for " + code + ": age=" + req.age()
                + ", maturityAge=" + (req.age() + req.policyTerm()) + ", SA=" + req.sumAssured().toPlainString()
                + ", term=" + req.policyTerm() + ", ppt=" + ppt + ", mode=" + normalizedMode);

        // Step 2: Resolve rate from static JSON rate_tables.json
        ProductRateCatalogService.ResolvedRate resolved = catalog.resolveRate(
                code, req.rateVersion(), quoteDate, req.age(), gender, req.smoker(), req.policyTerm(), ppt
        );
        trace.add("2. Resolved rate from rate_tables.json key " + resolved.rateKey()
                + " -> exact=" + resolved.ratePer1000Exact().toPlainString()
                + " (display=" + resolved.ratePer1000Display().toPlainString() + ", provenance=" + resolved.provenance() + ")");

        // Step 3: Gross tabular annual premium = (SA / 1000) * exactRate
        BigDecimal units = req.sumAssured().divide(THOUSAND, MathContext.DECIMAL128);
        BigDecimal grossExact = units.multiply(resolved.ratePer1000Exact());
        BigDecimal grossRounded = grossExact.setScale(0, RoundingMode.HALF_EVEN);
        trace.add("3. Gross tabular annual premium = (" + req.sumAssured().toPlainString() + " / 1000) * "
                + resolved.ratePer1000Exact().toPlainString() + " = " + grossExact.stripTrailingZeros().toPlainString()
                + " (rounded INR " + grossRounded.toPlainString() + ")");

        // Step 4: SA rebate from static JSON rebate_tables.json
        BigDecimal rebatePct = catalog.resolveRebatePct(code, ppt, req.age(), req.sumAssured(), quoteDate);
        BigDecimal rebateExact = grossExact.multiply(rebatePct).divide(HUNDRED, MathContext.DECIMAL128);
        BigDecimal rebateRounded = rebateExact.setScale(0, RoundingMode.HALF_EVEN);
        trace.add("4. SA rebate (" + rebatePct.toPlainString() + "%) = " + rebateExact.stripTrailingZeros().toPlainString()
                + " (rounded INR " + rebateRounded.toPlainString() + ")");

        // Step 5: Net base annual premium = gross - rebate
        BigDecimal netBaseExact = grossExact.subtract(rebateExact);
        BigDecimal netBaseRounded = netBaseExact.setScale(0, RoundingMode.HALF_EVEN);
        trace.add("5. Net base annual premium = " + netBaseExact.stripTrailingZeros().toPlainString()
                + " (rounded INR " + netBaseRounded.toPlainString() + ")");

        // Step 6: Explicitly configured loads/discounts ONLY (0 by default)
        BigDecimal channelDiscountPct = nonNullOrZero(req.configuredChannelDiscountPct());
        BigDecimal uwExtraPct = nonNullOrZero(req.configuredUnderwritingExtraPct());
        BigDecimal modalLoadingPct = req.configuredModalLoadingPct() != null
                ? req.configuredModalLoadingPct()
                : BigDecimal.valueOf(rule.defaultModalLoadingPct().getOrDefault(normalizedMode, 0.0));
        BigDecimal riderAnnual = nonNullOrZero(req.configuredRiderAnnualPremium());

        BigDecimal channelDiscountAmt = netBaseExact.multiply(channelDiscountPct).divide(HUNDRED, MathContext.DECIMAL128);
        BigDecimal afterChannel = netBaseExact.subtract(channelDiscountAmt);
        BigDecimal uwExtraAmt = afterChannel.multiply(uwExtraPct).divide(HUNDRED, MathContext.DECIMAL128);
        BigDecimal afterExtra = afterChannel.add(uwExtraAmt);
        BigDecimal modalLoadingAmt = afterExtra.multiply(modalLoadingPct).divide(HUNDRED, MathContext.DECIMAL128);
        BigDecimal payableAnnualExact = afterExtra.add(modalLoadingAmt).add(riderAnnual);

        trace.add("6. Adjustments: channelDiscount=" + channelDiscountAmt.setScale(2, RoundingMode.HALF_EVEN)
                + ", uwExtra=" + uwExtraAmt.setScale(2, RoundingMode.HALF_EVEN)
                + ", modalLoading=" + modalLoadingAmt.setScale(2, RoundingMode.HALF_EVEN)
                + ", rider=" + riderAnnual.setScale(2, RoundingMode.HALF_EVEN));

        // Step 7 & 8: Annualized premium strictly excludes taxes, riders, extras, and modal loadings
        BigDecimal annualizedPremium = netBaseRounded;

        // Step 9: Instalment premium & scheduled total
        int pptYears = resolvePptYears(ppt, req.policyTerm());
        int instalmentsPerYear = "SINGLE".equals(ppt) ? 1 : switch (normalizedMode) {
            case "HALF_YEARLY" -> 2;
            case "QUARTERLY" -> 4;
            case "MONTHLY" -> 12;
            default -> 1;
        };
        int totalScheduledInstalments = "SINGLE".equals(ppt) ? 1 : pptYears * instalmentsPerYear;
        BigDecimal instalmentExact = payableAnnualExact.divide(BigDecimal.valueOf(instalmentsPerYear), MathContext.DECIMAL128);
        BigDecimal instalmentRounded = instalmentExact.setScale(0, RoundingMode.HALF_EVEN);
        BigDecimal scheduledTotal = instalmentRounded.multiply(BigDecimal.valueOf(totalScheduledInstalments));

        BigDecimal minReq = rule.minimumInstalmentPremium();
        boolean minInstalmentMet = "SINGLE".equals(ppt) || minReq.compareTo(BigDecimal.ZERO) <= 0
                || instalmentRounded.compareTo(minReq) >= 0;
        String minNote = minInstalmentMet
                ? "Meets minimum instalment threshold of INR " + minReq.toPlainString() + "."
                : "Instalment INR " + instalmentRounded.toPlainString()
                  + " is below minimum regular/limited instalment of INR " + minReq.toPlainString() + ".";
        if (!minInstalmentMet && Boolean.TRUE.equals(req.enforceMinimumInstalment())) {
            throw new CalculationDomainException("MINIMUM_INSTALMENT_BREACH", minNote);
        }
        trace.add("9. Instalment=" + instalmentRounded.toPlainString() + " x " + totalScheduledInstalments
                + " = scheduled total INR " + scheduledTotal.toPlainString() + " (minInstalmentMet=" + minInstalmentMet + ")");

        // Step 10: Death and Maturity Benefits
        BigDecimal paidToDate = req.eligiblePremiumsPaidToDate();
        if (paidToDate == null) {
            int yearsPaid = req.completedPolicyYearsPaid() != null && req.completedPolicyYearsPaid() > 0
                    ? req.completedPolicyYearsPaid()
                    : 1;
            paidToDate = annualizedPremium.multiply(BigDecimal.valueOf(yearsPaid));
        }

        JeevanRakshaDtos.BenefitResponse benefit = calculateBenefit(
                code,
                new JeevanRakshaDtos.BenefitRequest(
                        req.sumAssured(),
                        ppt,
                        annualizedPremium,
                        "SINGLE".equals(ppt) ? netBaseRounded : null,
                        paidToDate,
                        req.completedPolicyYearsPaid(),
                        policyStatus
                )
        );
        trace.add("10. Death benefit (" + benefit.deathBenefitRuleApplied() + ") = INR "
                + benefit.deathBenefitPayable().toPlainString() + "; Maturity benefit = " + benefit.maturityBenefit().toPlainString());

        String quoteId = code.replace("-", "") + "-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        String now = Instant.now().toString();

        JeevanRakshaDtos.QuoteResponse response = new JeevanRakshaDtos.QuoteResponse(
                quoteId,
                code,
                rule.planNumber(),
                rule.uin(),
                true,
                rule.ratingBasisStatus(),
                catalog.getDisclaimer(),
                true,
                List.of(),
                resolved.rateKey(),
                resolved.rateVersion(),
                quoteDate,
                resolved.ratePer1000Display(),
                resolved.ratePer1000Exact(),
                resolved.provenance(),
                req.sumAssured(),
                req.age(),
                req.policyTerm(),
                req.age() + req.policyTerm(),
                ppt,
                pptYears,
                normalizedMode,
                grossRounded,
                grossExact.setScale(4, RoundingMode.HALF_EVEN),
                rebatePct,
                rebateRounded,
                rebateExact.setScale(4, RoundingMode.HALF_EVEN),
                netBaseRounded,
                netBaseExact.setScale(4, RoundingMode.HALF_EVEN),
                channelDiscountAmt.setScale(2, RoundingMode.HALF_EVEN),
                uwExtraAmt.setScale(2, RoundingMode.HALF_EVEN),
                riderAnnual.setScale(2, RoundingMode.HALF_EVEN),
                modalLoadingAmt.setScale(2, RoundingMode.HALF_EVEN),
                annualizedPremium,
                instalmentRounded,
                instalmentsPerYear,
                totalScheduledInstalments,
                scheduledTotal,
                minReq,
                minInstalmentMet,
                minNote,
                policyStatus,
                benefit.claimAdmissible(),
                benefit.deathBenefitPayable(),
                benefit.deathBenefitRuleApplied(),
                benefit.maturityBenefit(),
                List.copyOf(trace),
                now
        );

        Map<String, Object> inputSnap = new LinkedHashMap<>();
        inputSnap.put("productCode", code);
        inputSnap.put("quoteDate", quoteDate.toString());
        inputSnap.put("age", req.age());
        inputSnap.put("gender", gender);
        inputSnap.put("smoker", req.smoker());
        inputSnap.put("sumAssured", req.sumAssured());
        inputSnap.put("policyTerm", req.policyTerm());
        inputSnap.put("ppt", ppt);
        inputSnap.put("paymentMode", normalizedMode);
        inputSnap.put("policyStatus", policyStatus);

        Map<String, Object> roundedResult = new LinkedHashMap<>();
        roundedResult.put("grossTabularAnnualPremium", grossRounded);
        roundedResult.put("saRebatePct", rebatePct);
        roundedResult.put("saRebateAmount", rebateRounded);
        roundedResult.put("netBaseAnnualPremium", netBaseRounded);
        roundedResult.put("annualizedPremium", annualizedPremium);
        roundedResult.put("instalmentPremium", instalmentRounded);
        roundedResult.put("scheduledPremiumTotal", scheduledTotal);
        roundedResult.put("deathBenefitAtQuote", benefit.deathBenefitPayable());
        roundedResult.put("maturityBenefit", benefit.maturityBenefit());

        quoteAudits.put(quoteId, new JeevanRakshaDtos.QuoteAuditRecord(
                quoteId,
                code,
                inputSnap,
                Map.of("rateVersion", resolved.rateVersion(), "ruleVersion", code + "-JSON-V1.0"),
                List.copyOf(trace),
                roundedResult,
                now
        ));

        return response;
    }

    public JeevanRakshaDtos.BenefitResponse calculateBenefit(JeevanRakshaDtos.BenefitRequest req) {
        return calculateBenefit(PRODUCT_CODE, req);
    }

    public JeevanRakshaDtos.BenefitResponse calculateBenefit(String productCodeOrUin, JeevanRakshaDtos.BenefitRequest req) {
        String code = catalog.normalizeCode(productCodeOrUin);
        ProductRateCatalogService.ProductRuleConfig rule = catalog.getRule(code);
        String ppt = req.ppt().trim().toUpperCase();
        String status = (req.policyStatus() == null || req.policyStatus().isBlank())
                ? "IN_FORCE"
                : req.policyStatus().trim().toUpperCase();

        boolean admissible = "IN_FORCE".equals(status) || "GRACE_PERIOD".equals(status);
        String admissibilityReason = switch (status) {
            case "IN_FORCE" -> "Policy is in-force; claim admissible subject to standard policy terms.";
            case "GRACE_PERIOD" -> "Death occurred within grace period; claim admissible subject to deduction of unpaid due premium.";
            case "LAPSED" -> "Policy has lapsed beyond grace period; no death benefit is payable under a pure protection plan.";
            default -> throw new CalculationDomainException("RULE_VIOLATION", "Invalid policyStatus '" + status + "'. Allowed: IN_FORCE, GRACE_PERIOD, LAPSED.");
        };

        BigDecimal sa = req.sumAssured();
        BigDecimal annualized = nonNullOrZero(req.annualizedPremium());
        BigDecimal singlePrem = nonNullOrZero(req.singlePremium());
        BigDecimal paid = req.eligibleBasePremiumsPaid();
        if (paid == null) {
            if ("SINGLE".equals(ppt)) {
                paid = singlePrem;
            } else {
                int yrs = req.completedYearsPaid() != null && req.completedYearsPaid() > 0 ? req.completedYearsPaid() : 1;
                paid = annualized.multiply(BigDecimal.valueOf(yrs));
            }
        }

        BigDecimal sevenX = annualized.multiply(BigDecimal.valueOf(7)).setScale(2, RoundingMode.HALF_EVEN);
        BigDecimal floor105 = paid.multiply(new BigDecimal("1.05")).setScale(2, RoundingMode.HALF_EVEN);
        BigDecimal single125 = singlePrem.multiply(new BigDecimal("1.25")).setScale(2, RoundingMode.HALF_EVEN);

        BigDecimal deathBenefit;
        String ruleApplied;
        if (!admissible) {
            deathBenefit = BigDecimal.ZERO;
            ruleApplied = "LAPSED_NO_BENEFIT";
        } else if ("SINGLE".equals(ppt)) {
            deathBenefit = sa.max(single125).setScale(2, RoundingMode.HALF_EVEN);
            ruleApplied = "SINGLE_PAY: max(Basic SA, 1.25 x Single Premium)";
        } else {
            deathBenefit = sa.max(sevenX).max(floor105).setScale(2, RoundingMode.HALF_EVEN);
            ruleApplied = "REGULAR_LIMITED: max(Basic SA, 7 x Annualized Premium, 1.05 x Eligible Base Premiums Paid)";
        }

        return new JeevanRakshaDtos.BenefitResponse(
                code,
                rule.planNumber(),
                rule.uin(),
                true,
                catalog.getDisclaimer(),
                ppt,
                status,
                admissible,
                admissibilityReason,
                sa,
                annualized,
                paid,
                sevenX,
                floor105,
                single125,
                deathBenefit,
                BigDecimal.ZERO,
                ruleApplied
        );
    }

    private static int resolvePptYears(String ppt, int policyTerm) {
        return switch (ppt) {
            case "SINGLE" -> 1;
            case "LIMITED_TERM_MINUS_5" -> Math.max(5, policyTerm - 5);
            case "LIMITED_10" -> Math.min(10, policyTerm);
            case "LIMITED_15" -> Math.min(15, policyTerm);
            default -> policyTerm;
        };
    }

    private static BigDecimal nonNullOrZero(BigDecimal val) {
        return val == null ? BigDecimal.ZERO : val;
    }
}
