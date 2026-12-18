// Premium calculation for POS Aviva Dhan Suraksha (AVIVA-DS, UIN 122N132V01).
// Inputs:  gender 'M'|'F', age, smoker, sumAssured, policyTerm, ppt, medicalLoadingPct
// Helpers: money(x) rounds to 2 decimals; reject(code, message) stops with an error
// Chain:   base -> high-SA rebate -> premium-term factor -> medical loading -> modal loading -> GST

def rateLabel = 'Illustrative rates – not actual tariff'
def gstPct = 18

// Annual premium per 1,000 sum assured, by gender, smoker (Y/N) and age band
def rates = [
    M: [
        N: ['18-25': 70.45, '26-30': 75, '31-35': 78.5, '36-40': 82, '41-45': 85.5, '46-50': 89, '51-55': 92.5, '56-60': 96, '61-65': 99.5, '66-70': 103, '71-80': 108.25],
        Y: ['18-25': 70.45, '26-30': 75, '31-35': 78.5, '36-40': 82, '41-45': 85.5, '46-50': 89, '51-55': 92.5, '56-60': 96, '61-65': 99.5, '66-70': 103, '71-80': 108.25],
    ],
    F: [
        N: ['18-25': 68.34, '26-30': 72.75, '31-35': 76.15, '36-40': 79.54, '41-45': 82.94, '46-50': 86.33, '51-55': 89.73, '56-60': 93.12, '61-65': 96.52, '66-70': 99.91, '71-80': 105],
        Y: ['18-25': 68.34, '26-30': 72.75, '31-35': 76.15, '36-40': 79.54, '41-45': 82.94, '46-50': 86.33, '51-55': 89.73, '56-60': 93.12, '61-65': 96.52, '66-70': 99.91, '71-80': 105],
    ],
]

def bands = [[18, 25], [26, 30], [31, 35], [36, 40], [41, 45], [46, 50], [51, 55], [56, 60], [61, 65], [66, 70], [71, 80]]
def band = bands.find { b -> age >= b[0] && age <= b[1] }
if (!band) reject('NO_RATE_BAND', "No illustrative rate band for age ${age}.")
def ageBand = "${band[0]}-${band[1]}"
def smokeKey = 'N'   // no separate smoker rates for this product
def rate = rates[gender][smokeKey][ageBand]
if (rate == null) reject('NO_RATE', "No illustrative rate for AVIVA-DS / ${gender} / ${ageBand}.")

def base = rate * sumAssured / 1000

double rebatePct = 0   // no high sum-assured rebate
def rebate = base * rebatePct / 100
def afterRebate = base - rebate

// Premium payment term factor
def pptFactors = [LIMITED_10: 1.22]
double pptFactor = pptFactors[ppt] ?: 1
def pptAdjustment = afterRebate * (pptFactor - 1.0d)
def adjusted = afterRebate + pptAdjustment

def medicalLoading = adjusted * medicalLoadingPct / 100
def netAnnual = adjusted + medicalLoading

// Extra loading for each payment mode offered
def modalLoading = [YEARLY: 0]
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
