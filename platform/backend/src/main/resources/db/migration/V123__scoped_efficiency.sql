CREATE TABLE efficiency_benchmark_month (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    period VARCHAR(7) NOT NULL,
    kind VARCHAR(12) NOT NULL,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(120) NOT NULL,
    output_qty DECIMAL(18,4) NOT NULL,
    output_unit VARCHAR(32) NOT NULL,
    target DECIMAL(18,8) NOT NULL,
    output_evidence VARCHAR(512) NOT NULL,
    target_evidence VARCHAR(512) NOT NULL,
    version INT NOT NULL,
    CONSTRAINT uk_efficiency_scope UNIQUE (org_id, period, kind, code),
    CONSTRAINT fk_efficiency_org FOREIGN KEY (org_id) REFERENCES org(id)
);

CREATE TABLE efficiency_benchmark_meter (
    benchmark_id BIGINT NOT NULL,
    device_id BIGINT NOT NULL,
    PRIMARY KEY (benchmark_id, device_id),
    CONSTRAINT fk_efficiency_meter_benchmark FOREIGN KEY (benchmark_id) REFERENCES efficiency_benchmark_month(id),
    CONSTRAINT fk_efficiency_meter_device FOREIGN KEY (device_id) REFERENCES device(id)
);

CREATE TABLE efficiency_optimization_task (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    benchmark_id BIGINT NOT NULL,
    period VARCHAR(7) NOT NULL,
    snapshot TEXT NOT NULL,
    state VARCHAR(16) NOT NULL,
    version INT NOT NULL,
    plan VARCHAR(1000) NOT NULL,
    submitted_by VARCHAR(64) NOT NULL,
    submitter_id BIGINT NOT NULL,
    submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decided_by VARCHAR(64),
    decided_at DATETIME,
    decision_note VARCHAR(1000),
    executed_on DATE,
    recorded_by VARCHAR(64),
    recorded_at DATETIME,
    execution_note VARCHAR(1000),
    execution_evidence VARCHAR(512),
    actual_saving_tce DECIMAL(18,4),
    CONSTRAINT fk_efficiency_task_org FOREIGN KEY (org_id) REFERENCES org(id),
    CONSTRAINT fk_efficiency_task_benchmark FOREIGN KEY (benchmark_id) REFERENCES efficiency_benchmark_month(id)
);
CREATE INDEX idx_efficiency_task_month ON efficiency_optimization_task (org_id, period);
CREATE INDEX idx_efficiency_task_scope ON efficiency_optimization_task (org_id, benchmark_id);
