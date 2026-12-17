package com.covernova.calculation;

import com.covernova.calculation.dto.JeevanRakshaDtos;
import com.covernova.calculation.exception.CalculationDomainException;
import com.covernova.calculation.service.JeevanRakshaCalculationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Full acceptance & control test suite for LIC Jeevan Raksha | Plan 894 | UIN 512N368V01 (Version 1.0 Prototype Spec).
 */
@SpringBootTest
@AutoConfigureMockMvc
class JeevanRakshaCalculationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JeevanRakshaCalculationService service;

    private static JeevanRakshaDtos.QuoteRequest baseReq(int age, String gender, boolean smoker, long sa) {
        return new JeevanRakshaDtos.QuoteRequest(
                "LIC-894",
                LocalDate.of(2026, 12, 17),
                "LIC-894-PROTO-V1",
                age,
                gender,
                smoker,
                "STANDARD",
                BigDecimal.valueOf(sa),
                20,
                "REGULAR",
                "ANNUAL",
                "DIRECT",
                "LEVEL_TERM",
                "IN_FORCE",
                null,
                1,
                null,
                null,
                null,
                null,
                false
        );
    }

    @Test
    void section8_workedExample_age30Mns10Lakh() {
        var res = service.calculateQuote(baseReq(30, "M", false, 1_000_000));
        assertTrue(res.illustrative());
        assertEquals("LIC-894", res.productCode());
        assertEquals("512N368V01", res.uin());
        assertEquals(new BigDecimal("5.460"), res.ratePer1000Display());
        assertEquals(new BigDecimal("5460"), res.grossTabularAnnualPremium());
        assertEquals(new BigDecimal("10"), res.saRebatePct());
        assertEquals(new BigDecimal("546"), res.saRebateAmount());
        assertEquals(new BigDecimal("4914"), res.netBaseAnnualPremium());
        assertEquals(new BigDecimal("4914"), res.annualizedPremium());
        assertEquals(new BigDecimal("98280"), res.scheduledPremiumTotal());
        assertEquals(0, res.deathBenefitAtQuote().compareTo(new BigDecimal("1000000")));
        assertEquals(BigDecimal.ZERO, res.maturityBenefit());
        assertTrue(res.minimumInstalmentMet());
        assertTrue(service.findAudit(res.quoteId()).isPresent());
    }

    @Test
    void section9_all100ReferenceAnnualPremiumGridCellsMatchSpec() {
        int[] ages = {20, 25, 30, 35, 40};
        long[] sas = {500_000, 700_000, 1_000_000, 1_500_000, 2_000_000};
        // Expected [ageIdx][saIdx] = {MNS, MS, FNS, FS} from Section 9
        long[][][] expected = {
                // Age 20
                {
                        {2290, 3778, 1946, 3206},
                        {3046, 5025, 2589, 4264},
                        {4122, 6801, 3504, 5771},
                        {5840, 9635, 4964, 8175},
                        {7511, 12393, 6385, 10516}
                },
                // Age 25
                {
                        {2510, 4142, 2134, 3514},
                        {3338, 5508, 2838, 4674},
                        {4518, 7455, 3840, 6325},
                        {6400, 10561, 5440, 8961},
                        {8233, 13584, 6998, 11526}
                },
                // Age 30
                {
                        {2730, 4504, 2320, 3822},
                        {3631, 5991, 3086, 5083},
                        {4914, 8108, 4177, 6880},
                        {6962, 11486, 5917, 9746},
                        {8954, 14775, 7611, 12536}
                },
                // Age 35
                {
                        {3582, 5911, 3045, 5016},
                        {4865, 8027, 4135, 6811},
                        {6735, 11113, 5725, 9429},
                        {9673, 15960, 8222, 13542},
                        {12324, 20334, 10475, 17253}
                },
                // Age 40
                {
                        {4435, 7318, 3770, 6209},
                        {6023, 9938, 5119, 8432},
                        {8338, 13757, 7087, 11673},
                        {11974, 19758, 10178, 16764},
                        {15256, 25173, 12968, 21359}
                }
        };

        String[][] classes = {{"M", "N"}, {"M", "Y"}, {"F", "N"}, {"F", "Y"}};
        for (int ai = 0; ai < ages.length; ai++) {
            for (int si = 0; si < sas.length; si++) {
                for (int ci = 0; ci < classes.length; ci++) {
                    String g = classes[ci][0];
                    boolean s = "Y".equals(classes[ci][1]);
                    var res = service.calculateQuote(baseReq(ages[ai], g, s, sas[si]));
                    assertEquals(
                            BigDecimal.valueOf(expected[ai][si][ci]),
                            res.netBaseAnnualPremium(),
                            "Mismatch for Age=" + ages[ai] + ", SA=" + sas[si] + ", class=" + g + (s ? "S" : "NS")
                    );
                }
            }
        }
    }

    @Test
    void section11_rejectsEligibilityViolationsBeforeRating() {
        // Age 41 with 20-year term (maturity 61 > 60)
        var ex41 = assertThrows(CalculationDomainException.class, () -> service.calculateQuote(baseReq(41, "M", false, 1_000_000)));
        assertEquals("ELIGIBILITY_FAILED", ex41.getCode());

        // Age 17 (< 18)
        var ex17 = assertThrows(CalculationDomainException.class, () -> service.calculateQuote(baseReq(17, "M", false, 1_000_000)));
        assertEquals("ELIGIBILITY_FAILED", ex17.getCode());

        // SA 25 lakh (> 24 lakh)
        var exSa = assertThrows(CalculationDomainException.class, () -> service.calculateQuote(baseReq(30, "M", false, 2_500_000)));
        assertEquals("ELIGIBILITY_FAILED", exSa.getCode());

        // Invalid SA increments (525k, 699,999, 750k, 999,999, 1,499,999, 1,999,999)
        for (long badSa : new long[]{525_000, 699_999, 750_000, 999_999, 1_499_999, 1_999_999}) {
            var exInc = assertThrows(CalculationDomainException.class, () -> service.calculateQuote(baseReq(30, "M", false, badSa)));
            assertEquals("ELIGIBILITY_FAILED", exInc.getCode(), "Expected ELIGIBILITY_FAILED for SA=" + badSa);
        }

        // Limited 15-pay with term below 20
        var lim15Req = new JeevanRakshaDtos.QuoteRequest(
                "LIC-894", LocalDate.of(2026, 12, 17), "LIC-894-PROTO-V1",
                30, "M", false, "STANDARD", BigDecimal.valueOf(1_000_000),
                15, "LIMITED_15", "ANNUAL", "DIRECT", "LEVEL_TERM", "IN_FORCE",
                null, 1, null, null, null, null, false
        );
        var exLim15 = assertThrows(CalculationDomainException.class, () -> service.calculateQuote(lim15Req));
        assertEquals("ELIGIBILITY_FAILED", exLim15.getCode());
    }

    @Test
    void section4And11_returnsRateNotConfiguredForUnsupportedAgesTermsPptsAndRejectsOverlaps() {
        // Unsupported age (22) -> RATE_NOT_CONFIGURED (no silent interpolation)
        var exAge = assertThrows(CalculationDomainException.class, () -> service.calculateQuote(baseReq(22, "M", false, 1_000_000)));
        assertEquals("RATE_NOT_CONFIGURED", exAge.getCode());

        // Unsupported term (15 at age 45, eligible maturity 60, but term=15 rate not configured)
        var term15Req = new JeevanRakshaDtos.QuoteRequest(
                "LIC-894", LocalDate.of(2026, 12, 17), "LIC-894-PROTO-V1",
                45, "M", false, "STANDARD", BigDecimal.valueOf(1_000_000),
                15, "REGULAR", "ANNUAL", "DIRECT", "LEVEL_TERM", "IN_FORCE",
                null, 1, null, null, null, null, false
        );
        var exTerm = assertThrows(CalculationDomainException.class, () -> service.calculateQuote(term15Req));
        assertEquals("RATE_NOT_CONFIGURED", exTerm.getCode());

        // Unconfigured PPT (LIMITED_10, term 20) -> RATE_NOT_CONFIGURED
        var lim10Req = new JeevanRakshaDtos.QuoteRequest(
                "LIC-894", LocalDate.of(2026, 12, 17), "LIC-894-PROTO-V1",
                30, "M", false, "STANDARD", BigDecimal.valueOf(1_000_000),
                20, "LIMITED_10", "ANNUAL", "DIRECT", "LEVEL_TERM", "IN_FORCE",
                null, 1, null, null, null, null, false
        );
        var exPpt = assertThrows(CalculationDomainException.class, () -> service.calculateQuote(lim10Req));
        assertEquals("RATE_NOT_CONFIGURED", exPpt.getCode());

        // Overlapping effective-date rate records must be rejected
        var r1 = new JeevanRakshaDtos.RateTableEntry(
                "V1", "LIC-894", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 31),
                30, "M", false, 20, "REGULAR", new BigDecimal("5.460"), new BigDecimal("5.460"), "TEST"
        );
        var r2 = new JeevanRakshaDtos.RateTableEntry(
                "V1", "LIC-894", LocalDate.of(2026, 6, 1), LocalDate.of(2027, 12, 31),
                30, "M", false, 20, "REGULAR", new BigDecimal("5.500"), new BigDecimal("5.500"), "TEST"
        );
        var exOverlap = assertThrows(
                CalculationDomainException.class,
                () -> JeevanRakshaCalculationService.validateNoOverlappingRatePeriods(List.of(r1, r2))
        );
        assertEquals("OVERLAPPING_RATE_PERIOD", exOverlap.getCode());
    }

    @Test
    void section5And11_rebateBoundariesRegularLimitedAndSinglePay() {
        LocalDate d = LocalDate.of(2026, 12, 17);
        // Regular/Limited Age 18-30: 0 / 5 / 10 / 15 / 18%
        assertEquals(new BigDecimal("0"), service.resolveRebatePct("REGULAR", 30, new BigDecimal("699999"), d));
        assertEquals(new BigDecimal("5"), service.resolveRebatePct("REGULAR", 30, new BigDecimal("700000"), d));
        assertEquals(new BigDecimal("5"), service.resolveRebatePct("REGULAR", 30, new BigDecimal("999999"), d));
        assertEquals(new BigDecimal("10"), service.resolveRebatePct("REGULAR", 30, new BigDecimal("1000000"), d));
        assertEquals(new BigDecimal("10"), service.resolveRebatePct("REGULAR", 30, new BigDecimal("1499999"), d));
        assertEquals(new BigDecimal("15"), service.resolveRebatePct("REGULAR", 30, new BigDecimal("1500000"), d));
        assertEquals(new BigDecimal("15"), service.resolveRebatePct("REGULAR", 30, new BigDecimal("1999999"), d));
        assertEquals(new BigDecimal("18"), service.resolveRebatePct("REGULAR", 30, new BigDecimal("2000000"), d));

        // Single Pay Age 18-30: 0 / 4 / 9 / 14 / 17% & Age 31-45: 0 / 2 / 5 / 8 / 11%
        assertEquals(new BigDecimal("0"), service.resolveRebatePct("SINGLE", 25, new BigDecimal("650000"), d));
        assertEquals(new BigDecimal("4"), service.resolveRebatePct("SINGLE", 25, new BigDecimal("700000"), d));
        assertEquals(new BigDecimal("9"), service.resolveRebatePct("SINGLE", 25, new BigDecimal("1000000"), d));
        assertEquals(new BigDecimal("14"), service.resolveRebatePct("SINGLE", 25, new BigDecimal("1500000"), d));
        assertEquals(new BigDecimal("17"), service.resolveRebatePct("SINGLE", 25, new BigDecimal("2000000"), d));

        assertEquals(new BigDecimal("0"), service.resolveRebatePct("SINGLE", 35, new BigDecimal("650000"), d));
        assertEquals(new BigDecimal("2"), service.resolveRebatePct("SINGLE", 35, new BigDecimal("700000"), d));
        assertEquals(new BigDecimal("5"), service.resolveRebatePct("SINGLE", 35, new BigDecimal("1000000"), d));
        assertEquals(new BigDecimal("8"), service.resolveRebatePct("SINGLE", 35, new BigDecimal("1500000"), d));
        assertEquals(new BigDecimal("11"), service.resolveRebatePct("SINGLE", 35, new BigDecimal("2000000"), d));
    }

    @Test
    void section7And11_deathBenefitsSinglePayLapseGraceMinInstalmentAndRiderExclusions() {
        // Single-pay death benefit = max(Basic SA, 1.25 x Single Premium)
        var sp = service.calculateBenefit(new JeevanRakshaDtos.BenefitRequest(
                new BigDecimal("500000"), "SINGLE", null, new BigDecimal("450000"), null, null, "IN_FORCE"
        ));
        assertEquals(new BigDecimal("562500.00"), sp.deathBenefitPayable());
        assertEquals(BigDecimal.ZERO, sp.maturityBenefit());

        // Death after multiple premium payments where 105% of paid premiums exceeds Basic SA
        var multiPaid = service.calculateBenefit(new JeevanRakshaDtos.BenefitRequest(
                new BigDecimal("500000"), "REGULAR", new BigDecimal("40000"), null, new BigDecimal("520000"), 13, "IN_FORCE"
        ));
        assertEquals(new BigDecimal("546000.00"), multiPaid.deathBenefitPayable());

        // Grace period admissible vs Lapsed policy rejected (0 death benefit)
        var grace = service.calculateBenefit(new JeevanRakshaDtos.BenefitRequest(
                new BigDecimal("1000000"), "REGULAR", new BigDecimal("4914"), null, new BigDecimal("14742"), 3, "GRACE_PERIOD"
        ));
        assertTrue(grace.claimAdmissible());
        assertEquals(new BigDecimal("1000000.00"), grace.deathBenefitPayable());

        var lapsed = service.calculateBenefit(new JeevanRakshaDtos.BenefitRequest(
                new BigDecimal("1000000"), "REGULAR", new BigDecimal("4914"), null, new BigDecimal("14742"), 3, "LAPSED"
        ));
        assertFalse(lapsed.claimAdmissible());
        assertEquals(BigDecimal.ZERO, lapsed.deathBenefitPayable());

        // Minimum instalment < 2,000 flagged (Age 20 FNS SA 5L = INR 1,946) & rejected in strict mode
        var fns20 = service.calculateQuote(baseReq(20, "F", false, 500_000));
        assertEquals(new BigDecimal("1946"), fns20.instalmentPremium());
        assertFalse(fns20.minimumInstalmentMet());

        var strictReq = new JeevanRakshaDtos.QuoteRequest(
                "LIC-894", LocalDate.of(2026, 12, 17), "LIC-894-PROTO-V1",
                20, "F", false, "STANDARD", BigDecimal.valueOf(500_000),
                20, "REGULAR", "ANNUAL", "DIRECT", "LEVEL_TERM", "IN_FORCE",
                null, 1, null, null, null, null, true
        );
        var exMin = assertThrows(CalculationDomainException.class, () -> service.calculateQuote(strictReq));
        assertEquals("MINIMUM_INSTALMENT_BREACH", exMin.getCode());

        // Annualized premium excludes rider, underwriting extra, and modal loading
        var withExtras = new JeevanRakshaDtos.QuoteRequest(
                "LIC-894", LocalDate.of(2026, 12, 17), "LIC-894-PROTO-V1",
                30, "M", false, "RATED", BigDecimal.valueOf(1_000_000),
                20, "REGULAR", "HALF_YEARLY", "DIRECT", "LEVEL_TERM", "IN_FORCE",
                null, 1, null, new BigDecimal("25"), new BigDecimal("2"), new BigDecimal("500"), false
        );
        var extraRes = service.calculateQuote(withExtras);
        assertEquals(new BigDecimal("4914"), extraRes.annualizedPremium());
        assertTrue(extraRes.instalmentPremium().multiply(BigDecimal.valueOf(2)).compareTo(extraRes.annualizedPremium()) > 0);
    }

    @Test
    void restEndpointsExposeGenericQuoteAuditRulesAndMultiProductDispatch() throws Exception {
        // 1. Generic POST /api/v1/quotes/calculate for LIC-894
        String quoteBody = """
                {
                  "productCode": "LIC-894",
                  "age": 30,
                  "gender": "M",
                  "smoker": false,
                  "sumAssured": 1000000,
                  "policyTerm": 20,
                  "ppt": "REGULAR",
                  "paymentMode": "ANNUAL"
                }
                """;
        var mvcRes = mockMvc.perform(post("/api/v1/quotes/calculate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(quoteBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.illustrative").value(true))
                .andExpect(jsonPath("$.productCode").value("LIC-894"))
                .andExpect(jsonPath("$.netBaseAnnualPremium").value(4914))
                .andExpect(jsonPath("$.scheduledPremiumTotal").value(98280))
                .andExpect(jsonPath("$.maturityBenefit").value(0))
                .andReturn();

        String quoteId = com.fasterxml.jackson.databind.json.JsonMapper.builder().build()
                .readTree(mvcRes.getResponse().getContentAsString()).get("quoteId").asText();

        mockMvc.perform(get("/api/v1/quotes/audit/" + quoteId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.quoteId").value(quoteId))
                .andExpect(jsonPath("$.productCode").value("LIC-894"));

        // 2. Same generic POST /api/v1/quotes/calculate works for AVIVA-LSP purely from static JSON
        String avivaBody = """
                {
                  "productCode": "AVIVA-LSP",
                  "age": 30,
                  "gender": "M",
                  "smoker": false,
                  "sumAssured": 10000000,
                  "policyTerm": 20,
                  "ppt": "REGULAR",
                  "paymentMode": "ANNUAL"
                }
                """;
        mockMvc.perform(post("/api/v1/quotes/calculate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(avivaBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productCode").value("AVIVA-LSP"))
                .andExpect(jsonPath("$.uin").value("122N136V01"))
                .andExpect(jsonPath("$.netBaseAnnualPremium").value(20200));

        // 3. Generic GET /api/v1/products/{productCode}/rules works for any productCode or UIN
        mockMvc.perform(get("/api/v1/products/LIC-894/rules"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productRule.uin").value("512N368V01"))
                .andExpect(jsonPath("$.lookupStrategy").value("EXACT_MATRIX"))
                .andExpect(jsonPath("$.rateTable.length()").value(20));

        mockMvc.perform(get("/api/v1/products/LIC-BJ/rules"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productRule.uin").value("512N339V01"))
                .andExpect(jsonPath("$.lookupStrategy").value("AGE_BAND"));

        // Missing rate key returns HTTP 422 RATE_NOT_CONFIGURED via generic REST endpoint
        String unconfiguredAgeBody = """
                {
                  "productCode": "LIC-894",
                  "age": 22,
                  "gender": "M",
                  "smoker": false,
                  "sumAssured": 1000000,
                  "policyTerm": 20,
                  "ppt": "REGULAR",
                  "paymentMode": "ANNUAL"
                }
                """;
        mockMvc.perform(post("/api/v1/quotes/calculate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(unconfiguredAgeBody))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("RATE_NOT_CONFIGURED"));

        // Generic /api/v1/benefits/calculate supports LIC-894
        String benefitBody = """
                {
                  "productCode": "512N368V01",
                  "parameters": {
                    "sumAssured": 1000000,
                    "ppt": "REGULAR",
                    "annualizedPremium": 4914,
                    "completedYearsPaid": 1,
                    "policyStatus": "IN_FORCE"
                  }
                }
                """;
        mockMvc.perform(post("/api/v1/benefits/calculate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(benefitBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productCode").value("LIC-894"))
                .andExpect(jsonPath("$.result.deathBenefitPayable").value(1000000.0))
                .andExpect(jsonPath("$.result.maturityBenefit").value(0));

        // Generic /api/v1/premium/calculate routes LIC-894 through the exact Plan 894 prototype engine
        String premBody = """
                {
                  "product_code": "LIC-894",
                  "age": 30,
                  "gender": "M",
                  "smoker": false,
                  "sum_assured": 1000000,
                  "policy_term": 20,
                  "ppt": "REGULAR",
                  "mode": "YEARLY",
                  "medical_loading_pct": 0,
                  "annual_income": 1000000,
                  "existing_premiums": 0
                }
                """;
        mockMvc.perform(post("/api/v1/premium/calculate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(premBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.product_code").value("LIC-894"))
                .andExpect(jsonPath("$.base_premium").value(5460))
                .andExpect(jsonPath("$.rebate_pct").value(10.0))
                .andExpect(jsonPath("$.net_annual_premium").value(4914));
    }
}
