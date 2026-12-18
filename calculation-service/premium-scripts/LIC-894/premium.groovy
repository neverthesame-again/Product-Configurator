// Premium calculation for LIC's Jeevan Raksha (LIC-894, UIN 512N368V01).
// Inputs:  gender 'M'|'F', age, smoker, sumAssured, policyTerm, ppt, medicalLoadingPct
// Helpers: money(x) rounds to 2 decimals; reject(code, message) stops with an error
// Chain:   base -> high-SA rebate -> premium-term factor -> medical loading -> modal loading -> GST

def rateLabel = 'Illustrative rates – not actual tariff'
def gstPct = 18

// Annual premium per 1,000 sum assured, by gender, smoker (Y/N) and age band
def rates = [
    M: [
        N: ['18-25': 1.49, '26-30': 2.27, '31-35': 3.14, '36-40': 4.35, '41-45': 6.02, '46-50': 8.33, '51-55': 11.53, '56-60': 15.96, '61-65': 22.09, '66-70': 30.57, '71-80': 49.78],
        Y: ['18-25': 2.53, '26-30': 3.86, '31-35': 5.34, '36-40': 7.39, '41-45': 10.23, '46-50': 14.16, '51-55': 19.6, '56-60': 27.13, '61-65': 37.55, '66-70': 51.97, '71-80': 84.63],
    ],
    F: [
        N: ['18-25': 1.27, '26-30': 1.93, '31-35': 2.67, '36-40': 3.7, '41-45': 5.12, '46-50': 7.08, '51-55': 9.8, '56-60': 13.57, '61-65': 18.78, '66-70': 25.99, '71-80': 42.31],
        Y: ['18-25': 2.15, '26-30': 3.28, '31-35': 4.54, '36-40': 6.29, '41-45': 8.7, '46-50': 12.04, '51-55': 16.66, '56-60': 23.06, '61-65': 31.92, '66-70': 44.18, '71-80': 71.93],
    ],
]

def bands = [[18, 25], [26, 30], [31, 35], [36, 40], [41, 45], [46, 50], [51, 55], [56, 60], [61, 65], [66, 70], [71, 80]]
def band = bands.find { b -> age >= b[0] && age <= b[1] }
if (!band) reject('NO_RATE_BAND', "No illustrative rate band for age ${age}.")
def ageBand = "${band[0]}-${band[1]}"
def smokeKey = smoker ? 'Y' : 'N'
def rate = rates[gender][smokeKey][ageBand]
if (rate == null) reject('NO_RATE', "No illustrative rate for LIC-894 / ${gender} / ${ageBand}.")

def base = rate * sumAssured / 1000

// High sum-assured rebate (%): rows by age group, columns by sum-assured band
def saFloors = [0, 700000, 1000000, 1500000, 2000000]
def rebateTable = [
    [minAge: 18, maxAge: 30, pct: [0, 5, 10, 15, 18]],
    [minAge: 31, maxAge: 45, pct: [0, 3, 6, 10, 14]],
]
def group = rebateTable.find { g -> age >= g.minAge && age <= g.maxAge }
double rebatePct = !group ? 0 : (sumAssured >= saFloors[4] ? group.pct[4] : sumAssured >= saFloors[3] ? group.pct[3] : sumAssured >= saFloors[2] ? group.pct[2] : sumAssured >= saFloors[1] ? group.pct[1] : sumAssured >= saFloors[0] ? group.pct[0] : 0)
def rebate = base * rebatePct / 100
def afterRebate = base - rebate

// Premium payment term factor
def pptFactors = [REGULAR: 1, LIMITED_15: 1.12, LIMITED_10: 1.22]
double pptFactor = ppt == 'SINGLE' ? 0.78d * policyTerm : (pptFactors[ppt] ?: 1)
def pptAdjustment = afterRebate * (pptFactor - 1.0d)
def adjusted = afterRebate + pptAdjustment

def medicalLoading = adjusted * medicalLoadingPct / 100
def netAnnual = adjusted + medicalLoading

// Extra loading for each payment mode offered
def modalLoading = [YEARLY: 0, HALF_YEARLY: 0.02]
if (ppt == 'SINGLE') modalLoading = [YEARLY: 0]
def instalmentsPerYear = [YEARLY: 1, HALF_YEARLY: 2]   // other modes are billed as one instalment

def modes = modalLoading.collectEntries { mode, loading ->
    def count = instalmentsPerYear[mode] ?: 1
    def instalment = netAnnual * (1.0d + loading) / count
    def gst = instalment * gstPct / 100
    [mode, [
        modal_loading_pct      : money(loading * 100),
        modal_loading_amount   : money(netAnnual * money(loading * 100) / 100),
        instalments_per_year   : count,
        instalment_pre_gst     : money(instalment),
        gst_amount             : money(gst),
        total_instalment       : money(instalment + gst),
        annual_premium_with_gst: money((instalment + gst) * count),
    ]]
}

return [
    rate_label             : rateLabel,
    age_band               : ageBand,
    rate_per_1000_sa       : rate,
    base_premium           : money(base),
    rebate_pct             : rebatePct,
    rebate_amount          : money(rebate),
    ppt_factor             : Math.round(pptFactor * 10000) / 10000,
    ppt_adjustment         : money(pptAdjustment),
    medical_loading_pct    : medicalLoadingPct,
    medical_loading_amount : money(medicalLoading),
    net_annual_premium     : money(netAnnual),
    gst_pct                : gstPct,
    modes                  : modes,
]
