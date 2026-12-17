# BaNCS Insurance Calculation Microservice (Java Spring Boot)

Standalone **Java 21 + Spring Boot 3.4** microservice designed to run on a dedicated BaNCS / Core Insurance server and expose generic, **product-code-driven** calculation REST APIs under the `/bancs-calc` context path.

## Generic Endpoints (Context Path: `/bancs-calc`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/bancs-calc/api/v1/health` | Service health, context path & supported product codes |
| `POST` | `/bancs-calc/api/v1/benefits/calculate` | Generic benefit & payout calculation routed by `productCode` (`LIC-JA`, `LIC-BJ`, `AVIVA-LSP`, `AVIVA-DS` or IRDAI UIN) |
| `POST` | `/bancs-calc/api/v1/premium/calculate` | Generic premium, statutory GST (`18%` Term/Health; `4.5%` Yr 1 / `2.25%` Yr 2+ Savings), PPT, modal loading & HLV/PIR routed by `product_code` |

Interactive OpenAPI/Swagger UI: `/bancs-calc/swagger-ui.html`

## Sample Generic Benefit Request

```json
POST /bancs-calc/api/v1/benefits/calculate
{
  "productCode": "LIC-BJ",
  "parameters": {
    "bsa": 1000000,
    "term": 15,
    "settlementYears": 10,
    "settlementMode": "YEARLY"
  }
}
```

## Run Locally

```bash
mvn test
mvn spring-boot:run
```

## Deploy on a Separate BaNCS Server

```bash
docker build -t bancs-calculation-service .
docker run -d -p 8081:8081 \
  -e PORT=8081 \
  -e CONTEXT_PATH=/bancs-calc \
  -e CORS_ORIGINS="https://your-portal-domain.com" \
  bancs-calculation-service
```

Then point the CoverNova frontend `.env` at the remote BaNCS server:
```env
VITE_CALCULATION_API_URL=https://bancs-calc.your-server.com
VITE_CALCULATION_CONTEXT_PATH=/bancs-calc
```
