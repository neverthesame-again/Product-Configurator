package com.covernova.calculation.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

import java.util.List;

public final class BimaJyotiDtos {

    private BimaJyotiDtos() {}

    public record Request(
            @Min(100000) double bsa,
            @Min(15) @Max(20) int term,
            int settlementYears,
            String settlementMode,
            Double annualisedPremium,
            Integer surrenderYear
    ) {}

    public record GsvPoint(
            int policyYear,
            double premiumGsvPct,
            double gaGsvPct
    ) {}

    public record Response(
            String uin,
            double bsa,
            int term,
            int ppt,
            double annualGa,
            double totalGa,
            double maturityTotal,
            double annualisedPremium,
            boolean annualisedPremiumIllustrative,
            double sumAssuredOnDeath,
            double totalPremiumsOverPpt,
            double statutory105PctFloor,
            boolean statutoryFloorAppliedAtMaturity,
            double deathBenefitDay1,
            double maxDeathPayout,
            int settlementYears,
            String settlementMode,
            double settlementInterestRatePct,
            double calculatedInstalment,
            double minimumInstalmentFloor,
            boolean meetsMinimumFloor,
            boolean fallbackToLumpSum,
            int selectedSurrenderYear,
            double selectedPremiumGsvPct,
            double selectedGaGsvPct,
            double estimatedTotalGsv,
            double maxLoanInForce,
            double maxLoanPaidUp,
            List<GsvPoint> gsvCurve
    ) {}
}
