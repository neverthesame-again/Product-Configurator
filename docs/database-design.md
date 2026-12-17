# Database Design (PostgreSQL + SQLAlchemy 2.0 + Alembic)

## 1. Common Column Conventions
All 14 tables share:
- `id`: UUID primary key (stored as string-compatible UUID type for seamless PostgreSQL `UUID` and SQLite local dev parity)
- `created_at`: UTC `DateTime(timezone=True)`
- `updated_at`: UTC `DateTime(timezone=True)`
- `status`: Lifecycle state string
- `created_by`: Actor subject/ID from OIDC principal
- `correlation_id`: Request/workflow trace UUID (on all operational tables)

## 2. Entity-Relationship Table Inventory

| # | Table | Key Columns & Purpose |
|---|---|---|
| 1 | `customers` | `id`, `external_subject` (OIDC `sub`), `full_name`, `age`, `gender`, `masked_pan`, `masked_aadhaar`, `abha_address`, `email`, `status` |
| 2 | `underwriting_applications` | `id`, `application_number`, `quote_id` (unique nullable link to `/illustrations`), `customer_id` (FK), `product_name`, `requested_sum_assured`, `annual_premium`, `declared_annual_income`, `hlv_multiplier`, `current_step`, `workflow_id`, `workflow_state` (JSON checkpoint), `is_paused`, `simulation_speed`, `fault_mode`, `is_demo`, `status`, `correlation_id` |
| 3 | `customer_consents` | `id`, `application_id` (FK), `customer_id` (FK), `consent_type` (`ITR_ACCESS`/`ABHA_MEDICAL`/`UNDERWRITING_PROCESSING`), `scope`, `purpose`, `granted_at`, `expires_at`, `revoked_at`, `revocation_reason`, `artifact_hash`, `status`, `correlation_id` |
| 4 | `underwriting_journey_steps` | `id`, `application_id` (FK), `step_key`, `step_order` (1..6), `title`, `status` (`NOT_STARTED`/`IN_PROGRESS`/`COMPLETED`/`FAILED`/`REQUIRES_USER_ACTION`), `progress_percentage`, `started_at`, `completed_at`, `summary_json`, `error_message` |
| 5 | `agent_executions` | `id`, `application_id` (FK), `workflow_id`, `agent_id`, `agent_name`, `step_key`, `status`, `progress_percentage`, `attempt_number`, `max_retries`, `started_at`, `completed_at`, `input_json`, `output_json`, `errors_json`, `evidence_references_json`, `correlation_id` |
| 6 | `agent_execution_events` | `id`, `sequence_no` (autoincrement integer for `Last-Event-ID`), `application_id` (FK), `execution_id` (FK nullable), `event_type`, `agent_name`, `task`, `description`, `status`, `progress_percentage`, `message`, `payload_json`, `correlation_id` |
| 7 | `documents` | `id`, `application_id` (FK), `document_type` (`ITR_PDF`/`ABHA_REPORT`), `assessment_year`, `file_name`, `mime_type`, `size_bytes`, `download_progress`, `sha256_checksum`, `encrypted_content` (Fernet-encrypted bytes/base64), `extraction_status`, `source_provider`, `status`, `correlation_id` |
| 8 | `financial_records` | `id`, `application_id` (FK), `document_id` (FK nullable), `assessment_year`, `gross_total_income`, `taxable_income`, `total_deductions`, `filing_status`, `extraction_confidence`, `encrypted_payload` (Fernet-encrypted full breakdown: income sources, deductions, disclosures, source refs), `indicators_json` (latest computed HLV/PIR/CAGR with formula/inputs/rule_version), `status`, `correlation_id` |
| 9 | `medical_records` | `id`, `application_id` (FK), `abha_consent_id` (FK), `provider_name`, `record_date`, `encrypted_payload` (Fernet-encrypted clinical observations, diagnoses, labs, medications, conflicts, missing info), `summary_text`, `risk_flags_json`, `status`, `correlation_id` |
| 10 | `questionnaire_responses` | `id`, `application_id` (FK), `template_version`, `questions_json`, `answers_json`, `ai_followups_json`, `validation_errors_json`, `is_complete`, `submitted_at`, `status`, `correlation_id` |
| 11 | `risk_assessments` | `id`, `application_id` (FK), `rule_version`, `overall_risk_tier`, `risk_score`, `indicators_json`, `rule_evaluations_json`, `inconsistencies_json`, `missing_evidence_json`, `explanation_narrative`, `evidence_references_json`, `status`, `correlation_id` |
| 12 | `underwriting_recommendations` | `id`, `application_id` (FK), `risk_assessment_id` (FK), `category`, `confidence_score`, `uncertainty_notes_json`, `supporting_evidence_json`, `unresolved_issues_json`, `recommended_actions_json`, `report_summary`, `requires_human_review`, `status`, `correlation_id` |
| 13 | `human_review_decisions` | `id`, `application_id` (FK), `recommendation_id` (FK), `reviewer_subject`, `reviewer_name`, `reviewer_role`, `decision`, `rationale`, `conditions_json`, `counter_offer_sum_assured`, `decided_at`, `status`, `correlation_id` |
| 14 | `audit_logs` | `id`, `application_id` (FK nullable), `actor_subject`, `actor_role`, `action`, `resource_type`, `resource_id`, `outcome`, `details_json` (PII-redacted), `correlation_id`, `status` |

## 3. Migrations & Security
- Initial Alembic migration (`backend/alembic/versions/0001_initial_underwriting_schema.py`) creates all 14 tables and indexes (`idx_events_app_seq`, `idx_consents_app_type`, `idx_steps_app_order`, `idx_execs_app_agent`).
- Encryption at rest uses `cryptography.fernet.Fernet` keyed from `UNDERWRITING_ENCRYPTION_KEY` (with deterministic dev fallback key clearly flagged as DEMO).
- Retention metadata and PII redaction apply before writing `audit_logs` or log output.
