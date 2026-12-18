package com.covernova.calculation.repository;

import com.covernova.calculation.entity.RegisteredProductEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface RegisteredProductRepository extends JpaRepository<RegisteredProductEntity, String> {
    List<RegisteredProductEntity> findAllByOrderByUpdatedAtDesc();
}
