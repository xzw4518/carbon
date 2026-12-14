CREATE TABLE budget_responsibility_department (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(120) NOT NULL,
    CONSTRAINT uq_budget_department UNIQUE (org_id, code),
    CONSTRAINT fk_budget_department_org FOREIGN KEY (org_id) REFERENCES org(id)
);

CREATE TABLE energy_budget_decomposition (
    org_id BIGINT NOT NULL,
    period VARCHAR(7) NOT NULL,
    effective_version INT NOT NULL,
    plan TEXT NOT NULL,
    PRIMARY KEY (org_id, period),
    CONSTRAINT fk_budget_decomposition_budget FOREIGN KEY (org_id, period)
        REFERENCES energy_budget_month(org_id, period)
);

CREATE TABLE energy_budget_adjustment_decomposition (
    adjustment_id BIGINT NOT NULL PRIMARY KEY,
    previous_plan TEXT,
    proposed_plan TEXT NOT NULL,
    CONSTRAINT fk_budget_decomposition_approval FOREIGN KEY (adjustment_id)
        REFERENCES energy_budget_adjustment(id)
);
