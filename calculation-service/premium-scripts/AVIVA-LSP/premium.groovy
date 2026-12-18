// Premium calculation for Aviva Life Shield Premium (AVIVA-LSP, UIN 122N136V01).
// Inputs:  gender 'M'|'F', age, smoker, sumAssured, policyTerm, ppt, medicalLoadingPct
// Helpers: money(x) rounds to 2 decimals; reject(code, message) stops with an error
// Chain:   base -> high-SA rebate -> premium-term factor -> medical loading -> modal loading -> GST

def rateLabel = 'Illustrative rates – not actual tariff'
def gstPct = 18

// Annual premium per 1,000 sum assured, by gender, smoker (Y/N) and age band
def rates = [
    M: [
        N: ['18-25': 1.32, '26-30': 2.02, '31-35': 2.79, '36-40': 3.87, '41-45': 5.35, '46-50': 7.41, '51-55': 10.25, '56-60': 14.19, '61-65': 19.64, '66-70': 27.18, '71-80': 44.25],
        Y: ['18-25': 2.32, '26-30': 3.53, '31-35': 4.89, '36-40': 6.77, '41-45': 9.36, '46-50': 12.96, '51-55': 17.94, '56-60': 24.83, '61-65': 34.36, '66-70': 47.56, '71-80': 77.43],
    ],
    F: [
        N: ['18-25': 1.12, '26-30': 1.72, '31-35': 2.37, '36-40': 3.29, '41-45': 4.55, '46-50': 6.3, '51-55': 8.71, '56-60': 12.06, '61-65': 16.69, '66-70': 23.1, '71-80': 37.61],
        Y: ['18-25': 1.97, '26-30': 3, '31-35': 4.16, '36-40': 5.75, '41-45': 7.96, '46-50': 11.02, '51-55': 15.25, '56-60': 21.1, '61-65': 29.21, '66-70': 40.42, '71-80': 65.82],
    ],
]

def bands = [[18, 25], [26, 30], [31, 35], [36, 40], [41, 45], [46, 50], [51, 55], [56, 60], [61, 65], [66, 70], [71, 80]]
def band = bands.find { b -> age >= b[0] && age <= b[1] }
if (!band) reject('NO_RATE_BAND', "No illustrative rate band for age ${age}.")
def ageBand = "${band[0]}-${band[1]}"
def smokeKey = smoker ? 'Y' : 'N'
def rate = rates[gender][smokeKey][ageBand]
if (rate == null) reject('NO_RATE', "No illustrative rate for AVIVA-LSP / ${gender} / ${ageBand}.")

def base = rate * sumAssured / 1000

double rebatePct = 0   // no high sum-assured rebate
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
def modalLoading = [YEARLY: 0, HALF_YEARLY: 0.02, MONTHLY: 0.04]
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
