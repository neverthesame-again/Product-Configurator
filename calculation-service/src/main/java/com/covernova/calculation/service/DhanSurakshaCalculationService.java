package com.covernova.calculation.service;

import com.covernova.calculation.dto.DhanSurakshaDtos;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/**
 * Policy-compliant calculation engine for POS-Aviva Dhan Suraksha (UIN: 122N132V01).
 *
 * Implements:
 * - Policy Schedule (p. 3) & Part C Cl. 3.1 (p. 6): Annual payment frequency ONLY
 * - Part C Cl. 7 (p. 7): Maturity = 5 annual instalments of 1.5x AP + final lump sum of 7x AP (14.5x AP)
 * - Part C Cl. 9.1 (p. 7): Entry-age Guaranteed Terminal Benefit (18-25: 30%, 26-30: 25%, 31-35: 20%,
 *   36-40: 15%, 41-45: 10%, 46-50: 6% of 1 AP)
 * - Part C Cl. 8 (p. 7): Death Sum Assured = max(10x AP, 105% of Regular Premiums received, Maturity SA, SA);
 *   90-day POS waiting period for non-accidental death
 * - Part C Cl. 4.2 (p. 6): Lapse return (<3 paid: 30% for 1 paid, 60% for 2 paid); Paid-Up (N/T ratio for >=3 paid)
 * - Part D Cl. 3.1.1 (p. 8): GSV table Yr 3 (30%) through Yr 11 (100%) of Annual Premiums Paid
 */
@Service
public class DhanSurakshaCalculationService {

    public static final String UIN = "122N132V01";
    private static final int POLICY_TERM_YEARS = 11;
    private static final int DEFAULT_PPT_YEARS = 10;
    private static final int POS_WAITING_PERIOD_DAYS = 90;

    private static final Map<Integer, Double> GSV_MAP = Map.of(
            3, 30.0,
            4, 50.0,
            5, 55.0,
            6, 57.5,
            7, 60.0,
            8, 65.0,
            9, 70.0,
            10, 90.0,
            11, 100.0
    );

    public DhanSurakshaDtos.Response calculate(DhanSurakshaDtos.Request req) {
        double ap = req.annualPremium();
        int entryAge = req.entryAge();
        int surrenderYear = req.surrenderYear();
        int ppt = (req.ppt() != null && req.ppt() >= 3 && req.ppt() <= POLICY_TERM_YEARS)
                ? req.ppt()
                : DEFAULT_PPT_YEARS;

        double annualInstalment = round2(ap * 1.5);
        double finalLumpSum = round2(ap * 7.0);
        double gtbPct = getGtbPct(entryAge);
        double gtbAmount = round2((ap * gtbPct) / 100.0);

        double maturitySumAssured = round2(annualInstalment * 5.0 + finalLumpSum); // 14.5x AP
        double totalGuaranteedPayout = round2(maturitySumAssured + gtbAmount);

        double deathTenTimesAp = round2(ap * 10.0);
        double totalPremiumsOverPpt = round2(ap * ppt);
        double death105PctFloor = round2(totalPremiumsOverPpt * 1.05);
        double deathBenefitTotalPayout = round2(Math.max(Math.max(deathTenTimesAp, death105PctFloor), totalGuaranteedPayout));

        double gsvPct = GSV_MAP.getOrDefault(surrenderYear, 30.0);
        int premiumsPaidAtSurrender = req.premiumsPaidCount() != null
                ? Math.min(Math.max(1, req.premiumsPaidCount()), ppt)
                : Math.min(surrenderYear, ppt);

        double gsvValue = round2((ap * premiumsPaidAtSurrender * gsvPct) / 100.0);

        // Part C Cl. 4.2.2: Paid-up ratio N/T (applicable when >= 3 premiums paid)
        double paidUpRatio = premiumsPaidAtSurrender >= 3 ? (double) premiumsPaidAtSurrender / ppt : 0.0;
        double paidUpAnnualInstalment = round2(annualInstalment * paidUpRatio);
        double paidUpFinalLumpSum = round2(finalLumpSum * paidUpRatio);
        double paidUpGtb = round2(gtbAmount * paidUpRatio);
        double paidUpTotalBenefit = round2(paidUpAnnualInstalment * 5.0 + paidUpFinalLumpSum + paidUpGtb);

        // Part C Cl. 4.2.1.3: Lapse return when < 3 premiums paid & not revived within 2 years
        double lapseReturn1Paid = round2(ap * 0.30);
        double lapseReturn2Paid = round2(ap * 2.0 * 0.60);

        List<DhanSurakshaDtos.PayoutBar> payoutSchedule = List.of(
                new DhanSurakshaDtos.PayoutBar(1, "Payout Yr 1", annualInstalment),
                new DhanSurakshaDtos.PayoutBar(2, "Payout Yr 2", annualInstalment),
                new DhanSurakshaDtos.PayoutBar(3, "Payout Yr 3", annualInstalment),
                new DhanSurakshaDtos.PayoutBar(4, "Payout Yr 4", annualInstalment),
                new DhanSurakshaDtos.PayoutBar(5, "Yr 5 Finale", round2(annualInstalment + finalLumpSum + gtbAmount))
        );

        return new DhanSurakshaDtos.Response(
                UIN,
                "YEARLY",
                POLICY_TERM_YEARS,
                ppt,
                ap,
                entryAge,
                annualInstalment,
                finalLumpSum,
                gtbPct,
                gtbAmount,
                maturitySumAssured,
                totalGuaranteedPayout,
                deathTenTimesAp,
                death105PctFloor,
                deathBenefitTotalPayout,
                surrenderYear,
                gsvPct,
                premiumsPaidAtSurrender,
                gsvValue,
                paidUpTotalBenefit,
                paidUpAnnualInstalment,
                paidUpFinalLumpSum,
                paidUpGtb,
                lapseReturn1Paid,
                lapseReturn2Paid,
                POS_WAITING_PERIOD_DAYS,
                payoutSchedule
        );
    }

    private static double getGtbPct(int age) {
        if (age <= 25) return 30.0;
        if (age <= 30) return 25.0;
        if (age <= 35) return 20.0;
        if (age <= 40) return 15.0;
        if (age <= 45) return 10.0;
        return 6.0;
    }

    private static double round2(double val) {
        return Math.round(val * 100.0) / 100.0;
    }
}
