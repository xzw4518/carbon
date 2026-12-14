CREATE TABLE energy_budget_adjustment (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    period VARCHAR(7) NOT NULL,
    base_version INT NOT NULL,
    previous_energy DECIMAL(18,4),
    previous_carbon DECIMAL(18,4),
    proposed_energy DECIMAL(18,4),
    proposed_carbon DECIMAL(18,4),
    evidence VARCHAR(512) NOT NULL,
    reason VARCHAR(1000) NOT NULL,
    status VARCHAR(16) NOT NULL,
    version INT NOT NULL,
    applicant_id BIGINT NOT NULL,
    applicant VARCHAR(64) NOT NULL,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewer VARCHAR(64),
    reviewed_at DATETIME,
    decision VARCHAR(1000),
    effective_version INT,
    CONSTRAINT fk_budget_adjustment_month FOREIGN KEY (org_id, period)
        REFERENCES energy_budget_month (org_id, period)
);
CREATE INDEX idx_budget_adjustment_month ON energy_budget_adjustment (org_id, period, status);
