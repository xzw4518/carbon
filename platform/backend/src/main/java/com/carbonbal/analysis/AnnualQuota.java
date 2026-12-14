package com.carbonbal.analysis;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.carbonbal.asset.CarbonAsset;
import com.carbonbal.asset.CarbonAssetMapper;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.quota.QuotaYear;
import com.carbonbal.quota.QuotaYearMapper;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.List;
import java.util.Objects;

@Component
class AnnualQuota {
    private final QuotaYearMapper years;
    private final CarbonAssetMapper assets;

    AnnualQuota(QuotaYearMapper years, CarbonAssetMapper assets) {
        this.years = years;
        this.assets = assets;
    }

    record Basis(BigDecimal registered, BigDecimal estimated) {
        BigDecimal total() { return registered != null ? registered : estimated == null ? BigDecimal.ZERO : estimated; }
        String label() { return registered != null ? "年度履约登记" : estimated != null ? "未登记，按资产推算" : "未登记，暂无可用资产"; }
        BigDecimal difference() {
            return registered == null || estimated == null ? null : registered.subtract(estimated);
        }
    }

    Basis forYear(int year) {
        long org = CurrentUser.orgId();
        QuotaYear row = years.selectOne(Wrappers.<QuotaYear>lambdaQuery()
                .eq(QuotaYear::getOrgId, org).eq(QuotaYear::getDisabled, 0).eq(QuotaYear::getQuotaYear, year));
        List<CarbonAsset> list = assets.selectList(Wrappers.<CarbonAsset>lambdaQuery()
                .eq(CarbonAsset::getOrgId, org).eq(CarbonAsset::getDisabled, 0)
                .eq(CarbonAsset::getAssetYear, year));
        BigDecimal estimate = list.stream().filter(a -> a.getName() != null && a.getName().contains("碳配额"))
                .map(CarbonAsset::getQty).filter(Objects::nonNull).reduce(BigDecimal::add).orElse(null);
        if (estimate == null || estimate.signum() <= 0) {
            estimate = list.stream().filter(a -> "配额资产".equals(a.getType()))
                    .map(CarbonAsset::getQty).filter(Objects::nonNull).reduce(BigDecimal::add).orElse(null);
        }
        return new Basis(row == null ? null : row.getTotalQty(), estimate);
    }
}
