package com.covernova.calculation.service;

import com.covernova.calculation.dto.AvivaLifeShieldDtos;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * Policy-compliant calculation engine for Aviva Life Shield Premium (UIN: 122N136V01).
 *
 * Implements:
 * - Part C Cl. 1.1 (p. 8): Protect Lump-Sum (+ Terminal Illness 50% advance capped at ₹1 Cr + premium waiver),
 *   Protect Income (1% SA/month for 10 years = 120%), Protect 50:50 (50% lump sum + 0.5% SA/month for 10 years = 110%)
 * - Part D Cl. 4 (p. 12): Flat SA, Increasing SA (+10% after every 5th anniversary up to +50%),
 *   Decreasing SA (SA - SA × elapsed anniversaries / Policy Term)
 * - Part C Cl. 1.2 (pp. 8–9): Accidental Death Benefit cap ₹50 Lakhs, PTD Waiver of Premium cap ₹1 Cr
 * - Part D Cl. 3.1 (p. 11): Early Exit Value = F × (Total Premiums Paid × Outstanding Complete Months / Original Term Months)
 *   where F = 80% (Single Pay), 60% (Limited Pay), 0% (Regular Pay)
 */
@Service
public class AvivaLifeShieldCalculationService {

    public static final String UIN = "122N136V01";
    private static final double TERMINAL_ILLNESS_CAP = 10_000_000.0;
    private static final double ADB_CAP = 5_000_000.0;
    private static final double PTD_WAIVER_CAP = 10_000_000.0;
    private static final int INCOME_MONTHS = 120;

    public AvivaLifeShieldDtos.Response calculate(AvivaLifeShieldDtos.Request req) {
        double baseSa = req.baseSa();
        int term = req.term();
        int claimYear = Math.min(Math.max(1, req.claimYear()), term);
        String planOption = req.planOption().trim().toLowerCase();
        String saType = req.saType().trim().toLowerCase();
        String payType = req.payType().trim().toLowerCase();

        double effectiveSa = computeEffectiveSa(baseSa, saType, claimYear, term);

        double immediateLumpSum;
        double monthlyIncome;
        int monthlyCount;
        switch (planOption) {
            case "lump", "protect_lumpsum" -> {
                immediateLumpSum = effectiveSa;
                monthlyIncome = 0.0;
                monthlyCount = 0;
            }
            case "income", "protect_income" -> {
                immediateLumpSum = 0.0;
                monthlyIncome = round2(effectiveSa * 0.01);
                monthlyCount = INCOME_MONTHS;
            }
            case "5050", "protect_50_50" -> {
                immediateLumpSum = round2(effectiveSa * 0.50);
                monthlyIncome = round2(effectiveSa * 0.50 * 0.01);
                monthlyCount = INCOME_MONTHS;
            }
            default -> throw new IllegalArgumentException("Unsupported planOption: " + req.planOption());
        }

        double totalDeathBenefit = round2(immediateLumpSum + monthlyIncome * monthlyCount);
        boolean isLumpOption = "lump".equals(planOption) || "protect_lumpsum".equals(planOption);
        double terminalIllnessAdvance = isLumpOption
                ? round2(Math.min(effectiveSa * 0.50, TERMINAL_ILLNESS_CAP))
                : 0.0;

        double adbCover = req.adbAddOn() ? round2(Math.min(baseSa, ADB_CAP)) : 0.0;
        double ptdWaiverCap = req.ptdWaiverAddOn() ? round2(Math.min(baseSa, PTD_WAIVER_CAP)) : 0.0;

        int earlyExitFactorPct = switch (payType) {
            case "single" -> 80;
            case "limited" -> 60;
            case "regular" -> 0;
            default -> throw new IllegalArgumentException("Unsupported payType: " + req.payType());
        };

        int originalTermMonths = term * 12;
        int outstandingMonths = Math.max(0, (term - claimYear) * 12);
        double tpp = (req.totalPremiumsPaid() != null && req.totalPremiumsPaid() > 0)
                ? req.totalPremiumsPaid()
                : round2((baseSa / 1000.0) * 2.79 * (payType.equals("single") ? term * 0.78 : Math.min(10, term) * 1.22));

        double estimatedEarlyExitValue = earlyExitFactorPct > 0 && originalTermMonths > 0
                ? round2((earlyExitFactorPct / 100.0) * (tpp * outstandingMonths / (double) originalTermMonths))
                : 0.0;

        List<AvivaLifeShieldDtos.TrajectoryPoint> trajectory = new ArrayList<>();
        int[] gridYears = {1, 6, 11, 16, 21, 26};
        for (int yr : gridYears) {
            if (yr <= term) {
                trajectory.add(new AvivaLifeShieldDtos.TrajectoryPoint(yr, computeEffectiveSa(baseSa, saType, yr, term)));
            }
        }

        return new AvivaLifeShieldDtos.Response(
                UIN,
                baseSa,
                planOption,
                saType,
                payType,
                claimYear,
                term,
                effectiveSa,
                immediateLumpSum,
                monthlyIncome,
                monthlyCount,
                totalDeathBenefit,
                terminalIllnessAdvance,
                isLumpOption,
                adbCover,
                ptdWaiverCap,
                earlyExitFactorPct,
                outstandingMonths,
                originalTermMonths,
                estimatedEarlyExitValue,
                trajectory
        );
    }

    private static double computeEffectiveSa(double baseSa, String saType, int policyYear, int term) {
        return switch (saType) {
            case "flat" -> round2(baseSa);
            case "increasing" -> {
                int steps = Math.min(5, (policyYear - 1) / 5);
                yield round2(baseSa * (1.0 + steps * 0.10));
            }
            case "decreasing" -> round2(Math.max(0.0, baseSa - (baseSa * (policyYear - 1)) / term));
            default -> throw new IllegalArgumentException("Unsupported saType: " + saType);
        };
    }

    private static double round2(double val) {
        return Math.round(val * 100.0) / 100.0;
    }
}
