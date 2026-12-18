package com.covernova.calculation.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "REGISTERED_PRODUCTS")
public class RegisteredProductEntity {

    @Id
    @Column(length = 128, nullable = false)
    private String id;

    @Column(length = 256, nullable = false)
    private String name;

    @Column(length = 256, nullable = false)
    private String insurer;

    @Column(length = 64, nullable = false)
    private String uin;

    @Column(length = 64, nullable = false)
    private String type;

    @Column(length = 64, nullable = false)
    private String lob;

    @Column(length = 32, nullable = false)
    private String status;

    @Column(length = 32, nullable = false)
    private String updatedDate;

    @Column(nullable = false)
    private boolean featured = true;

    @Column(nullable = false)
    private boolean custom = true;

    @Lob
    @Column(columnDefinition = "CLOB")
    private String productJson;

    @Lob
    @Column(columnDefinition = "CLOB")
    private String docsJson;

    @Lob
    @Column(columnDefinition = "CLOB")
    private String configJson;

    @Lob
    @Column(columnDefinition = "CLOB")
    private String validationJson;

    @Lob
    @Column(columnDefinition = "CLOB")
    private String agentProfileJson;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    public RegisteredProductEntity() {}

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getInsurer() { return insurer; }
    public void setInsurer(String insurer) { this.insurer = insurer; }

    public String getUin() { return uin; }
    public void setUin(String uin) { this.uin = uin; }

    public String getType() { return type; }
    public void setType(String type) { this.type = type; }

    public String getLob() { return lob; }
    public void setLob(String lob) { this.lob = lob; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getUpdatedDate() { return updatedDate; }
    public void setUpdatedDate(String updatedDate) { this.updatedDate = updatedDate; }

    public boolean isFeatured() { return featured; }
    public void setFeatured(boolean featured) { this.featured = featured; }

    public boolean isCustom() { return custom; }
    public void setCustom(boolean custom) { this.custom = custom; }

    public String getProductJson() { return productJson; }
    public void setProductJson(String productJson) { this.productJson = productJson; }

    public String getDocsJson() { return docsJson; }
    public void setDocsJson(String docsJson) { this.docsJson = docsJson; }

    public String getConfigJson() { return configJson; }
    public void setConfigJson(String configJson) { this.configJson = configJson; }

    public String getValidationJson() { return validationJson; }
    public void setValidationJson(String validationJson) { this.validationJson = validationJson; }

    public String getAgentProfileJson() { return agentProfileJson; }
    public void setAgentProfileJson(String agentProfileJson) { this.agentProfileJson = agentProfileJson; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
