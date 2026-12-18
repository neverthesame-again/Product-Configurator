package com.covernova.calculation.exception;

import java.util.List;

/**
 * Domain exception carrying explicit actuarial / eligibility / rate-resolution error codes
 * such as ELIGIBILITY_FAILED, RATE_NOT_CONFIGURED, OVERLAPPING_RATE_PERIOD, MINIMUM_INSTALMENT_BREACH.
 */
public class CalculationDomainException extends RuntimeException {

    private final String code;
    private final int httpStatus;
    private final List<String> errors;

    public CalculationDomainException(String code, String message, int httpStatus, List<String> errors) {
        super(message);
        this.code = code;
        this.httpStatus = httpStatus;
        this.errors = errors == null ? List.of() : List.copyOf(errors);
    }

    public CalculationDomainException(String code, String message) {
        this(code, message, 422, List.of(message));
    }

    public String getCode() {
        return code;
    }

    public int getHttpStatus() {
        return httpStatus;
    }

    public List<String> getErrors() {
        return errors;
    }
}
