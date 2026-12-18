package com.covernova.calculation.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

import java.util.List;

public final class JeevanArogyaDtos {

    private JeevanArogyaDtos() {}

    public record Request(
            @Min(1000) @Max(10000) double idb,
            @Min(1) @Max(50) int policyYear,
            @Min(0) @Max(15) int ncbCycles,
            @Min(1) @Max(90) int stayDays,
            @Min(0) @Max(45) int icuDays,
            boolean day1InIcu,
            @Min(1) @Max(4) int surgeryCategory,
            @Min(0) @Max(45) int osbDays
    ) {}

    public record ProgressionPoint(
            int policyYear,
            double autoStepAdd,
            double ncbAdd,
            double totalAdb
    ) {}

    public record Response(
            String uin,
            double idb,
            int policyYear,
            int appliedNcbCycles,
            double autoStepAdd,
            double ncbAdd,
            double adb,
            int stayDaysCapped,
            int annualHcbDayCap,
            int annualIcuDayCap,
            boolean day1Excluded,
            String day1DeductedFrom,
            int payableDays,
            int payableWardDays,
            int payableIcuDays,
            double hcbPayout,
            double msbSumAssured,
            int surgeryCategory,
            double surgeryCategoryPct,
            double msbPayout,
            double ambulanceBenefit,
            double totalMajorSurgicalPayout,
            boolean premiumWaiverEligible,
            double quickCashAdvance,
            double dayCarePayout,
            int osbAnnualCapDays,
            int payableOsbDays,
            double osbPayout,
            List<ProgressionPoint> progression
    ) {}
}
