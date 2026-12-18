package com.covernova.calculation.script;

import groovy.lang.Script;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;

/** Base class of every premium script: the only helpers a script can call. */
public abstract class PremiumScript extends Script {

    /** Rounds to 2 decimals, half-even on the exact binary value. */
    public double money(Number value) {
        return new BigDecimal(value.doubleValue()).setScale(2, RoundingMode.HALF_EVEN).doubleValue();
    }

    /** Stops the calculation with a message for the user, e.g. when no rate exists. */
    public Object reject(Object code, Object message) {
        throw new ScriptRejectedException(String.valueOf(code), String.valueOf(message));
    }

    /**
     * Every {@code a.b} and {@code a[b]} in a script is rewritten to this call, so scripts can only read
     * data out of maps and lists and can never reach a Java object's properties.
     */
    public static Object read(Object target, Object key) {
        if (target == null) return null;
        // "${a}-${b}" is a GString, which would never match a String key.
        if (target instanceof Map<?, ?> map) return map.get(key instanceof CharSequence ? key.toString() : key);
        if (target instanceof List<?> list && key instanceof Integer index) {
            return index >= -list.size() && index < list.size() ? list.get(index < 0 ? list.size() + index : index) : null;
        }
        throw new ScriptRejectedException("SCRIPT_ERROR", "Only maps and lists can be read with '.' or '[]'.");
    }
}
