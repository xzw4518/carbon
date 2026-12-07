-- 设备停用可恢复，软删除单独标记。设备主键全局唯一，接受未记录租户的旧审计。
ALTER TABLE device ADD COLUMN deleted BOOLEAN NOT NULL DEFAULT FALSE;

-- 删除和审计同事务提交。仅凭编码后缀不能区分软删除与合法设备编码。
UPDATE device
SET deleted = TRUE, disabled = TRUE
WHERE EXISTS (
    SELECT 1 FROM audit_log a
    WHERE a.entity = 'device' AND a.action = 'delete'
      AND a.entity_id = CONCAT('', device.id)
      AND (a.org_id = device.org_id OR a.org_id IS NULL)
) OR EXISTS (
    SELECT 1 FROM audit_log_archive a
    WHERE a.entity = 'device' AND a.action = 'delete'
      AND a.entity_id = CONCAT('', device.id)
      AND (a.org_id = device.org_id OR a.org_id IS NULL)
);
