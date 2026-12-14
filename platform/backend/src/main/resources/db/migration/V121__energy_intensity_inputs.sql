CREATE TABLE industrial_value_added (
    org_id BIGINT NOT NULL,
    period VARCHAR(7) NOT NULL,
    amount_wan DECIMAL(18,4) NOT NULL,
    evidence VARCHAR(512) NOT NULL,
    version INT NOT NULL,
    PRIMARY KEY (org_id, period)
);

CREATE TABLE product_energy_basis (
    org_id BIGINT NOT NULL,
    period VARCHAR(7) NOT NULL,
    product_id BIGINT NOT NULL,
    energy_tce DECIMAL(18,4) NOT NULL,
    method VARCHAR(16) NOT NULL,
    evidence VARCHAR(512) NOT NULL,
    version INT NOT NULL,
    PRIMARY KEY (org_id, period, product_id)
);
