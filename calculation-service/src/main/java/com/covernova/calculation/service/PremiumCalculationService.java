package com.covernova.calculation.service;

import com.covernova.calculation.dto.JeevanRakshaDtos;
import com.covernova.calculation.dto.PremiumDtos;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Generic, product-code-driven Premium, GST, Modal Loading, PPT, and HLV/PIR calculation service.
 *
 * Reads ALL product rules, rate tables, rebate grids, GST rates, and modal loadings dynamically from
 * static JSON configuration via {@link ProductRateCatalogService} — zero hardcoded rates in Java.
 */
@Service
public class PremiumCalculationService {

    private static final String RATE_LABEL = "Illustrative rates – loaded from static JSON rate_tables.json";

    private static final Map<String, Integer> MODAL_INSTALMENTS = Map.of(
            "ANNUAL", 1,
            "YEARLY", 1,
            "HALF_YEARLY", 2,
            "QUARTERLY", 4,
            "MONTHLY", 12,
            "SINGLE", 1
    );

    private final ProductRateCatalogService catalog;
    private final JeevanRakshaCalculationService quoteEngine;

    public PremiumCalculationService() {
        this(new ProductRateCatalogService());
    }

    public PremiumCalculationService(ProductRateCatalogService catalog) {
        this(catalog, new JeevanRakshaCalculationService(catalog));
    }

    @Autowired
    public PremiumCalculationService(
            ProductRateCatalogService catalog,
            JeevanRakshaCalculationService quoteEngine
    ) {
        this.catalog = catalog;
        this.quoteEngine = quoteEngine;
    }

    public PremiumDtos.Response calculate(PremiumDtos.Request req) {
        String code = catalog.normalizeCode(req.productCode());
        ProductRateCatalogService.ProductRuleConfig rule = catalog.getRule(code);
        ProductRateCatalogService.ProductRateConfig rateCfg = catalog.getRateConfig(code);

        // Products with EXACT_MATRIX strategy (e.g. LIC-894) use strict eligibility + exact matrix lookup
        if (rateCfg != null && "EXACT_MATRIX".equalsIgnoreCase(rateCfg.lookupStrategy())) {
            return calculateExactMatrixProduct(code, rule, req);
        }

        String gender = "F".equalsIgnoreCase(req.gender()) ? "F" : "M";
        String requestedPpt = req.ppt().trim().toUpperCase();
        String effectivePpt = rule.forcedPpt() != null ? rule.forcedPpt() : requestedPpt;
        boolean singlePremium = "SINGLE".equals(effectivePpt);

        ProductRateCatalogService.ResolvedRate resolved = catalog.resolveRate(
                code, null, LocalDate.of(2026, 12, 17), req.age(), gender, req.smoker(), req.policyTerm(), effectivePpt
        );
        double rate = resolved.ratePer1000Exact().doubleValue();

        double basePremium = (req.sumAssured() / 1000.0) * rate;
        double rebatePct = catalog.resolveRebatePct(
                code, effectivePpt, req.age(), BigDecimal.valueOf(req.sumAssured()), LocalDate.of(2026, 12, 17)
        ).doubleValue();
        double rebateAmount = (basePremium * rebatePct) / 100.0;
        double afterRebate = basePremium - rebateAmount;

        int pptYears = resolvePptYears(effectivePpt, req.policyTerm());
        double pptFactor = singlePremium
                ? req.policyTerm() * catalog.getSinglePremiumTermFactor()
                : catalog.getPptFactor(effectivePpt);

        double pptAdjusted = afterRebate * pptFactor;
        double pptAdjustment = pptAdjusted - afterRebate;

        double medLoadingAmt = (pptAdjusted * req.medicalLoadingPct()) / 100.0;
        long netAnnual = Math.round(pptAdjusted + medLoadingAmt);

        double gstPct = rule.gstPct();
        double renewalGstPct = rule.renewalGstPct();

        List<String> allowedModes = rule.allowedModesByPpt()
                .getOrDefault(effectivePpt, List.of("YEARLY"))
                .stream()
                .filter(m -> !"ANNUAL".equals(m)) // keep canonical YEARLY/HALF_YEARLY/QUARTERLY/MONTHLY keys
                .toList();
        if (allowedModes.isEmpty()) {
            allowedModes = List.of("YEARLY");
        }

        String requestedMode = req.mode().trim().toUpperCase();
        if ("ANNUAL".equals(requestedMode)) requestedMode = "YEARLY";
        String chosenMode = singlePremium
                ? "YEARLY"
                : (allowedModes.contains(requestedMode) ? requestedMode : allowedModes.get(0));

        Map<String, PremiumDtos.ModePremium> modes = new LinkedHashMap<>();
        if (singlePremium) {
            modes.put("YEARLY", buildMode(netAnnual, "YEARLY", true, gstPct, renewalGstPct, rule.defaultModalLoadingPct()));
        } else {
            for (String m : allowedModes) {
                modes.put(m, buildMode(netAnnual, m, false, gstPct, renewalGstPct, rule.defaultModalLoadingPct()));
            }
        }

        PremiumDtos.ModePremium chosen = modes.get(chosenMode);
        long modalLoadingAmt = Math.round((netAnnual * chosen.modalLoadingPct()) / 100.0);

        PremiumDtos.HlvSummary hlv = computeHlv(req, chosen, singlePremium);

        return new PremiumDtos.Response(
                code,
                RATE_LABEL,
                resolved.ageBand(),
                rate,
                Math.round(basePremium),
                rebatePct,
                Math.round(rebateAmount),
                pptYears,
                pptFactor,
                Math.round(pptAdjustment),
                req.medicalLoadingPct(),
                Math.round(medLoadingAmt),
                netAnnual,
                chosenMode,
                chosen.modalLoadingPct(),
                modalLoadingAmt,
                chosen.instalmentsPerYear(),
                chosen.instalmentPreGst(),
                gstPct,
                chosen.gstAmount(),
                renewalGstPct,
                chosen.renewalGstAmount(),
                chosen.renewalTotalInstalment(),
                chosen.renewalAnnualPremiumWithGst(),
                chosen.totalInstalment(),
                chosen.annualPremiumWithGst(),
                modes,
                singlePremium,
                hlv
        );
    }

    private PremiumDtos.Response calculateExactMatrixProduct(
            String code,
            ProductRateCatalogService.ProductRuleConfig rule,
            PremiumDtos.Request req
    ) {
        BigDecimal uwExtra = req.medicalLoadingPct() > 0 ? BigDecimal.valueOf(req.medicalLoadingPct()) : null;
        var quote = quoteEngine.calculateQuote(new JeevanRakshaDtos.QuoteRequest(
                code,
                null,
                null,
                req.age(),
                req.gender(),
                req.smoker(),
                "STANDARD",
                BigDecimal.valueOf(req.sumAssured()),
                req.policyTerm(),
                req.ppt(),
                req.mode(),
                "DIRECT",
                "LEVEL_TERM",
                "IN_FORCE",
                null,
                1,
                null,
                uwExtra,
                null,
                null,
                false
        ));

        long netAnnual = quote.netBaseAnnualPremium().longValue()
                + Math.round(quote.underwritingExtraAmount().doubleValue());
        double gstPct = rule.gstPct();
        double renewalGstPct = rule.renewalGstPct();
        boolean singlePremium = "SINGLE".equals(quote.ppt());

        Map<String, PremiumDtos.ModePremium> modes = new LinkedHashMap<>();
        if (singlePremium) {
            modes.put("SINGLE", buildMode(netAnnual, "SINGLE", true, gstPct, renewalGstPct, rule.defaultModalLoadingPct()));
        } else {
            modes.put("YEARLY", buildMode(netAnnual, "YEARLY", false, gstPct, renewalGstPct, rule.defaultModalLoadingPct()));
            modes.put("HALF_YEARLY", buildMode(netAnnual, "HALF_YEARLY", false, gstPct, renewalGstPct, rule.defaultModalLoadingPct()));
        }

        String responseMode = "ANNUAL".equals(quote.paymentMode()) ? "YEARLY" : quote.paymentMode();
        PremiumDtos.ModePremium chosen = modes.getOrDefault(responseMode, modes.values().iterator().next());
        PremiumDtos.HlvSummary hlv = computeHlv(req, chosen, singlePremium);

        return new PremiumDtos.Response(
                code,
                catalog.getDisclaimer(),
                "AGE_" + req.age(),
                quote.ratePer1000Display().doubleValue(),
                quote.grossTabularAnnualPremium().longValue(),
                quote.saRebatePct().doubleValue(),
                quote.saRebateAmount().longValue(),
                quote.pptYears(),
                1.0,
                0L,
                req.medicalLoadingPct(),
                Math.round(quote.underwritingExtraAmount().doubleValue()),
                netAnnual,
                responseMode,
                chosen.modalLoadingPct(),
                Math.round((netAnnual * chosen.modalLoadingPct()) / 100.0),
                chosen.instalmentsPerYear(),
                chosen.instalmentPreGst(),
                gstPct,
                chosen.gstAmount(),
                renewalGstPct,
                chosen.renewalGstAmount(),
                chosen.renewalTotalInstalment(),
                chosen.renewalAnnualPremiumWithGst(),
                chosen.totalInstalment(),
                chosen.annualPremiumWithGst(),
                modes,
                singlePremium,
                hlv
        );
    }

    private static PremiumDtos.HlvSummary computeHlv(
            PremiumDtos.Request req,
            PremiumDtos.ModePremium chosen,
            boolean singlePremium
    ) {
        if (req.annualIncome() == null || req.annualIncome() <= 0) return null;
        int mult = hlvMultiplier(req.age());
        double maxHlv = req.annualIncome() * mult;
        double hlvRatio = maxHlv > 0 ? Math.round((req.sumAssured() / maxHlv) * 100.0) / 100.0 : 99.0;
        double existing = req.existingPremiums() != null ? req.existingPremiums() : 0.0;
        double effectiveAnnualOutlay = (singlePremium
                ? (chosen.annualPremiumWithGst() / (double) req.policyTerm())
                : chosen.annualPremiumWithGst()) + existing;
        double pir = Math.round((effectiveAnnualOutlay / req.annualIncome()) * 1000.0) / 1000.0;
        return new PremiumDtos.HlvSummary(req.annualIncome(), mult, maxHlv, hlvRatio, pir);
    }

    private static PremiumDtos.ModePremium buildMode(
            long netAnnual,
            String mode,
            boolean singlePremium,
            double gstPct,
            double renewalGstPct,
            Map<String, Double> modalMap
    ) {
        double modalPct = singlePremium ? 0.0 : modalMap.getOrDefault(mode, 0.0);
        int instalments = singlePremium ? 1 : MODAL_INSTALMENTS.getOrDefault(mode, 1);
        long preGst = Math.round((netAnnual * (1.0 + modalPct / 100.0)) / instalments);
        long gstAmt = Math.round((preGst * gstPct) / 100.0);
        long totalInst = preGst + gstAmt;

        long renewalGstAmt = Math.round((preGst * renewalGstPct) / 100.0);
        long renewalTotalInst = preGst + renewalGstAmt;

        return new PremiumDtos.ModePremium(
                modalPct,
                instalments,
                preGst,
                gstAmt,
                totalInst,
                totalInst * instalments,
                renewalGstPct,
                renewalGstAmt,
                renewalTotalInst,
                renewalTotalInst * instalments
        );
    }

    private static int resolvePptYears(String ppt, int policyTerm) {
        if ("SINGLE".equals(ppt)) return 1;
        if ("LIMITED_TERM_MINUS_5".equals(ppt)) return Math.max(5, policyTerm - 5);
        if ("LIMITED_10".equals(ppt)) return Math.min(10, policyTerm);
        if ("LIMITED_15".equals(ppt)) return Math.min(15, policyTerm);
        return policyTerm;
    }

    private static int hlvMultiplier(int age) {
        if (age <= 30) return 25;
        if (age <= 40) return 20;
        if (age <= 50) return 15;
        if (age <= 55) return 10;
        return 5;
    }
}
