package com.carbonbal.analysis;

import com.carbonbal.auth.CurrentUser;
import com.carbonbal.product.Supplier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 覆盖仅表示同一供应商有已核查的采集记录，不表示该产品足迹已经认证。 */
@Component
class SupplierCoverage {
    private final JdbcTemplate jdbc;

    SupplierCoverage(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    Map<Long, Integer> approved(Integer year) {
        Map<Long, Integer> counts = new HashMap<>();
        jdbc.query("""
                select supplier_id, count(*) as approved_count from supplier_activity_month
                where org_id = ? and status = 'approved' and period like ? group by supplier_id
                """, rs -> {
            counts.put(rs.getLong("supplier_id"), rs.getInt("approved_count"));
        }, CurrentUser.orgId(), year == null ? "%" : year + "-%");
        return counts;
    }

    private record Scope(String unit, String boundary) {}

    static List<AnalysisDtos.Kpi> summary(List<Supplier> rows, Map<Long, Integer> approved) {
        long groups = rows.stream().map(s -> new Scope(s.getFpUnit(), s.getTarget())).distinct().count();
        long covered = rows.stream().filter(s -> approved.containsKey(s.getId())).count();
        long roots = rows.stream().filter(s -> "一级".equals(s.getLevel())).count();
        return List.of(new AnalysisDtos.Kpi("供应商", String.valueOf(rows.size()), "家", "当前筛选范围"),
                new AnalysisDtos.Kpi("单位与边界分组", String.valueOf(groups), "组", "单位足迹不直接求和"),
                new AnalysisDtos.Kpi("采集核查覆盖", covered + " / " + rows.size(), "家", "有已核查活动记录的供应商"),
                new AnalysisDtos.Kpi("一级供应商", String.valueOf(roots), "家", "二级及以下 " + (rows.size() - roots) + " 家"));
    }
}
