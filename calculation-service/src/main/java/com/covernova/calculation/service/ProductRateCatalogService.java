package com.covernova.calculation.service;

import com.covernova.calculation.dto.JeevanRakshaDtos;
import com.covernova.calculation.exception.CalculationDomainException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.*;

/**
 * Single source of truth loading static JSON configuration for ALL insurance products:
 * - config/product_rules.json
 * - config/rate_tables.json
 * - config/rebate_tables.json
 *
 * Supports optional external directory override via environment variable CALC_CONFIG_DIR
 * so actuarial JSON files can be updated without recompiling.
 */
@Service
public class ProductRateCatalogService {

    public record ProductRuleConfig(
            String productCode,
            String planNumber,
            String productName,
            String uin,
            String category,
            String ratingBasisStatus,
            LocalDate effectiveFrom,
            LocalDate effectiveTo,
            int ageMin,
            int ageMax,
            int maturityMin,
            int maturityMax,
            BigDecimal saMin,
            BigDecimal saMax,
            BigDecimal saStepLower,
            BigDecimal saStepUpper,
            BigDecimal saStepPivot,
            int termMin,
            BigDecimal minimumInstalmentPremium,
            double gstPct,
            double renewalGstPct,
            boolean maturityBenefitZero,
            String forcedPpt,
            List<String> pptTypes,
            Map<String, List<String>> allowedModesByPpt,
            Map<String, Double> defaultModalLoadingPct
    ) {}

    public record ProductRateConfig(
            String productCode,
            String lookupStrategy, // EXACT_MATRIX | AGE_BAND
            String defaultRateVersion,
            String sourceType,
            List<JeevanRakshaDtos.RateTableEntry> exactEntries,
            Map<String, List<Double>> bandRates
    ) {}

    public record ResolvedRate(
            String rateKey,
            String rateVersion,
            String ageBand,
            BigDecimal ratePer1000Display,
            BigDecimal ratePer1000Exact,
            String provenance
    ) {}

    private final ObjectMapper mapper;
    private final String disclaimer;
    private final List<String> ageBands;
    private final Map<String, Double> pptFactors;
    private final double singlePremiumTermFactor;
    private final Map<String, ProductRuleConfig> rulesByCode = new LinkedHashMap<>();
    private final Map<String, String> uinToCode = new HashMap<>();
    private final Map<String, ProductRateConfig> ratesByCode = new LinkedHashMap<>();
    private final Map<String, List<JeevanRakshaDtos.RebateTableEntry>> rebatesByCode = new LinkedHashMap<>();

    public ProductRateCatalogService() {
        this.mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        JsonNode rulesRoot = readJson("config/product_rules.json");
        JsonNode ratesRoot = readJson("config/rate_tables.json");
        JsonNode rebatesRoot = readJson("config/rebate_tables.json");

        this.disclaimer = rulesRoot.path("disclaimer").asText(
                "Indicative configuration for design, development and testing. Not an approved insurer rating basis."
        );

        List<String> bands = new ArrayList<>();
        for (JsonNode b : ratesRoot.path("ageBands")) {
            bands.add(b.asText());
        }
        this.ageBands = List.copyOf(bands);

        Map<String, Double> ppts = new LinkedHashMap<>();
        ratesRoot.path("pptFactors").fields().forEachRemaining(e -> ppts.put(e.getKey(), e.getValue().asDouble()));
        this.pptFactors = Map.copyOf(ppts);
        this.singlePremiumTermFactor = ratesRoot.path("singlePremiumTermFactor").asDouble(0.78);

        loadRules(rulesRoot.path("products"));
        loadRates(ratesRoot.path("products"));
        loadRebates(rebatesRoot.path("products"));
    }

    private JsonNode readJson(String classpathLocation) {
        String overrideDir = System.getenv("CALC_CONFIG_DIR");
        try {
            if (overrideDir != null && !overrideDir.isBlank()) {
                Path p = Path.of(overrideDir, Path.of(classpathLocation).getFileName().toString());
                if (Files.exists(p)) {
                    return mapper.readTree(p.toFile());
                }
            }
            try (InputStream in = getClass().getClassLoader().getResourceAsStream(classpathLocation)) {
                if (in == null) {
                    throw new IllegalStateException("Missing required static JSON config on classpath: " + classpathLocation);
                }
                return mapper.readTree(in);
            }
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to load static JSON config " + classpathLocation + ": " + ex.getMessage(), ex);
        }
    }

    private void loadRules(JsonNode productsNode) {
        productsNode.fields().forEachRemaining(entry -> {
            JsonNode n = entry.getValue();
            String code = n.path("productCode").asText(entry.getKey()).trim().toUpperCase();
            List<String> pptTypes = new ArrayList<>();
            n.path("pptTypes").forEach(p -> pptTypes.add(p.asText()));

            Map<String, List<String>> allowedModes = new LinkedHashMap<>();
            n.path("allowedModesByPpt").fields().forEachRemaining(me -> {
                List<String> ms = new ArrayList<>();
                me.getValue().forEach(m -> ms.add(m.asText()));
                allowedModes.put(me.getKey(), List.copyOf(ms));
            });

            Map<String, Double> modalMap = new LinkedHashMap<>();
            n.path("defaultModalLoadingPct").fields().forEachRemaining(me -> modalMap.put(me.getKey(), me.getValue().asDouble()));

            String forcedPpt = n.hasNonNull("forcedPpt") ? n.path("forcedPpt").asText() : null;
            ProductRuleConfig cfg = new ProductRuleConfig(
                    code,
                    n.path("planNumber").asText(""),
                    n.path("productName").asText(code),
                    n.path("uin").asText(""),
                    n.path("category").asText("PURE_TERM"),
                    n.path("ratingBasisStatus").asText("ILLUSTRATIVE_DEMO"),
                    LocalDate.parse(n.path("effectiveFrom").asText("2026-01-01")),
                    LocalDate.parse(n.path("effectiveTo").asText("2099-12-31")),
                    n.path("ageMin").asInt(18),
                    n.path("ageMax").asInt(65),
                    n.path("maturityMin").asInt(18),
                    n.path("maturityMax").asInt(85),
                    new BigDecimal(n.path("saMin").asText("100000")),
                    new BigDecimal(n.path("saMax").asText("100000000")),
                    new BigDecimal(n.path("saStepLower").asText("10000")),
                    new BigDecimal(n.path("saStepUpper").asText("10000")),
                    new BigDecimal(n.path("saStepPivot").asText("100000")),
                    n.path("termMin").asInt(10),
                    new BigDecimal(n.path("minimumInstalmentPremium").asText("0")),
                    n.path("gstPct").asDouble(18.0),
                    n.path("renewalGstPct").asDouble(18.0),
                    n.path("maturityBenefitZero").asBoolean(false),
                    forcedPpt,
                    List.copyOf(pptTypes),
                    Map.copyOf(allowedModes),
                    Map.copyOf(modalMap)
            );
            rulesByCode.put(code, cfg);
            if (!cfg.uin().isBlank()) {
                uinToCode.put(cfg.uin().trim().toUpperCase(), code);
            }
        });
    }

    private void loadRates(JsonNode productsNode) {
        productsNode.fields().forEachRemaining(entry -> {
            String code = entry.getKey().trim().toUpperCase();
            JsonNode n = entry.getValue();
            String strategy = n.path("lookupStrategy").asText("AGE_BAND");
            String defaultVer = n.path("defaultRateVersion").asText(code + "-V1");
            String srcType = n.path("sourceType").asText("STATIC_JSON_TARIFF");

            List<JeevanRakshaDtos.RateTableEntry> exactEntries = new ArrayList<>();
            if (n.has("entries")) {
                for (JsonNode r : n.path("entries")) {
                    exactEntries.add(new JeevanRakshaDtos.RateTableEntry(
                            r.path("rateVersion").asText(defaultVer),
                            code,
                            LocalDate.parse(r.path("effectiveFrom").asText("2026-01-01")),
                            LocalDate.parse(r.path("effectiveTo").asText("2099-12-31")),
                            r.path("age").asInt(),
                            r.path("gender").asText().trim().toUpperCase(),
                            r.path("smoker").asBoolean(),
                            r.path("term").asInt(),
                            r.path("pptType").asText().trim().toUpperCase(),
                            new BigDecimal(r.path("ratePer1000Display").asText()).setScale(3, java.math.RoundingMode.HALF_EVEN),
                            new BigDecimal(r.path("ratePer1000Exact").asText()),
                            r.path("sourceType").asText(srcType)
                    ));
                }
                validateNoOverlappingRatePeriods(exactEntries);
            }

            Map<String, List<Double>> bandRates = new LinkedHashMap<>();
            if (n.has("bandRates")) {
                n.path("bandRates").fields().forEachRemaining(be -> {
                    List<Double> vals = new ArrayList<>();
                    be.getValue().forEach(v -> vals.add(v.asDouble()));
                    bandRates.put(be.getKey(), List.copyOf(vals));
                });
            }

            ratesByCode.put(code, new ProductRateConfig(
                    code,
                    strategy,
                    defaultVer,
                    srcType,
                    List.copyOf(exactEntries),
                    Map.copyOf(bandRates)
            ));
        });
    }

    private void loadRebates(JsonNode productsNode) {
        productsNode.fields().forEachRemaining(entry -> {
            String code = entry.getKey().trim().toUpperCase();
            List<JeevanRakshaDtos.RebateTableEntry> rows = new ArrayList<>();
            for (JsonNode r : entry.getValue()) {
                rows.add(new JeevanRakshaDtos.RebateTableEntry(
                        LocalDate.parse(r.path("effectiveFrom").asText("2026-01-01")),
                        LocalDate.parse(r.path("effectiveTo").asText("2099-12-31")),
                        r.path("pptGroup").asText("REGULAR_LIMITED"),
                        r.path("ageFrom").asInt(),
                        r.path("ageTo").asInt(),
                        new BigDecimal(r.path("saFrom").asText()),
                        new BigDecimal(r.path("saToInclusive").asText()),
                        r.path("upperExclusive").asBoolean(true),
                        new BigDecimal(r.path("percentage").asText())
                ));
            }
            rebatesByCode.put(code, List.copyOf(rows));
        });
    }

    public static void validateNoOverlappingRatePeriods(List<JeevanRakshaDtos.RateTableEntry> entries) {
        Map<String, List<JeevanRakshaDtos.RateTableEntry>> grouped = new HashMap<>();
        for (var e : entries) {
            String key = e.rateVersion() + "|" + e.productCode() + "|" + e.age() + "|"
                    + e.gender() + "|" + e.smoker() + "|" + e.term() + "|" + e.pptType();
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(e);
        }
        for (var entry : grouped.entrySet()) {
            List<JeevanRakshaDtos.RateTableEntry> rows = new ArrayList<>(entry.getValue());
            rows.sort(Comparator.comparing(JeevanRakshaDtos.RateTableEntry::effectiveFrom));
            for (int i = 1; i < rows.size(); i++) {
                var prev = rows.get(i - 1);
                var curr = rows.get(i);
                if (!curr.effectiveFrom().isAfter(prev.effectiveTo())) {
                    throw new CalculationDomainException(
                            "OVERLAPPING_RATE_PERIOD",
                            "Overlapping effective-date rate records detected for key " + entry.getKey()
                                    + " (" + prev.effectiveFrom() + ".." + prev.effectiveTo()
                                    + " overlaps " + curr.effectiveFrom() + ".." + curr.effectiveTo() + ")."
                    );
                }
            }
        }
    }

    public String normalizeCode(String rawCodeOrUin) {
        if (rawCodeOrUin == null || rawCodeOrUin.isBlank()) {
            throw new CalculationDomainException("RULE_VIOLATION", "productCode is required.");
        }
        String key = rawCodeOrUin.trim().toUpperCase();
        if (rulesByCode.containsKey(key)) return key;
        if (uinToCode.containsKey(key)) return uinToCode.get(key);
        throw new CalculationDomainException(
                "RULE_VIOLATION",
                "Unknown productCode '" + rawCodeOrUin + "'. Supported codes: " + String.join(", ", rulesByCode.keySet())
        );
    }

    public List<String> supportedProductCodes() {
        return List.copyOf(rulesByCode.keySet());
    }

    public String getDisclaimer() {
        return disclaimer;
    }

    public ProductRuleConfig getRule(String productCodeOrUin) {
        return rulesByCode.get(normalizeCode(productCodeOrUin));
    }

    public ProductRateConfig getRateConfig(String productCodeOrUin) {
        return ratesByCode.get(normalizeCode(productCodeOrUin));
    }

    public List<JeevanRakshaDtos.RebateTableEntry> getRebates(String productCodeOrUin) {
        return rebatesByCode.getOrDefault(normalizeCode(productCodeOrUin), List.of());
    }

    public double getPptFactor(String pptType) {
        return pptFactors.getOrDefault(pptType, 1.0);
    }

    public double getSinglePremiumTermFactor() {
        return singlePremiumTermFactor;
    }

    /**
     * Resolve rate from static JSON rate_tables.json for ANY product.
     * - EXACT_MATRIX: strict lookup on (rateVersion, quoteDate, age, gender, smoker, term, ppt) -> RATE_NOT_CONFIGURED on miss.
     * - AGE_BAND: lookup on configured age band array (M_N, M_Y, F_N, F_Y).
     */
    public ResolvedRate resolveRate(
            String productCodeOrUin,
            String requestedRateVersion,
            LocalDate quoteDate,
            int age,
            String gender,
            boolean smoker,
            int policyTerm,
            String ppt
    ) {
        String code = normalizeCode(productCodeOrUin);
        ProductRateConfig cfg = ratesByCode.get(code);
        if (cfg == null) {
            throw new CalculationDomainException("RATE_NOT_CONFIGURED", "No rate table configured for product " + code);
        }
        String g = "F".equalsIgnoreCase(gender) ? "F" : "M";
        String ver = (requestedRateVersion == null || requestedRateVersion.isBlank())
                ? cfg.defaultRateVersion()
                : requestedRateVersion.trim();

        if ("EXACT_MATRIX".equalsIgnoreCase(cfg.lookupStrategy())) {
            LocalDate effDate = quoteDate != null ? quoteDate : LocalDate.of(2026, 12, 17);
            String rateKey = ver + ":" + code + ":AGE" + age + ":" + g + (smoker ? "S" : "NS") + ":T" + policyTerm + ":" + ppt;

            List<JeevanRakshaDtos.RateTableEntry> matches = cfg.exactEntries().stream()
                    .filter(r -> r.rateVersion().equals(ver))
                    .filter(r -> !effDate.isBefore(r.effectiveFrom()) && !effDate.isAfter(r.effectiveTo()))
                    .filter(r -> r.age() == age)
                    .filter(r -> r.gender().equals(g))
                    .filter(r -> r.smoker() == smoker)
                    .filter(r -> r.term() == policyTerm)
                    .filter(r -> r.pptType().equals(ppt))
                    .toList();

            if (matches.size() > 1) {
                throw new CalculationDomainException(
                        "OVERLAPPING_RATE_PERIOD",
                        "Multiple overlapping rate records matched key " + rateKey + " on " + effDate + "."
                );
            }
            if (matches.isEmpty()) {
                throw new CalculationDomainException(
                        "RATE_NOT_CONFIGURED",
                        "RATE_NOT_CONFIGURED: No rate record exists in rate_tables.json for key " + rateKey
                                + " on " + effDate + ". Silent interpolation and cross-term reuse are prohibited."
                );
            }
            var m = matches.get(0);
            return new ResolvedRate(rateKey, ver, "AGE_" + age, m.ratePer1000Display(), m.ratePer1000Exact(), m.sourceType());
        }

        // AGE_BAND lookup from static JSON
        int idx = ageBandIndex(age);
        String band = ageBands.get(idx);
        String bandKey = g + "_" + (smoker ? "Y" : "N");
        List<Double> series = cfg.bandRates().get(bandKey);
        if (series == null || idx >= series.size()) {
            throw new CalculationDomainException(
                    "RATE_NOT_CONFIGURED",
                    "RATE_NOT_CONFIGURED: Missing age-band rate for " + code + " key " + bandKey + " band " + band
            );
        }
        BigDecimal rate = BigDecimal.valueOf(series.get(idx));
        String rateKey = ver + ":" + code + ":" + band + ":" + bandKey;
        return new ResolvedRate(rateKey, ver, band, rate, rate, cfg.sourceType());
    }

    public BigDecimal resolveRebatePct(String productCodeOrUin, String pptNormalized, int age, BigDecimal sumAssured, LocalDate quoteDate) {
        String code = normalizeCode(productCodeOrUin);
        List<JeevanRakshaDtos.RebateTableEntry> rows = rebatesByCode.getOrDefault(code, List.of());
        if (rows.isEmpty()) return BigDecimal.ZERO;
        String pptGroup = "SINGLE".equalsIgnoreCase(pptNormalized) ? "SINGLE" : "REGULAR_LIMITED";
        LocalDate d = quoteDate != null ? quoteDate : LocalDate.of(2026, 12, 17);
        for (var r : rows) {
            if (!r.pptGroup().equals(pptGroup)) continue;
            if (d.isBefore(r.effectiveFrom()) || d.isAfter(r.effectiveTo())) continue;
            if (age < r.ageFrom() || age > r.ageTo()) continue;
            boolean geLower = sumAssured.compareTo(r.saFrom()) >= 0;
            boolean leUpper = r.upperExclusive()
                    ? sumAssured.compareTo(r.saToInclusive()) < 0
                    : sumAssured.compareTo(r.saToInclusive()) <= 0;
            if (geLower && leUpper) {
                return r.percentage();
            }
        }
        return BigDecimal.ZERO;
    }

    public Map<String, Object> getProductRulesPayload(String productCodeOrUin) {
        String code = normalizeCode(productCodeOrUin);
        ProductRuleConfig rule = rulesByCode.get(code);
        ProductRateConfig rateCfg = ratesByCode.get(code);
        List<JeevanRakshaDtos.RebateTableEntry> rebates = rebatesByCode.getOrDefault(code, List.of());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", rule.ratingBasisStatus());
        out.put("disclaimer", disclaimer);
        out.put("configSource", "static JSON (config/product_rules.json, config/rate_tables.json, config/rebate_tables.json)");
        out.put("productRule", rule);
        out.put("lookupStrategy", rateCfg != null ? rateCfg.lookupStrategy() : "UNKNOWN");
        out.put("rateTable", rateCfg != null && !rateCfg.exactEntries().isEmpty() ? rateCfg.exactEntries() : (rateCfg != null ? rateCfg.bandRates() : Map.of()));
        out.put("rebateTable", rebates);
        return out;
    }

    private static int ageBandIndex(int age) {
        if (age <= 25) return 0;
        if (age <= 30) return 1;
        if (age <= 35) return 2;
        if (age <= 40) return 3;
        if (age <= 45) return 4;
        if (age <= 50) return 5;
        if (age <= 55) return 6;
        if (age <= 60) return 7;
        if (age <= 65) return 8;
        if (age <= 70) return 9;
        return 10;
    }
}
