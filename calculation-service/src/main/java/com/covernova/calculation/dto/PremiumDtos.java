package com.covernova.calculation.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

import java.util.Map;

public final class PremiumDtos {

    private PremiumDtos() {}

    public record Request(
            @NotBlank @JsonProperty("product_code") String productCode,
            @Min(0) @Max(80) int age,
            @NotBlank String gender,
            boolean smoker,
            @Min(1000) @JsonProperty("sum_assured") double sumAssured,
            @Min(1) @Max(65) @JsonProperty("policy_term") int policyTerm,
            @NotBlank String ppt,
            @NotBlank String mode,
            @Min(0) @Max(300) @JsonProperty("medical_loading_pct") double medicalLoadingPct,
            @JsonProperty("annual_income") Double annualIncome,
            @JsonProperty("existing_premiums") Double existingPremiums
    ) {}

    public record ModePremium(
            @JsonProperty("modal_loading_pct") double modalLoadingPct,
            @JsonProperty("instalments_per_year") int instalmentsPerYear,
            @JsonProperty("instalment_pre_gst") long instalmentPreGst,
            @JsonProperty("gst_amount") long gstAmount,
            @JsonProperty("total_instalment") long totalInstalment,
            @JsonProperty("annual_premium_with_gst") long annualPremiumWithGst,
            @JsonProperty("renewal_gst_pct") double renewalGstPct,
            @JsonProperty("renewal_gst_amount") long renewalGstAmount,
            @JsonProperty("renewal_total_instalment") long renewalTotalInstalment,
            @JsonProperty("renewal_annual_premium_with_gst") long renewalAnnualPremiumWithGst
    ) {}

    public record HlvSummary(
            @JsonProperty("annual_income") double annualIncome,
            int multiplier,
            @JsonProperty("max_hlv") double maxHlv,
            @JsonProperty("hlv_ratio") Double hlvRatio,
            Double pir
    ) {}

    public record Response(
            @JsonProperty("product_code") String productCode,
            @JsonProperty("rate_label") String rateLabel,
            @JsonProperty("age_band") String ageBand,
            @JsonProperty("rate_per_1000_sa") double ratePer1000Sa,
            @JsonProperty("base_premium") long basePremium,
            @JsonProperty("rebate_pct") double rebatePct,
            @JsonProperty("rebate_amount") long rebateAmount,
            @JsonProperty("ppt_years") int pptYears,
            @JsonProperty("ppt_factor") double pptFactor,
            @JsonProperty("ppt_adjustment") long pptAdjustment,
            @JsonProperty("medical_loading_pct") double medicalLoadingPct,
            @JsonProperty("medical_loading_amount") long medicalLoadingAmount,
            @JsonProperty("net_annual_premium") long netAnnualPremium,
            String mode,
            @JsonProperty("modal_loading_pct") double modalLoadingPct,
            @JsonProperty("modal_loading_amount") long modalLoadingAmount,
            @JsonProperty("instalments_per_year") int instalmentsPerYear,
            @JsonProperty("instalment_pre_gst") long instalmentPreGst,
            @JsonProperty("gst_pct") double gstPct,
            @JsonProperty("gst_amount") long gstAmount,
            @JsonProperty("renewal_gst_pct") double renewalGstPct,
            @JsonProperty("renewal_gst_amount") long renewalGstAmount,
            @JsonProperty("renewal_total_instalment") long renewalTotalInstalment,
            @JsonProperty("renewal_annual_premium_with_gst") long renewalAnnualPremiumWithGst,
            @JsonProperty("total_instalment") long totalInstalment,
            @JsonProperty("annual_premium_with_gst") long annualPremiumWithGst,
            Map<String, ModePremium> modes,
            @JsonProperty("single_premium") boolean singlePremium,
            HlvSummary hlv
    ) {}
}
