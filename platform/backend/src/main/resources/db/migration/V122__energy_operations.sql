CREATE TABLE energy_flow_stage (
    org_id BIGINT NOT NULL,
    period VARCHAR(7) NOT NULL,
    stage VARCHAR(16) NOT NULL,
    boundary_revision INT NOT NULL,
    input_tce DECIMAL(18,4) NOT NULL,
    output_tce DECIMAL(18,4) NOT NULL,
    loss_tce DECIMAL(18,4) NOT NULL,
    method VARCHAR(16) NOT NULL,
    evidence VARCHAR(512) NOT NULL,
    version INT NOT NULL,
    PRIMARY KEY (org_id, period, stage),
    CONSTRAINT fk_energy_flow_stage_org FOREIGN KEY (org_id) REFERENCES org(id)
);

CREATE TABLE energy_cost_month (
    org_id BIGINT NOT NULL,
    period VARCHAR(7) NOT NULL,
    fuel VARCHAR(32) NOT NULL,
    invoice_yuan DECIMAL(18,4),
    price_yuan DECIMAL(18,4),
    fixed_yuan DECIMAL(18,4),
    evidence VARCHAR(512) NOT NULL,
    version INT NOT NULL,
    PRIMARY KEY (org_id, period, fuel),
    CONSTRAINT fk_energy_cost_month_org FOREIGN KEY (org_id) REFERENCES org(id)
);

CREATE TABLE energy_budget_month (
    org_id BIGINT NOT NULL,
    period VARCHAR(7) NOT NULL,
    energy_tce DECIMAL(18,4),
    carbon_tco2e DECIMAL(18,4),
    evidence VARCHAR(512) NOT NULL,
    version INT NOT NULL,
    PRIMARY KEY (org_id, period),
    CONSTRAINT fk_energy_budget_month_org FOREIGN KEY (org_id) REFERENCES org(id)
);
