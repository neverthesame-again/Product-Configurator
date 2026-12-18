package com.covernova.calculation.script;

/** A premium script, or a request against it, was refused. {@code code} is shown to API clients. */
public class ScriptRejectedException extends RuntimeException {
    private final String code;

    public ScriptRejectedException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String code() {
        return code;
    }
}
