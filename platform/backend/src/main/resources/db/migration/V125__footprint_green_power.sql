CREATE TABLE footprint_green_evidence (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    serial VARCHAR(100) NOT NULL,
    kind VARCHAR(16) NOT NULL,
    period VARCHAR(7) NOT NULL,
    quantity DECIMAL(18,4) NOT NULL,
    source_ref VARCHAR(512) NOT NULL,
    state VARCHAR(12) NOT NULL,
    approved_quantity DECIMAL(18,4),
    imported_by VARCHAR(64) NOT NULL,
    imported_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewer VARCHAR(64),
    reviewed_at DATETIME,
    review_note VARCHAR(1000),
    version INT NOT NULL,
    CONSTRAINT uq_fp_green_serial UNIQUE (org_id, serial),
    CONSTRAINT fk_fp_green_evidence_org FOREIGN KEY (org_id) REFERENCES org(id)
);
CREATE INDEX ix_fp_green_month ON footprint_green_evidence (org_id, period);

CREATE TABLE footprint_green_trial (
    footprint_id BIGINT NOT NULL PRIMARY KEY,
    org_id BIGINT NOT NULL,
    footprint_version INT NOT NULL,
    version INT NOT NULL,
    period VARCHAR(7) NOT NULL,
    usage_mwh DECIMAL(18,4) NOT NULL,
    original_factor DECIMAL(18,8) NOT NULL,
    green_factor DECIMAL(18,8) NOT NULL,
    usage_basis VARCHAR(512) NOT NULL,
    factor_basis VARCHAR(512) NOT NULL,
    batch_qty DECIMAL(18,4) NOT NULL,
    output_unit VARCHAR(16) NOT NULL,
    original_total DECIMAL(12,4) NOT NULL,
    original_make DECIMAL(12,4) NOT NULL,
    covered_mwh DECIMAL(18,4) NOT NULL,
    deduction DECIMAL(18,6) NOT NULL,
    adjusted_total DECIMAL(18,6) NOT NULL,
    cancelled BOOLEAN NOT NULL DEFAULT FALSE,
    saved_by VARCHAR(64) NOT NULL,
    saved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_fp_green_trial_footprint FOREIGN KEY (footprint_id) REFERENCES product_footprint(id),
    CONSTRAINT fk_fp_green_trial_org FOREIGN KEY (org_id) REFERENCES org(id)
);

CREATE TABLE footprint_green_allocation (
    footprint_id BIGINT NOT NULL,
    evidence_id BIGINT NOT NULL,
    used_mwh DECIMAL(18,4) NOT NULL,
    PRIMARY KEY (footprint_id, evidence_id),
    CONSTRAINT fk_fp_green_alloc_trial FOREIGN KEY (footprint_id) REFERENCES footprint_green_trial(footprint_id),
    CONSTRAINT fk_fp_green_alloc_evidence FOREIGN KEY (evidence_id) REFERENCES footprint_green_evidence(id)
);
CREATE INDEX ix_fp_green_alloc_evidence ON footprint_green_allocation (evidence_id);
