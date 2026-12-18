package com.covernova.calculation;

import com.covernova.calculation.dto.*;
import com.covernova.calculation.service.*;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class CalculationServicesTest {

    private final JeevanArogyaCalculationService jeevanArogya = new JeevanArogyaCalculationService();
    private final BimaJyotiCalculationService bimaJyoti = new BimaJyotiCalculationService();
    private final AvivaLifeShieldCalculationService avivaShield = new AvivaLifeShieldCalculationService();
    private final DhanSurakshaCalculationService dhanSuraksha = new DhanSurakshaCalculationService();
    private final PremiumCalculationService premium = new PremiumCalculationService();

    @Test
    void jeevanArogya_day1InIcu_deductedFromIcuForStayUnder7Days() {
        // Policy Year 4, IDB 2000, 1 claim-free cycle -> Auto Step-Up +15% (300) + NCB +5% (100) = ADB 2400
        // Stay 4 days (< 7 days): 2 ICU + 2 Ward, Day 1 admitted to ICU -> Day 1 deducted from ICU -> 1 ICU + 2 Ward
        var res = jeevanArogya.calculate(new JeevanArogyaDtos.Request(2000, 4, 1, 4, 2, true, 1, 5));

        assertEquals(2400.0, res.adb());
        assertTrue(res.day1Excluded());
        assertEquals("ICU", res.day1DeductedFrom());
        assertEquals(1, res.payableIcuDays());
        assertEquals(2, res.payableWardDays());
        // HCB = 2 * 2400 + 1 * 4800 = 9600
        assertEquals(9600.0, res.hcbPayout());
        // MSB Cat 1 = 100 * 2400 = 240,000 + 1,000 ambulance
        assertEquals(240000.0, res.msbPayout());
        assertEquals(1000.0, res.ambulanceBenefit());
        assertEquals(120000.0, res.quickCashAdvance());
        assertTrue(res.premiumWaiverEligible());
        // Day Care = 5 * 2400 = 12,000
        assertEquals(12000.0, res.dayCarePayout());
        // OSB = 5 days * 2 * 2400 = 24,000
        assertEquals(24000.0, res.osbPayout());
    }

    @Test
    void jeevanArogya_stay7DaysOrMore_includesDay1AndEnforcesYr1Caps() {
        var res = jeevanArogya.calculate(new JeevanArogyaDtos.Request(2000, 1, 0, 35, 20, false, 3, 20));
        // Year 1 caps: max 30 total stay days, max 15 ICU days, max 15 OSB days
        assertEquals(2000.0, res.adb());
        assertFalse(res.day1Excluded());
        assertEquals(30, res.stayDaysCapped());
        assertEquals(15, res.payableIcuDays());
        assertEquals(15, res.payableWardDays());
        assertEquals(15, res.payableOsbDays());
        assertEquals(0.0, res.ambulanceBenefit());
        assertFalse(res.premiumWaiverEligible());
        assertEquals(80000.0, res.msbPayout()); // 40% of 200,000
    }

    @Test
    void bimaJyoti_termAwareAnnexure4GsvAndSettlementFloor() {
        // BSA 1,00,000, Term 15 (PPT 10), 15-yr Yearly Settlement -> instalment < ₹50,000 floor!
        var smallRes = bimaJyoti.calculate(new BimaJyotiDtos.Request(100_000, 15, 15, "YEARLY", null, 14));
        assertEquals(10, smallRes.ppt());
        assertEquals(5000.0, smallRes.annualGa());
        assertEquals(75000.0, smallRes.totalGa());
        assertEquals(175000.0, smallRes.maturityTotal());
        assertFalse(smallRes.meetsMinimumFloor());
        assertTrue(smallRes.fallbackToLumpSum());
        // Exact Annexure-4 Term 15 Year 14 factors (Page 17): Premium GSV = 90.0%, GA GSV = 30.0%
        assertEquals(90.0, smallRes.selectedPremiumGsvPct());
        assertEquals(30.0, smallRes.selectedGaGsvPct());

        // Compare Term 20 Year 14 factors (Page 17): Premium GSV = 67.5%, GA GSV = 20.85%
        var term20 = bimaJyoti.calculate(new BimaJyotiDtos.Request(1_000_000, 20, 10, "YEARLY", null, 14));
        assertEquals(15, term20.ppt());
        assertEquals(67.5, term20.selectedPremiumGsvPct());
        assertEquals(20.85, term20.selectedGaGsvPct());
        assertTrue(term20.meetsMinimumFloor());
        assertFalse(term20.fallbackToLumpSum());
        assertTrue(term20.maxDeathPayout() >= term20.statutory105PctFloor());
    }

    @Test
    void avivaLifeShield_increasing5050AndEarlyExit() {
        // Base 1 Cr, Increasing SA, Claim Year 12 -> +20% (steps = (12-1)/5 = 2) -> 1.2 Cr
        var res = avivaShield.calculate(new AvivaLifeShieldDtos.Request(
                10_000_000, "5050", "increasing", "limited", 12, 30, true, true, 300_000.0
        ));
        assertEquals(12_000_000.0, res.effectiveSa());
        assertEquals(6_000_000.0, res.immediateLumpSum());
        assertEquals(60_000.0, res.monthlyIncome());
        assertEquals(13_200_000.0, res.totalDeathBenefit()); // 110% of 1.2 Cr
        assertEquals(5_000_000.0, res.adbCover()); // capped at ₹50L
        assertEquals(10_000_000.0, res.ptdWaiverCap()); // capped at ₹1Cr
        assertEquals(60, res.earlyExitFactorPct());
        // Early Exit = 0.60 * (300,000 * 216 / 360) = 108,000
        assertEquals(108_000.0, res.estimatedEarlyExitValue());
    }

    @Test
    void dhanSuraksha_exactMaturityGtbGsvAndPaidUp() {
        // AP 50,000, Age 28 -> GTB 25% (12,500), 5x(75,000) + 350,000 + 12,500 = 737,500
        var res = dhanSuraksha.calculate(new DhanSurakshaDtos.Request(50_000, 28, 11, null, 10));
        assertEquals("122N132V01", res.uin());
        assertEquals("YEARLY", res.allowedPremiumMode());
        assertEquals(75_000.0, res.annualInstalment());
        assertEquals(350_000.0, res.finalLumpSum());
        assertEquals(25.0, res.gtbPct());
        assertEquals(12_500.0, res.gtbAmount());
        assertEquals(737_500.0, res.totalGuaranteedPayout());
        // Year 11 GSV = 100% of 10 paid annual premiums = 500,000
        assertEquals(100.0, res.gsvPct());
        assertEquals(500_000.0, res.gsvValue());
        // Lapse return: 1 paid -> 30% (15,000), 2 paid -> 60% of 100,000 (60,000)
        assertEquals(15_000.0, res.lapseReturn1Paid());
        assertEquals(60_000.0, res.lapseReturn2Paid());
    }

    @Test
    void premiumService_enforcesStatutoryGstAndProductModes() {
        // LIC-BJ Savings: 4.5% Yr1 GST, 2.25% Renewal GST, PPT = Term - 5 = 10, supports QUARTERLY
        var bj = premium.calculate(new PremiumDtos.Request(
                "LIC-BJ", 30, "M", false, 1_000_000, 15, "REGULAR", "QUARTERLY", 0, 1_000_000.0, 0.0
        ));
        assertEquals(4.5, bj.gstPct());
        assertEquals(2.25, bj.renewalGstPct());
        assertEquals(10, bj.pptYears());
        assertEquals("QUARTERLY", bj.mode());
        assertEquals(4, bj.instalmentsPerYear());

        // AVIVA-DS Savings: Strictly YEARLY even if HALF_YEARLY requested, 4.5% Yr1 GST
        var ds = premium.calculate(new PremiumDtos.Request(
                "AVIVA-DS", 30, "M", false, 500_000, 11, "LIMITED_10", "HALF_YEARLY", 0, 1_000_000.0, 0.0
        ));
        assertEquals("YEARLY", ds.mode());
        assertEquals(4.5, ds.gstPct());
        assertEquals(1, ds.modes().size());

        // AVIVA-LSP Pure Term: 18% GST, supports MONTHLY
        var lsp = premium.calculate(new PremiumDtos.Request(
                "AVIVA-LSP", 30, "M", false, 10_000_000, 30, "REGULAR", "MONTHLY", 0, 1_500_000.0, 0.0
        ));
        assertEquals(18.0, lsp.gstPct());
        assertEquals("MONTHLY", lsp.mode());
        assertEquals(12, lsp.instalmentsPerYear());
    }
}
