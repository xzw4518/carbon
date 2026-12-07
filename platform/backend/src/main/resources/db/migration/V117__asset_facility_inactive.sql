-- 停用与软删除独立，已有记录默认为启用。
ALTER TABLE carbon_asset ADD COLUMN inactive TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE facility ADD COLUMN inactive TINYINT(1) NOT NULL DEFAULT 0;
