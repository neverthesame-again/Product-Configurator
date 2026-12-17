package com.covernova.calculation.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

import java.util.List;

public final class DhanSurakshaDtos {

    private DhanSurakshaDtos() {}

    public record Request(
            @Min(10000) double annualPremium,
            @Min(18) @Max(50) int entryAge,
            @Min(3) @Max(11) int surrenderYear,
            Integer premiumsPaidCount,
            Integer ppt
    ) {}

    public record PayoutBar(
            int payoutYear,
            String label,
            double amount
    ) {}

    public record Response(
            String uin,
            String allowedPremiumMode,
            int policyTermYears,
            int pptYears,
            double annualPremium,
            int entryAge,
            double annualInstalment,
            double finalLumpSum,
            double gtbPct,
            double gtbAmount,
            double maturitySumAssured,
            double totalGuaranteedPayout,
            double deathBenefitTenTimesAp,
            double deathBenefit105PctFloor,
            double deathBenefitTotalPayout,
            int surrenderYear,
            double gsvPct,
            int premiumsPaidAtSurrender,
            double gsvValue,
            double paidUpTotalBenefit,
            double paidUpAnnualInstalment,
            double paidUpFinalLumpSum,
            double paidUpGtb,
            double lapseReturn1Paid,
            double lapseReturn2Paid,
            int posWaitingPeriodDays,
            List<PayoutBar> payoutSchedule
    ) {}
}
