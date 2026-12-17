package com.covernova.calculation.service;

import com.covernova.calculation.dto.BimaJyotiDtos;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Policy-compliant calculation engine for LIC's Bima Jyoti (UIN: 512N339V01).
 *
 * Implements:
 * - Part C Cl. 5 (p. 8): Guaranteed Additions = ₹50 per ₹1,000 Basic Sum Assured per policy year
 * - Part C Cl. 1.B (p. 7): Maturity Benefit = BSA + Accrued GA
 * - Part C Cl. 1.A.ii (p. 7): Death Benefit = max(125% BSA, 7x Annualised Premium) + Accrued GA,
 *   enforcing statutory floor >= 105% of total premiums paid
 * - Part D Cl. 9 (pp. 10–11): Settlement Option in advance (annuity-due) at 4.71% p.a. effective
 *   with minimum instalment floors (₹50k/yr, ₹25k/hy, ₹15k/qtr, ₹5k/mo) reverting to lump sum if unmet
 * - Annexure-4 (p. 17): Complete Term-Aware (Terms 15–20) GSV tables for BOTH Total Premiums Paid
 *   AND Accrued Guaranteed Additions, plus Loan LTV (90% in-force / 80% paid-up, Part D Cl. 5)
 */
@Service
public class BimaJyotiCalculationService {

    public static final String UIN = "512N339V01";
    private static final double SETTLEMENT_EFFECTIVE_RATE = 0.0471;

    // Exact Annexure-4 (Page 17): GSV factor (%) applicable to Total Premiums Paid, index = Policy Year (1-based)
    private static final Map<Integer, double[]> GSV_PREMIUM_TABLE = Map.of(
            15, new double[]{0, 0.00, 30.00, 35.00, 50.00, 50.00, 50.00, 50.00, 54.29, 58.57, 62.86, 67.14, 71.43, 75.71, 90.00, 90.00},
            16, new double[]{0, 0.00, 30.00, 35.00, 50.00, 50.00, 50.00, 50.00, 53.75, 57.50, 61.25, 65.00, 68.75, 72.50, 76.25, 90.00, 90.00},
            17, new double[]{0, 0.00, 30.00, 35.00, 50.00, 50.00, 50.00, 50.00, 53.33, 56.67, 60.00, 63.33, 66.67, 70.00, 73.33, 76.67, 90.00, 90.00},
            18, new double[]{0, 0.00, 30.00, 35.00, 50.00, 50.00, 50.00, 50.00, 53.00, 56.00, 59.00, 62.00, 65.00, 68.00, 71.00, 74.00, 77.00, 90.00, 90.00},
            19, new double[]{0, 0.00, 30.00, 35.00, 50.00, 50.00, 50.00, 50.00, 52.73, 55.45, 58.18, 60.91, 63.64, 66.36, 69.09, 71.82, 74.55, 77.27, 90.00, 90.00},
            20, new double[]{0, 0.00, 30.00, 35.00, 50.00, 50.00, 50.00, 50.00, 52.50, 55.00, 57.50, 60.00, 62.50, 65.00, 67.50, 70.00, 72.50, 75.00, 77.50, 90.00, 90.00}
    );

    // Exact Annexure-4 (Page 17): GSV factor (%) applicable to Accrued Guaranteed Additions, index = Policy Year (1-based)
    private static final Map<Integer, double[]> GSV_GA_TABLE = Map.of(
            15, new double[]{0, 0.00, 0.00, 17.66, 17.85, 18.16, 18.60, 19.18, 19.93, 20.85, 21.99, 23.38, 25.05, 27.06, 30.00, 35.00},
            16, new double[]{0, 0.00, 0.00, 17.58, 17.66, 17.85, 18.16, 18.60, 19.18, 19.93, 20.85, 21.99, 23.38, 25.05, 27.06, 30.00, 35.00},
            17, new double[]{0, 0.00, 0.00, 17.58, 17.58, 17.66, 17.85, 18.16, 18.60, 19.18, 19.93, 20.85, 21.99, 23.38, 25.05, 27.06, 30.00, 35.00},
            18, new double[]{0, 0.00, 0.00, 17.03, 17.58, 17.58, 17.66, 17.85, 18.16, 18.60, 19.18, 19.93, 20.85, 21.99, 23.38, 25.05, 27.06, 30.00, 35.00},
            19, new double[]{0, 0.00, 0.00, 16.58, 17.03, 17.58, 17.58, 17.66, 17.85, 18.16, 18.60, 19.18, 19.93, 20.85, 21.99, 23.38, 25.05, 27.06, 30.00, 35.00},
            20, new double[]{0, 0.00, 0.00, 16.22, 16.58, 17.03, 17.58, 17.58, 17.66, 17.85, 18.16, 18.60, 19.18, 19.93, 20.85, 21.99, 23.38, 25.05, 27.06, 30.00, 35.00}
    );

    public BimaJyotiDtos.Response calculate(BimaJyotiDtos.Request req) {
        double bsa = req.bsa();
        int term = req.term();
        int ppt = term - 5; // Official Limited Pay structure: PPT = Policy Term - 5

        double annualGa = round2((bsa / 1000.0) * 50.0);
        double totalGa = round2(annualGa * term);
        double maturityTotal = round2(bsa + totalGa);

        boolean illustrativePremium = req.annualisedPremium() == null || req.annualisedPremium() <= 0;
        double annualisedPremium = illustrativePremium
                ? Math.round((bsa * 0.92) / ppt)
                : req.annualisedPremium();

        // Part C Cl. 1.A.ii: Sum Assured on Death = max(125% BSA, 7x Annualised Premium)
        double sumAssuredOnDeath = round2(Math.max(bsa * 1.25, annualisedPremium * 7.0));
        double totalPremiumsOverPpt = round2(annualisedPremium * ppt);
        double statutory105PctFloor = round2(totalPremiumsOverPpt * 1.05);

        double deathBenefitDay1 = round2(Math.max(sumAssuredOnDeath, annualisedPremium * 1.05));
        double rawMaxDeathPayout = round2(sumAssuredOnDeath + totalGa);
        boolean statutoryFloorApplied = statutory105PctFloor > rawMaxDeathPayout;
        double maxDeathPayout = Math.max(rawMaxDeathPayout, statutory105PctFloor);

        // Part D Cl. 9: Settlement Option (0, 5, 10, or 15 years) @ 4.71% p.a. effective, paid in advance
        int settlementYears = req.settlementYears();
        if (settlementYears != 0 && settlementYears != 5 && settlementYears != 10 && settlementYears != 15) {
            throw new IllegalArgumentException("Settlement years must be 0 (Lump Sum), 5, 10, or 15.");
        }
        String mode = (req.settlementMode() == null || req.settlementMode().isBlank())
                ? "YEARLY"
                : req.settlementMode().trim().toUpperCase();

        int periodsPerYear;
        double minFloor;
        switch (mode) {
            case "MONTHLY" -> { periodsPerYear = 12; minFloor = 5000.0; }
            case "QUARTERLY" -> { periodsPerYear = 4; minFloor = 15000.0; }
            case "HALF_YEARLY" -> { periodsPerYear = 2; minFloor = 25000.0; }
            case "YEARLY" -> { periodsPerYear = 1; minFloor = 50000.0; }
            default -> throw new IllegalArgumentException("Unsupported settlement mode: " + mode);
        }

        double calculatedInstalment = 0.0;
        boolean meetsMinimumFloor = true;
        boolean fallbackToLumpSum = false;
        if (settlementYears > 0) {
            double periodicRate = Math.pow(1.0 + SETTLEMENT_EFFECTIVE_RATE, 1.0 / periodsPerYear) - 1.0;
            int totalPeriods = settlementYears * periodsPerYear;
            calculatedInstalment = round2(
                    (maturityTotal * periodicRate)
                            / ((1.0 - Math.pow(1.0 + periodicRate, -totalPeriods)) * (1.0 + periodicRate))
            );
            meetsMinimumFloor = calculatedInstalment >= minFloor;
            fallbackToLumpSum = !meetsMinimumFloor;
        }

        // Exact Term-Aware Annexure-4 GSV Curve (Premiums + Accrued GA)
        double[] premFactors = GSV_PREMIUM_TABLE.get(term);
        double[] gaFactors = GSV_GA_TABLE.get(term);
        if (premFactors == null || gaFactors == null) {
            throw new IllegalArgumentException("Annexure-4 GSV table supports Policy Terms 15 to 20 years.");
        }

        int selectedSurrenderYear = req.surrenderYear() == null
                ? Math.min(10, term)
                : Math.max(2, Math.min(term, req.surrenderYear()));

        double selectedPremGsvPct = premFactors[selectedSurrenderYear];
        double selectedGaGsvPct = gaFactors[selectedSurrenderYear];
        double premiumsPaidBySurrenderYr = annualisedPremium * Math.min(selectedSurrenderYear, ppt);
        double accruedGaBySurrenderYr = annualGa * selectedSurrenderYear;

        // Part D Cl. 4: GSV = (Total Premiums Paid × GSV_Prem) + (Accrued GA × GSV_GA)
        double estimatedTotalGsv = round2(
                (premiumsPaidBySurrenderYr * selectedPremGsvPct / 100.0)
                        + (accruedGaBySurrenderYr * selectedGaGsvPct / 100.0)
        );
        double maxLoanInForce = round2(estimatedTotalGsv * 0.90);
        double maxLoanPaidUp = round2(estimatedTotalGsv * 0.80);

        // Select 8 well-spaced milestone years across the chosen term (always including Yr 2, 4, 8, term-1, term)
        int[] milestones = buildMilestones(term);
        List<BimaJyotiDtos.GsvPoint> gsvCurve = new ArrayList<>();
        for (int yr : milestones) {
            gsvCurve.add(new BimaJyotiDtos.GsvPoint(yr, premFactors[yr], gaFactors[yr]));
        }

        return new BimaJyotiDtos.Response(
                UIN,
                bsa,
                term,
                ppt,
                annualGa,
                totalGa,
                maturityTotal,
                annualisedPremium,
                illustrativePremium,
                sumAssuredOnDeath,
                totalPremiumsOverPpt,
                statutory105PctFloor,
                statutoryFloorApplied,
                deathBenefitDay1,
                maxDeathPayout,
                settlementYears,
                mode,
                SETTLEMENT_EFFECTIVE_RATE * 100.0,
                calculatedInstalment,
                minFloor,
                meetsMinimumFloor,
                fallbackToLumpSum,
                selectedSurrenderYear,
                selectedPremGsvPct,
                selectedGaGsvPct,
                estimatedTotalGsv,
                maxLoanInForce,
                maxLoanPaidUp,
                gsvCurve
        );
    }

    private static int[] buildMilestones(int term) {
        return switch (term) {
            case 15 -> new int[]{2, 3, 4, 8, 10, 12, 14, 15};
            case 16 -> new int[]{2, 3, 4, 8, 10, 13, 15, 16};
            case 17 -> new int[]{2, 4, 8, 10, 12, 14, 16, 17};
            case 18 -> new int[]{2, 4, 8, 10, 13, 15, 17, 18};
            case 19 -> new int[]{2, 4, 8, 10, 13, 16, 18, 19};
            default -> new int[]{2, 4, 8, 10, 14, 16, 19, 20};
        };
    }

    private static double round2(double val) {
        return Math.round(val * 100.0) / 100.0;
    }
}
