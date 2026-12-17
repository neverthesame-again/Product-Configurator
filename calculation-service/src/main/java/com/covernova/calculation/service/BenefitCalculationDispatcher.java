package com.covernova.calculation.service;

import com.covernova.calculation.dto.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Product-code-driven calculation dispatcher for the BaNCS Calculation Engine.
 *
 * Routes generic POST /api/v1/benefits/calculate requests to the appropriate
 * product rules engine using either the internal product code or IRDAI UIN.
 */
@Service
public class BenefitCalculationDispatcher {

    private static final String ENGINE_NAME = "BaNCS Core Calculation Engine";

    private final JeevanArogyaCalculationService jeevanArogyaService;
    private final BimaJyotiCalculationService bimaJyotiService;
    private final AvivaLifeShieldCalculationService avivaLifeShieldService;
    private final DhanSurakshaCalculationService dhanSurakshaService;
    private final JeevanRakshaCalculationService jeevanRakshaService;
    private final ObjectMapper objectMapper;
    private final Validator validator;

    public BenefitCalculationDispatcher(
            JeevanArogyaCalculationService jeevanArogyaService,
            BimaJyotiCalculationService bimaJyotiService,
            AvivaLifeShieldCalculationService avivaLifeShieldService,
            DhanSurakshaCalculationService dhanSurakshaService,
            JeevanRakshaCalculationService jeevanRakshaService,
            ObjectMapper objectMapper,
            Validator validator
    ) {
        this.jeevanArogyaService = jeevanArogyaService;
        this.bimaJyotiService = bimaJyotiService;
        this.avivaLifeShieldService = avivaLifeShieldService;
        this.dhanSurakshaService = dhanSurakshaService;
        this.jeevanRakshaService = jeevanRakshaService;
        this.objectMapper = objectMapper;
        this.validator = validator;
    }

    public GenericBenefitDtos.Response dispatch(GenericBenefitDtos.Request request) {
        String code = request.productCode().trim().toUpperCase();
        String now = Instant.now().toString();

        return switch (code) {
            case "LIC-JA", "512N266V03" -> {
                var dto = convertAndValidate(request.parameters(), JeevanArogyaDtos.Request.class);
                var result = jeevanArogyaService.calculate(dto);
                yield new GenericBenefitDtos.Response("LIC-JA", JeevanArogyaCalculationService.UIN, ENGINE_NAME, now, result);
            }
            case "LIC-BJ", "512N339V01" -> {
                var dto = convertAndValidate(request.parameters(), BimaJyotiDtos.Request.class);
                var result = bimaJyotiService.calculate(dto);
                yield new GenericBenefitDtos.Response("LIC-BJ", BimaJyotiCalculationService.UIN, ENGINE_NAME, now, result);
            }
            case "AVIVA-LSP", "122N136V01" -> {
                var dto = convertAndValidate(request.parameters(), AvivaLifeShieldDtos.Request.class);
                var result = avivaLifeShieldService.calculate(dto);
                yield new GenericBenefitDtos.Response("AVIVA-LSP", AvivaLifeShieldCalculationService.UIN, ENGINE_NAME, now, result);
            }
            case "AVIVA-DS", "122N132V01" -> {
                var dto = convertAndValidate(request.parameters(), DhanSurakshaDtos.Request.class);
                var result = dhanSurakshaService.calculate(dto);
                yield new GenericBenefitDtos.Response("AVIVA-DS", DhanSurakshaCalculationService.UIN, ENGINE_NAME, now, result);
            }
            case "LIC-894", "512N368V01" -> {
                var dto = convertAndValidate(request.parameters(), JeevanRakshaDtos.BenefitRequest.class);
                var result = jeevanRakshaService.calculateBenefit(dto);
                yield new GenericBenefitDtos.Response(
                        JeevanRakshaCalculationService.PRODUCT_CODE,
                        JeevanRakshaCalculationService.UIN,
                        ENGINE_NAME,
                        now,
                        result
                );
            }
            default -> throw new IllegalArgumentException(
                    "Unsupported productCode '" + request.productCode()
                            + "'. Supported codes: LIC-JA, LIC-BJ, AVIVA-LSP, AVIVA-DS, LIC-894."
            );
        };
    }

    private <T> T convertAndValidate(Object parameters, Class<T> targetType) {
        T converted = objectMapper.convertValue(parameters, targetType);
        Set<ConstraintViolation<T>> violations = validator.validate(converted);
        if (!violations.isEmpty()) {
            String msg = violations.stream()
                    .map(v -> v.getPropertyPath() + ": " + v.getMessage())
                    .collect(Collectors.joining("; "));
            throw new IllegalArgumentException("Invalid calculation parameters: " + msg);
        }
        return converted;
    }
}
