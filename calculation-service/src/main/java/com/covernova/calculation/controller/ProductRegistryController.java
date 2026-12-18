package com.covernova.calculation.controller;

import com.covernova.calculation.dto.ProductRegistryDtos;
import com.covernova.calculation.entity.RegisteredProductEntity;
import com.covernova.calculation.repository.RegisteredProductRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Persistent Local SQL Database API for CoverNova registered products.
 *
 * Backed by a disk-persisted H2 SQL database (`./data/covernova_products.mv.db`) so
 * uploaded products survive browser refreshes, incognito sessions, and server restarts.
 */
@RestController
@RequestMapping("/api/v1/products")
@Tag(
        name = "CoverNova Local Product DB",
        description = "Persistent SQL database CRUD APIs for custom uploaded products, source docs, configs & validations"
)
public class ProductRegistryController {

    private final RegisteredProductRepository repository;
    private final ObjectMapper objectMapper;

    public ProductRegistryController(RegisteredProductRepository repository, ObjectMapper objectMapper) {
        this.repository = repository;
        this.objectMapper = objectMapper;
    }

    @GetMapping
    @Operation(summary = "List all registered products persisted in the local SQL database")
    public List<ProductRegistryDtos.ProductRecordPayload> listProducts() {
        return repository.findAllByOrderByUpdatedAtDesc().stream()
                .map(this::toPayload)
                .toList();
    }

    @PostMapping
    @Operation(summary = "Save a newly uploaded product (1–3 source docs + config) into the local SQL database")
    public ResponseEntity<ProductRegistryDtos.ProductRecordPayload> createOrSave(
            @Valid @RequestBody ProductRegistryDtos.ProductRecordPayload payload
    ) {
        RegisteredProductEntity saved = saveEntity(payload, null);
        return ResponseEntity.status(HttpStatus.CREATED).body(toPayload(saved));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update an existing registered product's metadata, status, or configuration in the local SQL database")
    public ProductRegistryDtos.ProductRecordPayload update(
            @PathVariable String id,
            @Valid @RequestBody ProductRegistryDtos.ProductRecordPayload payload
    ) {
        RegisteredProductEntity saved = saveEntity(payload, id);
        return toPayload(saved);
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a custom registered product from the local SQL database")
    public ResponseEntity<Map<String, Object>> delete(@PathVariable String id) {
        if (!repository.existsById(id)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("deleted", false, "id", id));
        }
        repository.deleteById(id);
        return ResponseEntity.ok(Map.of("deleted", true, "id", id));
    }

    private RegisteredProductEntity saveEntity(ProductRegistryDtos.ProductRecordPayload payload, String pathId) {
        Map<String, Object> prod = payload.product();
        String id = pathId != null ? pathId : str(prod.get("id"), "custom-" + System.currentTimeMillis());

        Instant now = Instant.now();
        RegisteredProductEntity entity = repository.findById(id).orElseGet(() -> {
            RegisteredProductEntity fresh = new RegisteredProductEntity();
            fresh.setId(id);
            fresh.setCreatedAt(now);
            return fresh;
        });

        entity.setName(str(prod.get("name"), "Custom Product"));
        entity.setInsurer(str(prod.get("insurer"), "CoverNova Partner Insurer"));
        entity.setUin(str(prod.get("uin"), "CN-000N00V01"));
        entity.setType(str(prod.get("type"), "Protection"));
        entity.setLob(str(prod.get("lob"), "Individual"));
        entity.setStatus(str(prod.get("status"), "Active"));
        entity.setUpdatedDate(str(prod.get("updated"), now.toString().substring(0, 10)));
        entity.setFeatured(Boolean.TRUE.equals(prod.get("featured")) || prod.get("featured") == null);
        entity.setCustom(Boolean.TRUE.equals(prod.get("custom")) || prod.get("custom") == null);
        entity.setUpdatedAt(now);

        try {
            entity.setProductJson(objectMapper.writeValueAsString(prod));
            entity.setDocsJson(objectMapper.writeValueAsString(payload.docs() != null ? payload.docs() : List.of()));
            entity.setConfigJson(objectMapper.writeValueAsString(payload.config() != null ? payload.config() : Map.of()));
            entity.setValidationJson(objectMapper.writeValueAsString(payload.validation() != null ? payload.validation() : List.of()));
            entity.setAgentProfileJson(
                    payload.agentProfile() != null ? objectMapper.writeValueAsString(payload.agentProfile()) : null
            );
        } catch (Exception e) {
            throw new IllegalArgumentException("Failed to serialize product payload: " + e.getMessage());
        }

        return repository.save(entity);
    }

    private ProductRegistryDtos.ProductRecordPayload toPayload(RegisteredProductEntity entity) {
        try {
            Map<String, Object> product = objectMapper.readValue(
                    entity.getProductJson(), new TypeReference<>() {});
            List<Map<String, Object>> docs = objectMapper.readValue(
                    entity.getDocsJson() != null ? entity.getDocsJson() : "[]", new TypeReference<>() {});
            Map<String, Object> config = objectMapper.readValue(
                    entity.getConfigJson() != null ? entity.getConfigJson() : "{}", new TypeReference<>() {});
            List<Map<String, Object>> validation = objectMapper.readValue(
                    entity.getValidationJson() != null ? entity.getValidationJson() : "[]", new TypeReference<>() {});
            Map<String, Object> agentProfile = (entity.getAgentProfileJson() != null && !entity.getAgentProfileJson().isBlank())
                    ? objectMapper.readValue(entity.getAgentProfileJson(), new TypeReference<>() {})
                    : null;
            return new ProductRegistryDtos.ProductRecordPayload(product, docs, config, validation, agentProfile);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to deserialize persisted product " + entity.getId(), e);
        }
    }

    private static String str(Object val, String fallback) {
        if (val == null) return fallback;
        String s = String.valueOf(val).trim();
        return s.isEmpty() ? fallback : s;
    }
}
