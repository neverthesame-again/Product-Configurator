package com.covernova.calculation;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class CalculationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void healthEndpointReturnsSupportedProductCodes() throws Exception {
        mockMvc.perform(get("/api/v1/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.contextPath").value("/bancs-calc"))
                .andExpect(jsonPath("$.supportedProductCodes", org.hamcrest.Matchers.hasItems("LIC-JA", "LIC-BJ", "AVIVA-LSP", "AVIVA-DS", "LIC-894")));
    }

    @Test
    void genericBenefitEndpointRoutesByProductCode() throws Exception {
        String jaPayload = """
                {
                  "productCode": "LIC-JA",
                  "parameters": {
                    "idb": 2000,
                    "policyYear": 4,
                    "ncbCycles": 1,
                    "stayDays": 4,
                    "icuDays": 2,
                    "day1InIcu": true,
                    "surgeryCategory": 1,
                    "osbDays": 5
                  }
                }
                """;
        mockMvc.perform(post("/api/v1/benefits/calculate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jaPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productCode").value("LIC-JA"))
                .andExpect(jsonPath("$.uin").value("512N266V03"))
                .andExpect(jsonPath("$.result.adb").value(2400.0))
                .andExpect(jsonPath("$.result.day1DeductedFrom").value("ICU"))
                .andExpect(jsonPath("$.result.hcbPayout").value(9600.0));

        String dsPayload = """
                {
                  "productCode": "AVIVA-DS",
                  "parameters": {
                    "annualPremium": 50000,
                    "entryAge": 28,
                    "surrenderYear": 11,
                    "ppt": 10
                  }
                }
                """;
        mockMvc.perform(post("/api/v1/benefits/calculate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(dsPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productCode").value("AVIVA-DS"))
                .andExpect(jsonPath("$.result.totalGuaranteedPayout").value(737500.0))
                .andExpect(jsonPath("$.result.gsvValue").value(500000.0));
    }

    @Test
    void genericBenefitEndpointRejectsUnknownProductCode() throws Exception {
        String badPayload = """
                {
                  "productCode": "UNKNOWN-999",
                  "parameters": {}
                }
                """;
        mockMvc.perform(post("/api/v1/benefits/calculate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(badPayload))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("RULE_VIOLATION"));
    }

    @Test
    void genericPremiumEndpointComputesStatutoryGst() throws Exception {
        String payload = """
                {
                  "product_code": "LIC-BJ",
                  "age": 30,
                  "gender": "M",
                  "smoker": false,
                  "sum_assured": 1000000,
                  "policy_term": 15,
                  "ppt": "LIMITED_TERM_MINUS_5",
                  "mode": "QUARTERLY",
                  "medical_loading_pct": 0,
                  "annual_income": 1000000,
                  "existing_premiums": 0
                }
                """;
        mockMvc.perform(post("/api/v1/premium/calculate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.product_code").value("LIC-BJ"))
                .andExpect(jsonPath("$.gst_pct").value(4.5))
                .andExpect(jsonPath("$.renewal_gst_pct").value(2.25))
                .andExpect(jsonPath("$.ppt_years").value(10));
    }
}
