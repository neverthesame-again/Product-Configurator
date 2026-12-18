package com.covernova.calculation.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.Map;

public final class GenericBenefitDtos {

    private GenericBenefitDtos() {}

    /**
     * Generic benefit calculation request routed purely by productCode (or UIN).
     */
    public record Request(
            @NotBlank(message = "productCode is required (e.g. LIC-JA, LIC-BJ, AVIVA-LSP, AVIVA-DS)")
            String productCode,
            @NotNull(message = "parameters object is required")
            Map<String, Object> parameters
    ) {}

    /**
     * Generic benefit calculation response envelope returned by the BaNCS calculation server.
     */
    public record Response(
            String productCode,
            String uin,
            String engine,
            String calculatedAt,
            Object result
    ) {}
}
