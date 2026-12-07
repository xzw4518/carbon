CREATE TABLE energy_boundary_metering (
  org_id          BIGINT        NOT NULL,
  period          VARCHAR(7)    NOT NULL,
  input_tce       DECIMAL(18,4),
  utilization_tce DECIMAL(18,4),
  loss_tce        DECIMAL(18,4),
  tolerance_tce   DECIMAL(18,4) NOT NULL,
  simulated       BOOLEAN      NOT NULL DEFAULT FALSE,
  created_by      VARCHAR(64)  NOT NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (org_id, period),
  CONSTRAINT fk_eb_metering_org FOREIGN KEY (org_id) REFERENCES org(id),
  CONSTRAINT chk_eb_metering_values CHECK (
    input_tce >= 0 AND utilization_tce >= 0 AND loss_tce >= 0 AND tolerance_tce >= 0
  )
);
