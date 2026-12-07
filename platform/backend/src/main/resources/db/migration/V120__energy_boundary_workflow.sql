ALTER TABLE energy_boundary_metering ADD COLUMN input_source VARCHAR(500);
ALTER TABLE energy_boundary_metering ADD COLUMN utilization_source VARCHAR(500);
ALTER TABLE energy_boundary_metering ADD COLUMN loss_source VARCHAR(500);
ALTER TABLE energy_boundary_metering ADD COLUMN entry_mode VARCHAR(12);
ALTER TABLE energy_boundary_metering ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE energy_boundary_metering ADD COLUMN confirmed_by VARCHAR(64);
ALTER TABLE energy_boundary_metering ADD COLUMN confirmed_at DATETIME;
ALTER TABLE energy_boundary_metering ADD COLUMN alert_record_id BIGINT;

-- 保留工作版本，避免同一月份在确认后重新创建草稿时重用旧版本号。
CREATE TABLE energy_boundary_work (
  org_id             BIGINT        NOT NULL,
  period             VARCHAR(7)    NOT NULL,
  status             VARCHAR(12)   NOT NULL,
  version            INTEGER       NOT NULL,
  input_tce          DECIMAL(18,4),
  utilization_tce    DECIMAL(18,4),
  loss_tce           DECIMAL(18,4),
  tolerance_tce      DECIMAL(18,4),
  input_source       VARCHAR(500),
  utilization_source VARCHAR(500),
  loss_source        VARCHAR(500),
  entry_mode         VARCHAR(12)   NOT NULL,
  review_note        VARCHAR(500),
  updated_by         VARCHAR(64)   NOT NULL,
  updated_at         DATETIME      NOT NULL,
  PRIMARY KEY (org_id, period),
  CONSTRAINT fk_eb_work_org FOREIGN KEY (org_id) REFERENCES org(id),
  CONSTRAINT chk_eb_work_status CHECK (status IN ('draft', 'submitted', 'confirmed')),
  CONSTRAINT chk_eb_work_values CHECK (
    input_tce >= 0 AND utilization_tce >= 0 AND loss_tce >= 0 AND tolerance_tce >= 0
  )
);
