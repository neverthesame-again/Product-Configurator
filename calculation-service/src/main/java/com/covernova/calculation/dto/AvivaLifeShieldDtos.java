package com.covernova.calculation.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

import java.util.List;

public final class AvivaLifeShieldDtos {

    private AvivaLifeShieldDtos() {}

    public record Request(
            @Min(2500000) double baseSa,
            @NotBlank String planOption,
            @NotBlank String saType,
            @NotBlank String payType,
            @Min(1) @Max(62) int claimYear,
            @Min(10) @Max(62) int term,
            boolean adbAddOn,
            boolean ptdWaiverAddOn,
            Double totalPremiumsPaid
    ) {}

    public record TrajectoryPoint(
            int policyYear,
            double effectiveSa
    ) {}

    public record Response(
            String uin,
            double baseSa,
            String planOption,
            String saType,
            String payType,
            int claimYear,
            int term,
            double effectiveSa,
            double immediateLumpSum,
            double monthlyIncome,
            int monthlyInstalmentCount,
            double totalDeathBenefit,
            double terminalIllnessAdvance,
            boolean terminalIllnessWaivesFuturePremiums,
            double adbCover,
            double ptdWaiverCap,
            int earlyExitFactorPct,
            int outstandingMonths,
            int originalTermMonths,
            double estimatedEarlyExitValue,
            List<TrajectoryPoint> trajectory
    ) {}
}
