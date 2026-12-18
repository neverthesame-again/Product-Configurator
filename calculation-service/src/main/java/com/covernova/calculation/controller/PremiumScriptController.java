package com.covernova.calculation.controller;

import com.covernova.calculation.script.PremiumScriptService;
import com.covernova.calculation.script.ScriptRejectedException;
import com.fasterxml.jackson.annotation.JsonProperty;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/premium-scripts")
@Tag(name = "Premium Scripts", description = "One Groovy premium script per product")
public class PremiumScriptController {

    public record SaveRequest(String script, Map<String, Object> product) {}

    public record CalculateRequest(
            String gender, int age, boolean smoker,
            @JsonProperty("sum_assured") double sumAssured,
            @JsonProperty("policy_term") int policyTerm,
            String ppt, String mode,
            @JsonProperty("medical_loading_pct") double medicalLoadingPct,
            String script
    ) {}

    private final PremiumScriptService scripts;

    public PremiumScriptController(PremiumScriptService scripts) {
        this.scripts = scripts;
    }

    @GetMapping
    public List<Map<String, Object>> list() {
        return scripts.list();
    }

    @GetMapping("/{code}")
    public Map<String, Object> get(@PathVariable String code) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("code", code);
        out.put("script", scripts.source(code));
        Map<String, Object> product = scripts.product(code);
        out.put("built_in", product == null);
        if (product != null) out.put("product", product);
        return out;
    }

    @PutMapping("/{code}")
    public Map<String, Object> save(@PathVariable String code, @RequestBody SaveRequest request) {
        scripts.save(code, request.script(), request.product());
        return get(code);
    }

    /** Runs the product's script and returns the full breakdown with the requested payment mode selected. */
    @PostMapping("/{code}/calculate")
    public Map<String, Object> calculate(@PathVariable String code, @RequestBody CalculateRequest req) {
        return runCalculation(code, req, false);
    }

    /** Runs either an inline unsaved Groovy script or the saved script for interactive launch simulation. */
    @PostMapping("/{code}/simulate")
    public Map<String, Object> simulate(@PathVariable String code, @RequestBody CalculateRequest req) {
        return runCalculation(code, req, true);
    }

    private Map<String, Object> runCalculation(String code, CalculateRequest req, boolean allowInlineScript) {
        String ppt = req.ppt() == null ? "REGULAR" : req.ppt();
        boolean single = "SINGLE".equals(ppt);
        String mode = single ? "YEARLY" : (req.mode() == null ? "YEARLY" : req.mode());
        PremiumScriptService.Inputs inputs = new PremiumScriptService.Inputs(
                "F".equalsIgnoreCase(req.gender()) ? "F" : "M", req.age(), req.smoker(), req.sumAssured(),
                req.policyTerm(), ppt, mode, req.medicalLoadingPct());
        Map<String, Object> result = (allowInlineScript && req.script() != null && !req.script().isBlank())
                ? scripts.simulate(req.script(), inputs)
                : scripts.calculate(code, inputs);

        Map<?, ?> modes = (Map<?, ?>) result.get("modes");
        if (!(modes.get(mode) instanceof Map<?, ?> chosen)) {
            throw new ScriptRejectedException("BAD_MODE", "Premium mode '" + mode + "' is not offered for this product.");
        }
        Map<String, Object> out = new LinkedHashMap<>(result);
        out.put("mode", mode);
        chosen.forEach((k, v) -> out.put(String.valueOf(k), v));
        out.put("single_premium", single);
        return out;
    }

    @ExceptionHandler(ScriptRejectedException.class)
    public ResponseEntity<Map<String, Object>> rejected(ScriptRejectedException ex) {
        HttpStatus status = "NO_SCRIPT".equals(ex.code()) ? HttpStatus.NOT_FOUND : HttpStatus.UNPROCESSABLE_ENTITY;
        return ResponseEntity.status(status)
                .body(Map.of("detail", Map.of("code", ex.code(), "message", String.valueOf(ex.getMessage()))));
    }
}
