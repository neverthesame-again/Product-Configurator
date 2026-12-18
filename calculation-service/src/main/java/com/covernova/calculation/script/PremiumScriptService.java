package com.covernova.calculation.script;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import groovy.lang.Binding;
import groovy.lang.GroovyClassLoader;
import org.codehaus.groovy.control.CompilationFailedException;
import org.codehaus.groovy.control.CompilerConfiguration;
import org.codehaus.groovy.runtime.InvokerHelper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Stores and runs one Groovy premium script per product: {@code <dir>/<CODE>/premium.groovy}.
 * Products onboarded at runtime also keep their eligibility metadata in {@code <dir>/<CODE>/product.json};
 * a folder without that file is a built-in product and cannot be overwritten through the API.
 * Files are re-read when they change, so no restart is needed.
 */
@Service
public class PremiumScriptService {

    private static final String SCRIPT_FILE = "premium.groovy";
    private static final String PRODUCT_FILE = "product.json";
    private static final int MAX_SCRIPT_CHARS = 40_000;
    private static final Pattern CODE = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_-]{0,63}");
    private static final List<String> RESULT_KEYS = List.of(
            "rate_label", "age_band", "rate_per_1000_sa", "base_premium", "rebate_pct", "rebate_amount",
            "ppt_factor", "ppt_adjustment", "medical_loading_pct", "medical_loading_amount",
            "net_annual_premium", "gst_pct", "modes");
    private static final List<String> MODE_KEYS = List.of(
            "modal_loading_pct", "modal_loading_amount", "instalments_per_year", "instalment_pre_gst",
            "gst_amount", "total_instalment", "annual_premium_with_gst");

    private final Path root;
    private final ObjectMapper mapper;
    private final Map<String, Compiled> cache = new ConcurrentHashMap<>();

    private record Compiled(String source, Class<?> type) {}

    public PremiumScriptService(@Value("${covernova.premium-scripts-dir:premium-scripts}") String dir,
                                ObjectMapper mapper) {
        this.root = Path.of(dir).toAbsolutePath().normalize();
        this.mapper = mapper;
    }

    public record Inputs(String gender, int age, boolean smoker, double sumAssured, int policyTerm,
                         String ppt, String mode, double medicalLoadingPct) {}

    private Path folder(String code) {
        if (code == null || !CODE.matcher(code).matches()) {
            throw new ScriptRejectedException("BAD_PRODUCT_CODE", "Invalid product code.");
        }
        return root.resolve(code);
    }

    public boolean exists(String code) {
        return Files.isRegularFile(folder(code).resolve(SCRIPT_FILE));
    }

    public String source(String code) {
        if (!exists(code)) {
            throw new ScriptRejectedException("NO_SCRIPT", "No premium script is configured for " + code + ".");
        }
        try {
            return Files.readString(folder(code).resolve(SCRIPT_FILE), StandardCharsets.UTF_8);
        } catch (IOException ex) {
            throw new IllegalStateException("Could not read the premium script for " + code, ex);
        }
    }

    private Map<String, Object> productOf(Path dir) {
        Path file = dir.resolve(PRODUCT_FILE);
        if (!Files.isRegularFile(file)) return null;
        try {
            return mapper.readValue(Files.readString(file, StandardCharsets.UTF_8), new TypeReference<>() {});
        } catch (IOException ex) {
            return null; // a damaged entry must not hide the other products
        }
    }

    public Map<String, Object> product(String code) {
        return productOf(folder(code));
    }

    /** Every folder that holds a script, with product metadata for onboarded products. */
    public List<Map<String, Object>> list() {
        if (!Files.isDirectory(root)) return List.of();
        try (Stream<Path> dirs = Files.list(root)) {
            List<Map<String, Object>> out = new ArrayList<>();
            dirs.filter(d -> Files.isRegularFile(d.resolve(SCRIPT_FILE))).sorted().forEach(d -> {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("code", d.getFileName().toString());
                Map<String, Object> product = productOf(d);
                if (product != null) row.put("product", product);
                out.add(row);
            });
            return out;
        } catch (IOException ex) {
            throw new IllegalStateException("Could not list premium scripts", ex);
        }
    }

    private Class<?> compile(String source) {
        // '@' covers annotations (some run code while compiling); unicode escapes could hide one.
        if (source.length() > MAX_SCRIPT_CHARS || source.contains("@") || source.contains("\\u")) {
            throw new ScriptRejectedException("SCRIPT_NOT_ALLOWED",
                    "Premium scripts must be under 40,000 characters, with no '@' or unicode escapes.");
        }
        CompilerConfiguration config = new CompilerConfiguration();
        config.setScriptBaseClass(PremiumScript.class.getName());
        config.addCompilationCustomizers(new ScriptSandbox());
        try (GroovyClassLoader loader = new GroovyClassLoader(getClass().getClassLoader(), config)) {
            return loader.parseClass(source);
        } catch (CompilationFailedException ex) {
            throw new ScriptRejectedException("SCRIPT_INVALID", ex.getMessage());
        } catch (IOException ex) {
            throw new IllegalStateException(ex);
        }
    }

    public Map<String, Object> calculate(String code, Inputs in) {
        String source = source(code);
        Compiled compiled = cache.get(code);
        if (compiled == null || !compiled.source().equals(source)) {
            compiled = new Compiled(source, compile(source));
            cache.put(code, compiled);
        }
        return run(compiled.type(), in);
    }

    /** Compiles and runs an arbitrary unsaved Groovy script in the sandbox for live simulation. */
    public Map<String, Object> simulate(String source, Inputs in) {
        if (source == null || source.isBlank()) {
            throw new ScriptRejectedException("SCRIPT_INVALID", "The script is empty.");
        }
        return run(compile(source), in);
    }

    private Map<String, Object> run(Class<?> type, Inputs in) {
        Binding binding = new Binding();
        binding.setVariable("gender", in.gender());
        binding.setVariable("age", in.age());
        binding.setVariable("smoker", in.smoker());
        binding.setVariable("sumAssured", in.sumAssured());
        binding.setVariable("policyTerm", in.policyTerm());
        binding.setVariable("ppt", in.ppt());
        binding.setVariable("medicalLoadingPct", in.medicalLoadingPct());

        Object result;
        try {
            result = InvokerHelper.createScript(type, binding).run();
        } catch (ScriptRejectedException ex) {
            throw ex;
        } catch (Exception | StackOverflowError ex) {
            throw new ScriptRejectedException("SCRIPT_ERROR", "Premium script failed: " + ex.getMessage());
        }
        return verify(result);
    }

    private static Map<String, Object> verify(Object result) {
        if (!(result instanceof Map<?, ?> map)) {
            throw new ScriptRejectedException("SCRIPT_ERROR", "Premium script must return a map.");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        map.forEach((k, v) -> out.put(String.valueOf(k), v instanceof CharSequence ? v.toString() : v));
        for (String key : RESULT_KEYS) {
            if (out.get(key) == null) {
                throw new ScriptRejectedException("SCRIPT_ERROR", "Premium script result is missing '" + key + "'.");
            }
        }
        if (!(out.get("modes") instanceof Map<?, ?> modes) || modes.isEmpty()) {
            throw new ScriptRejectedException("SCRIPT_ERROR", "Premium script returned no payment modes.");
        }
        for (Object mode : modes.values()) {
            if (!(mode instanceof Map<?, ?> m) || !m.keySet().stream().map(String::valueOf).toList().containsAll(MODE_KEYS)) {
                throw new ScriptRejectedException("SCRIPT_ERROR", "Each payment mode needs: " + String.join(", ", MODE_KEYS));
            }
            if (!(m.get("total_instalment") instanceof Number n) || !Double.isFinite(n.doubleValue()) || n.doubleValue() <= 0) {
                throw new ScriptRejectedException("SCRIPT_ERROR", "Premium script produced a premium that is not positive.");
            }
        }
        return out;
    }

    /** Validates a new product's script against sample applicants, then writes its folder. */
    public void save(String code, String source, Map<String, Object> product) {
        Path dir = folder(code);
        if (Files.isRegularFile(dir.resolve(SCRIPT_FILE)) && !Files.isRegularFile(dir.resolve(PRODUCT_FILE))) {
            throw new ScriptRejectedException("BUILT_IN_PRODUCT", code + " is a built-in product; edit its script file directly.");
        }
        if (source == null || source.isBlank()) {
            throw new ScriptRejectedException("SCRIPT_INVALID", "The script is empty.");
        }
        Map<String, Object> meta = product != null ? product : productOf(dir);
        checkProduct(code, meta);
        smokeTest(compile(source), meta);
        try {
            Files.createDirectories(dir);
            Files.writeString(dir.resolve(PRODUCT_FILE), mapper.writerWithDefaultPrettyPrinter().writeValueAsString(meta));
            Files.writeString(dir.resolve(SCRIPT_FILE), source, StandardCharsets.UTF_8);
        } catch (IOException ex) {
            throw new IllegalStateException("Could not save the premium script for " + code, ex);
        }
        cache.remove(code);
    }

    private static void checkProduct(String code, Map<String, Object> p) {
        if (p == null) throw new ScriptRejectedException("PRODUCT_REQUIRED", "Product details are required.");
        for (String key : List.of("name", "insurer", "uin", "type", "category", "entry_age", "sum_assured",
                "policy_term", "premium_modes", "ppt_options")) {
            if (p.get(key) == null) {
                throw new ScriptRejectedException("PRODUCT_INVALID", "Product details are missing '" + key + "'.");
            }
        }
        if (!code.equals(p.get("code"))) {
            throw new ScriptRejectedException("PRODUCT_INVALID", "Product code does not match the folder.");
        }
    }

    /** The script must price every gender and smoker status at the youngest and oldest entry ages. */
    private void smokeTest(Class<?> type, Map<String, Object> p) {
        Map<?, ?> age = (Map<?, ?>) p.get("entry_age");
        Map<?, ?> sa = (Map<?, ?>) p.get("sum_assured");
        Map<?, ?> term = (Map<?, ?>) p.get("policy_term");
        String ppt = String.valueOf(((List<?>) p.get("ppt_options")).get(0));
        double sumAssured = ((Number) sa.get("min")).doubleValue();
        int policyTerm = ((Number) term.get("min")).intValue();
        for (Object a : List.of(age.get("min"), age.get("max"))) {
            for (String gender : List.of("M", "F")) {
                for (boolean smoker : new boolean[] {false, true}) {
                    int years = ((Number) a).intValue();
                    try {
                        run(type, new Inputs(gender, years, smoker, sumAssured, policyTerm, ppt, "YEARLY", 0));
                    } catch (ScriptRejectedException ex) {
                        throw new ScriptRejectedException(ex.code(), ex.getMessage() + " (tested age " + years
                                + ", " + gender + (smoker ? ", smoker" : "") + ")");
                    }
                }
            }
        }
    }
}
