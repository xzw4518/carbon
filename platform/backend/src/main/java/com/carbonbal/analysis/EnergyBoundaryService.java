package com.carbonbal.analysis;

import com.carbonbal.analysis.AnalysisDtos.Balance;
import com.carbonbal.analysis.AnalysisDtos.EnergySuggestion;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
class EnergyBoundaryService {
    static final String SIMULATED_ALERT_TITLE = "演示：能量平衡差额超出容差";
    static final String ALERT_TITLE = "能量平衡差额超出容差";
    private static final Metering MISSING = new Metering(null, null, null);
    private final JdbcTemplate jdbc;

    EnergyBoundaryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    Balance balance(long orgId, AnalysisSupport.Range range, List<EnergySuggestion> suggestions) {
        List<MonthlyMetering> rows = jdbc.query("""
                select period, input_tce, utilization_tce, loss_tce, tolerance_tce, simulated
                from energy_boundary_metering
                where org_id = ? and period between ? and ?
                """, (rs, n) -> new MonthlyMetering(rs.getString("period"),
                new Metering(rs.getBigDecimal("input_tce"), rs.getBigDecimal("utilization_tce"), rs.getBigDecimal("loss_tce")),
                rs.getBigDecimal("tolerance_tce"), rs.getBoolean("simulated")),
                orgId, range.from().toString(), range.to().toString());
        Map<String, MonthlyMetering> byPeriod = new HashMap<>();
        rows.forEach(row -> byPeriod.put(row.period(), row));

        Metering total = new Metering(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO);
        int warnings = 0;
        for (YearMonth month : range.months()) {
            MonthlyMetering row = byPeriod.get(month.toString());
            total = total.plus(row == null ? MISSING : row.metering());
            if (row == null || !row.metering().exceeds(row.tolerance())) continue;

            warnings++;
            suggestions.add(new EnergySuggestion("data", row.simulated() ? SIMULATED_ALERT_TITLE : ALERT_TITLE,
                    row.period(), row.metering().difference().abs(), row.tolerance(), "tce", null,
                    "按本期计量的平衡差额绝对值与容差比较。",
                    "对照当月预警记录，核查总表和分表的时间区间。", "alerts"));
        }
        String status = !total.complete() ? "data_required" : warnings > 0 ? "warning" : "closed";
        return new Balance(status, total.input(), total.utilization(), total.loss(),
                total.complete() ? total.difference() : null, rows.stream().anyMatch(MonthlyMetering::simulated), warnings);
    }

    private record MonthlyMetering(String period, Metering metering, BigDecimal tolerance, boolean simulated) {}

    record Metering(BigDecimal input, BigDecimal utilization, BigDecimal loss) {
        boolean complete() {
            return input != null && utilization != null && loss != null;
        }

        boolean exceeds(BigDecimal tolerance) {
            return complete() && difference().abs().compareTo(tolerance) > 0;
        }

        BigDecimal difference() {
            return input.subtract(utilization).subtract(loss);
        }

        Metering plus(Metering other) {
            return new Metering(sum(input, other.input), sum(utilization, other.utilization), sum(loss, other.loss));
        }

        private static BigDecimal sum(BigDecimal first, BigDecimal second) {
            return first == null || second == null ? null : first.add(second);
        }
    }
}
