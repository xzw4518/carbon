CREATE TABLE supplier_activity_month (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    supplier_id BIGINT NOT NULL,
    period VARCHAR(7) NOT NULL,
    material_code VARCHAR(64) NOT NULL,
    material_name VARCHAR(120) NOT NULL,
    material_qty DECIMAL(18,4) NOT NULL,
    material_unit VARCHAR(32) NOT NULL,
    material_evidence VARCHAR(512) NOT NULL,
    source_party VARCHAR(120) NOT NULL,
    source_method VARCHAR(16) NOT NULL,
    status VARCHAR(16) NOT NULL,
    version INT NOT NULL,
    saved_by VARCHAR(64) NOT NULL,
    saved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    submitted_by VARCHAR(64),
    submitted_at DATETIME,
    reviewed_by VARCHAR(64),
    reviewed_at DATETIME,
    review_note VARCHAR(1000),
    CONSTRAINT uq_supplier_activity UNIQUE (org_id, supplier_id, period, material_code),
    CONSTRAINT fk_supplier_activity_org FOREIGN KEY (org_id) REFERENCES org(id),
    CONSTRAINT fk_supplier_activity_supplier FOREIGN KEY (supplier_id) REFERENCES supplier(id)
);
CREATE INDEX ix_supplier_activity_month ON supplier_activity_month (org_id, period, status);

CREATE TABLE supplier_activity_energy (
    activity_id BIGINT NOT NULL,
    energy VARCHAR(64) NOT NULL,
    quantity DECIMAL(18,4) NOT NULL,
    unit VARCHAR(32) NOT NULL,
    evidence VARCHAR(512) NOT NULL,
    PRIMARY KEY (activity_id, energy),
    CONSTRAINT fk_supplier_activity_energy FOREIGN KEY (activity_id) REFERENCES supplier_activity_month(id)
);
