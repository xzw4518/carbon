-- 历史记录缺少触发时条件，禁止按现有规则回填。
ALTER TABLE alert_record ADD COLUMN trigger_op VARCHAR(16) NULL;
