package com.covernova.calculation.dto;

import jakarta.validation.constraints.NotNull;

import java.util.List;
import java.util.Map;

public final class ProductRegistryDtos {

    private ProductRegistryDtos() {}

    public record ProductRecordPayload(
            @NotNull Map<String, Object> product,
            List<Map<String, Object>> docs,
            Map<String, Object> config,
            List<Map<String, Object>> validation,
            Map<String, Object> agentProfile
    ) {}
}
