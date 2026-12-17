package com.covernova.calculation.service;

import com.covernova.calculation.dto.PremiumDtos;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Policy-compliant Premium, GST, Modal Loading, PPT, and HLV/PIR calculation service.
 *
 * Fixes all audited discrepancies from the legacy frontend/Python engine:
 * - Statutory Indian GST by product category:
 *     - Pure Term & Health (LIC-894, AVIVA-LSP, LIC-JA): 18% GST
 *     - Traditional Savings/Endowment (LIC-BJ, AVIVA-DS): 4.5% GST Year 1, 2.25% GST Year 2+
 * - Policy-compliant Payment Modes:
 *     - LIC-BJ: YEARLY, HALF_YEARLY, QUARTERLY, MONTHLY (PDF p. 8)
 *     - AVIVA-LSP: YEARLY, HALF_YEARLY, MONTHLY (PDF p. 9)
 *     - AVIVA-DS: YEARLY ONLY (PDF Policy Schedule p. 3 & Part C Cl. 3.1 p. 6)
 *     - LIC-JA: YEARLY, HALF_YEARLY (PDF p. 11)
 *     - LIC-894: YEARLY, HALF_YEARLY
 * - Policy-compliant PPT rules:
 *     - LIC-BJ: Limited Pay PPT = Policy Term - 5 (LIMITED_TERM_MINUS_5)
 *     - AVIVA-DS: Limited Pay 10 years (11-year policy term per GSV table)
 */
@Service
public class PremiumCalculationService {

    private static final String RATE_LABEL = "Illustrative rates – policy-aligned GST, PPT & modal rules";
    private static final double SINGLE_PREMIUM_TERM_FACTOR = 0.78;

    private static final Map<String, Double> PPT_FACTORS = Map.of(
            "REGULAR", 1.00,
            "LIMITED_TERM_MINUS_5", 1.15,
            "LIMITED_15", 1.12,
            "LIMITED_10", 1.22
    );

    private static final Map<String, Double> MODAL_LOADING_PCT = Map.of(
            "YEARLY", 0.0,
            "HALF_YEARLY", 2.0,
            "QUARTERLY", 3.0,
            "MONTHLY", 4.0
    );

    private static final Map<String, Integer> MODAL_INSTALMENTS = Map.of(
            "YEARLY", 1,
            "HALF_YEARLY", 2,
            "QUARTERLY", 4,
            "MONTHLY", 12
    );

    private static final Map<String, List<String>> ALLOWED_MODES = Map.of(
            "LIC-894", List.of("YEARLY", "HALF_YEARLY"),
            "LIC-BJ", List.of("YEARLY", "HALF_YEARLY", "QUARTERLY", "MONTHLY"),
            "AVIVA-LSP", List.of("YEARLY", "HALF_YEARLY", "MONTHLY"),
            "AVIVA-DS", List.of("YEARLY"),
            "LIC-JA", List.of("YEARLY", "HALF_YEARLY")
    );

    // Annual illustrative rate per ₹1,000 SA indexed by age band order:
    // ["18-25","26-30","31-35","36-40","41-45","46-50","51-55","56-60","61-65","66-70","71-80"]
    private static final List<String> AGE_BANDS = List.of(
            "18-25", "26-30", "31-35", "36-40", "41-45", "46-50", "51-55", "56-60", "61-65", "66-70", "71-80"
    );

    private static final Map<String, Map<String, double[]>> RATES = Map.of(
            "LIC-894", Map.of(
                    "M_N", new double[]{1.49, 2.27, 3.14, 4.35, 6.02, 8.33, 11.53, 15.96, 22.09, 30.57, 49.78},
                    "M_Y", new double[]{2.53, 3.86, 5.34, 7.39, 10.23, 14.16, 19.60, 27.13, 37.55, 51.97, 84.63},
                    "F_N", new double[]{1.27, 1.93, 2.67, 3.70, 5.12, 7.08, 9.80, 13.57, 18.78, 25.99, 42.31},
                    "F_Y", new double[]{2.15, 3.28, 4.54, 6.29, 8.70, 12.04, 16.66, 23.06, 31.92, 44.18, 71.93}
            ),
            "AVIVA-LSP", Map.of(
                    "M_N", new double[]{1.32, 2.02, 2.79, 3.87, 5.35, 7.41, 10.25, 14.19, 19.64, 27.18, 44.25},
                    "M_Y", new double[]{2.32, 3.53, 4.89, 6.77, 9.36, 12.96, 17.94, 24.83, 34.36, 47.56, 77.43},
                    "F_N", new double[]{1.12, 1.72, 2.37, 3.29, 4.55, 6.30, 8.71, 12.06, 16.69, 23.10, 37.61},
                    "F_Y", new double[]{1.97, 3.00, 4.16, 5.75, 7.96, 11.02, 15.25, 21.10, 29.21, 40.42, 65.82}
            ),
            "LIC-BJ", Map.of(
                    "M_N", new double[]{54.10, 58.00, 61.00, 64.00, 67.00, 70.00, 73.00, 76.00, 79.00, 82.00, 86.50},
                    "M_Y", new double[]{54.10, 58.00, 61.00, 64.00, 67.00, 70.00, 73.00, 76.00, 79.00, 82.00, 86.50},
                    "F_N", new double[]{52.48, 56.26, 59.17, 62.08, 64.99, 67.90, 70.81, 73.72, 76.63, 79.54, 83.91},
                    "F_Y", new double[]{52.48, 56.26, 59.17, 62.08, 64.99, 67.90, 70.81, 73.72, 76.63, 79.54, 83.91}
            ),
            "AVIVA-DS", Map.of(
                    "M_N", new double[]{70.45, 75.00, 78.50, 82.00, 85.50, 89.00, 92.50, 96.00, 99.50, 103.00, 108.25},
                    "M_Y", new double[]{70.45, 75.00, 78.50, 82.00, 85.50, 89.00, 92.50, 96.00, 99.50, 103.00, 108.25},
                    "F_N", new double[]{68.34, 72.75, 76.15, 79.54, 82.94, 86.33, 89.73, 93.12, 96.52, 99.91, 105.00},
                    "F_Y", new double[]{68.34, 72.75, 76.15, 79.54, 82.94, 86.33, 89.73, 93.12, 96.52, 99.91, 105.00}
            ),
            // LIC's Jeevan Arogya illustrative annual rate per ₹1,000 MSB Sum Assured (= 100x IDB)
            "LIC-JA", Map.of(
                    "M_N", new double[]{9.20, 11.40, 13.80, 17.50, 22.90, 30.10, 39.40, 51.80, 68.20, 85.00, 102.00},
                    "M_Y", new double[]{11.00, 13.68, 16.56, 21.00, 27.48, 36.12, 47.28, 62.16, 81.84, 102.00, 122.40},
                    "F_N", new double[]{8.50, 10.60, 12.90, 16.20, 21.10, 27.80, 36.50, 48.00, 63.10, 78.60, 94.00},
                    "F_Y", new double[]{10.20, 12.72, 15.48, 19.44, 25.32, 33.36, 43.80, 57.60, 75.72, 94.32, 112.80}
            )
    );

    public PremiumDtos.Response calculate(PremiumDtos.Request req) {
        String code = req.productCode().trim().toUpperCase();
        String gender = "F".equalsIgnoreCase(req.gender()) ? "F" : "M";
        String rateKey = gender + "_" + (req.smoker() ? "Y" : "N");

        int ageIdx = ageBandIndex(req.age());
        String ageBand = AGE_BANDS.get(ageIdx);

        Map<String, double[]> productRates = RATES.get(code);
        if (productRates == null) {
            throw new IllegalArgumentException("Unknown product_code: " + code);
        }
        double rate = productRates.get(rateKey)[ageIdx];

        double basePremium = (req.sumAssured() / 1000.0) * rate;
        double rebatePct = computeHighSaRebatePct(code, req.age(), req.sumAssured());
        double rebateAmount = (basePremium * rebatePct) / 100.0;
        double afterRebate = basePremium - rebateAmount;

        String effectivePpt = resolveEffectivePpt(code, req.ppt());
        boolean singlePremium = "SINGLE".equals(effectivePpt);
        int pptYears = resolvePptYears(code, effectivePpt, req.policyTerm());
        double pptFactor = singlePremium
                ? req.policyTerm() * SINGLE_PREMIUM_TERM_FACTOR
                : PPT_FACTORS.getOrDefault(effectivePpt, 1.0);

        double pptAdjusted = afterRebate * pptFactor;
        double pptAdjustment = pptAdjusted - afterRebate;

        double medLoadingAmt = (pptAdjusted * req.medicalLoadingPct()) / 100.0;
        long netAnnual = Math.round(pptAdjusted + medLoadingAmt);

        // Statutory GST by product type:
        // Savings/Endowment (LIC-BJ, AVIVA-DS): 4.5% Year 1, 2.25% Year 2+
        // Pure Term & Health (LIC-894, AVIVA-LSP, LIC-JA): 18.0%
        boolean isTraditionalSavings = "LIC-BJ".equals(code) || "AVIVA-DS".equals(code);
        double gstPct = isTraditionalSavings ? 4.5 : 18.0;
        double renewalGstPct = isTraditionalSavings ? 2.25 : 18.0;

        List<String> allowedModes = ALLOWED_MODES.getOrDefault(code, List.of("YEARLY"));
        String requestedMode = req.mode().trim().toUpperCase();
        String chosenMode = singlePremium
                ? "YEARLY"
                : (allowedModes.contains(requestedMode) ? requestedMode : allowedModes.get(0));

        Map<String, PremiumDtos.ModePremium> modes = new LinkedHashMap<>();
        if (singlePremium) {
            modes.put("YEARLY", buildMode(netAnnual, "YEARLY", true, gstPct, renewalGstPct));
        } else {
            for (String m : allowedModes) {
                modes.put(m, buildMode(netAnnual, m, false, gstPct, renewalGstPct));
            }
        }

        PremiumDtos.ModePremium chosen = modes.get(chosenMode);
        long modalLoadingAmt = Math.round((netAnnual * chosen.modalLoadingPct()) / 100.0);

        PremiumDtos.HlvSummary hlv = null;
        if (req.annualIncome() != null && req.annualIncome() > 0) {
            int mult = hlvMultiplier(req.age());
            double maxHlv = req.annualIncome() * mult;
            double hlvRatio = maxHlv > 0 ? Math.round((req.sumAssured() / maxHlv) * 100.0) / 100.0 : 99.0;
            double existing = req.existingPremiums() != null ? req.existingPremiums() : 0.0;
            double effectiveAnnualOutlay = (singlePremium
                    ? (chosen.annualPremiumWithGst() / (double) req.policyTerm())
                    : chosen.annualPremiumWithGst()) + existing;
            double pir = Math.round((effectiveAnnualOutlay / req.annualIncome()) * 1000.0) / 1000.0;
            hlv = new PremiumDtos.HlvSummary(req.annualIncome(), mult, maxHlv, hlvRatio, pir);
        }

        return new PremiumDtos.Response(
                code,
                RATE_LABEL,
                ageBand,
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

    private static PremiumDtos.ModePremium buildMode(
            long netAnnual,
            String mode,
            boolean singlePremium,
            double gstPct,
            double renewalGstPct
    ) {
        double modalPct = singlePremium ? 0.0 : MODAL_LOADING_PCT.getOrDefault(mode, 0.0);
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

    private static String resolveEffectivePpt(String productCode, String requestedPpt) {
        String ppt = requestedPpt.trim().toUpperCase();
        if ("LIC-BJ".equals(productCode)) {
            // LIC's Bima Jyoti is strictly Limited Pay (PPT = Policy Term - 5)
            return "LIMITED_TERM_MINUS_5";
        }
        if ("AVIVA-DS".equals(productCode)) {
            // POS-Aviva Dhan Suraksha is strictly Limited Pay 10 years
            return "LIMITED_10";
        }
        return ppt;
    }

    private static int resolvePptYears(String productCode, String ppt, int policyTerm) {
        if ("SINGLE".equals(ppt)) return 1;
        if ("LIMITED_TERM_MINUS_5".equals(ppt) || "LIC-BJ".equals(productCode)) {
            return Math.max(5, policyTerm - 5);
        }
        if ("LIMITED_10".equals(ppt)) return Math.min(10, policyTerm);
        if ("LIMITED_15".equals(ppt)) return Math.min(15, policyTerm);
        return policyTerm;
    }

    private static double computeHighSaRebatePct(String code, int age, double sumAssured) {
        if (!"LIC-894".equals(code)) return 0.0;
        int bandIdx;
        if (sumAssured < 700_000) bandIdx = 0;
        else if (sumAssured < 1_000_000) bandIdx = 1;
        else if (sumAssured < 1_500_000) bandIdx = 2;
        else if (sumAssured < 2_000_000) bandIdx = 3;
        else bandIdx = 4;

        if (age >= 18 && age <= 30) {
            return new double[]{0, 5, 10, 15, 18}[bandIdx];
        }
        if (age >= 31 && age <= 45) {
            return new double[]{0, 3, 6, 10, 14}[bandIdx];
        }
        return 0.0;
    }

    private static int hlvMultiplier(int age) {
        if (age <= 30) return 25;
        if (age <= 40) return 20;
        if (age <= 50) return 15;
        if (age <= 55) return 10;
        return 5;
    }

    private static int ageBandIndex(int age) {
        if (age <= 25) return 0;
        if (age <= 30) return 1;
        if (age <= 35) return 2;
        if (age <= 40) return 3;
        if (age <= 45) return 4;
        if (age <= 50) return 5;
        if (age <= 55) return 6;
        if (age <= 60) return 7;
        if (age <= 65) return 8;
        if (age <= 70) return 9;
        return 10;
    }
}
