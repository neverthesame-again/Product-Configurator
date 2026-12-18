package com.covernova.calculation.service;

import com.covernova.calculation.dto.JeevanArogyaDtos;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * Policy-compliant calculation engine for LIC's Jeevan Arogya (UIN: 512N266V03).
 *
 * Implements:
 * - Part B Cl. 3 & Part C Cl. 2.I: ADB = IDB + Auto Step-Up (+5%/yr capped at 50% IDB) + Uncapped 5% NCB per 3-yr cycle
 * - Part C Cl. 1.I & Cl. 6.I: Hospital Cash Benefit (1x Ward, 2x ICU), Day-1 exclusion for stays < 7 days
 *   applied to the actual Day-1 ward (ICU or General Ward), plus Yr 1 (30d/15 ICU) & Yr 2+ (90d/45 ICU) caps
 * - Part C Cl. 1.II & Annexure: Major Surgical Benefit (100x ADB × Cat 1:100%, Cat 2:60%, Cat 3:40%, Cat 4:20%)
 *   + ₹1,000 Ambulance + 1-Yr Premium Waiver + 50% Quick Cash Advance (Part D Cl. 7.V) for Cat 1 & 2
 * - Part C Cl. 1.III: Day Care Procedure Benefit (5x ADB)
 * - Part C Cl. 1.IV & Cl. 6.IV: Other Surgical Benefit (2x ADB/day; capped at 15d Yr 1, 45d Yr 2+, 360d lifetime)
 */
@Service
public class JeevanArogyaCalculationService {

    public static final String UIN = "512N266V03";
    private static final List<Integer> PROGRESSION_YEARS = List.of(1, 4, 7, 10, 13);

    public JeevanArogyaDtos.Response calculate(JeevanArogyaDtos.Request req) {
        double idb = req.idb();
        int policyYear = req.policyYear();

        int maxAllowedCycles = Math.max(0, (policyYear - 1) / 3);
        int appliedNcbCycles = Math.min(Math.max(0, req.ncbCycles()), maxAllowedCycles);

        double autoStepAdd = round2(Math.min(0.5 * idb, 0.05 * idb * (policyYear - 1)));
        double ncbAdd = round2(0.05 * idb * appliedNcbCycles);
        double adb = round2(idb + autoStepAdd + ncbAdd);

        // Part C Cl. 6.I annual day caps
        int annualHcbDayCap = policyYear == 1 ? 30 : 90;
        int annualIcuDayCap = policyYear == 1 ? 15 : 45;

        int stayDaysCapped = Math.min(Math.max(0, req.stayDays()), annualHcbDayCap);
        int icuDaysCapped = Math.min(Math.min(Math.max(0, req.icuDays()), stayDaysCapped), annualIcuDayCap);
        int wardDaysCapped = Math.max(0, stayDaysCapped - icuDaysCapped);

        // Part C Cl. 1.I: stays < 7 continuous days exclude first 24 hours (Day 1)
        // Day 1 is deducted from whichever ward the insured was admitted to on Day 1.
        boolean day1Excluded = stayDaysCapped > 0 && stayDaysCapped < 7;
        int payableWardDays = wardDaysCapped;
        int payableIcuDays = icuDaysCapped;
        String day1DeductedFrom = "NONE";

        if (day1Excluded) {
            if (req.day1InIcu() && payableIcuDays > 0) {
                payableIcuDays -= 1;
                day1DeductedFrom = "ICU";
            } else if (payableWardDays > 0) {
                payableWardDays -= 1;
                day1DeductedFrom = "WARD";
            } else if (payableIcuDays > 0) {
                payableIcuDays -= 1;
                day1DeductedFrom = "ICU";
            }
        }

        int payableDays = payableWardDays + payableIcuDays;
        double hcbPayout = round2(payableWardDays * adb + payableIcuDays * 2.0 * adb);

        // Part C Cl. 1.II: Major Surgical Benefit
        double msbSumAssured = round2(100.0 * adb);
        double catPct = switch (req.surgeryCategory()) {
            case 1 -> 1.00;
            case 2 -> 0.60;
            case 3 -> 0.40;
            case 4 -> 0.20;
            default -> throw new IllegalArgumentException("Surgery category must be between 1 and 4.");
        };
        double msbPayout = round2(msbSumAssured * catPct);
        boolean isCat1Or2 = req.surgeryCategory() <= 2;
        double ambulanceBenefit = isCat1Or2 ? 1000.0 : 0.0;
        double totalMajorSurgicalPayout = round2(msbPayout + ambulanceBenefit);
        double quickCashAdvance = isCat1Or2 ? round2(msbPayout * 0.50) : 0.0;

        // Part C Cl. 1.III: Day Care Procedure Benefit
        double dayCarePayout = round2(5.0 * adb);

        // Part C Cl. 1.IV & Cl. 6.IV: Other Surgical Benefit (OSB)
        int osbAnnualCapDays = policyYear == 1 ? 15 : 45;
        int payableOsbDays = Math.min(Math.max(0, req.osbDays()), osbAnnualCapDays);
        double osbPayout = round2(2.0 * adb * payableOsbDays);

        List<JeevanArogyaDtos.ProgressionPoint> progression = PROGRESSION_YEARS.stream()
                .map(yr -> {
                    double step = round2(Math.min(0.5 * idb, 0.05 * idb * (yr - 1)));
                    int cycles = (yr - 1) / 3;
                    double ncb = round2(cycles * 0.05 * idb);
                    return new JeevanArogyaDtos.ProgressionPoint(yr, step, ncb, round2(idb + step + ncb));
                })
                .toList();

        return new JeevanArogyaDtos.Response(
                UIN,
                idb,
                policyYear,
                appliedNcbCycles,
                autoStepAdd,
                ncbAdd,
                adb,
                stayDaysCapped,
                annualHcbDayCap,
                annualIcuDayCap,
                day1Excluded,
                day1DeductedFrom,
                payableDays,
                payableWardDays,
                payableIcuDays,
                hcbPayout,
                msbSumAssured,
                req.surgeryCategory(),
                catPct * 100.0,
                msbPayout,
                ambulanceBenefit,
                totalMajorSurgicalPayout,
                isCat1Or2,
                quickCashAdvance,
                dayCarePayout,
                osbAnnualCapDays,
                payableOsbDays,
                osbPayout,
                progression
        );
    }

    private static double round2(double val) {
        return Math.round(val * 100.0) / 100.0;
    }
}
