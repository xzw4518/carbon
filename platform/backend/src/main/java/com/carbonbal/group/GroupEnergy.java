package com.carbonbal.group;

import com.carbonbal.common.EnergyMath;
import com.carbonbal.device.DeviceReading;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeSet;
import java.util.stream.IntStream;

/** 只接收 GroupService 已鉴权的企业。逐条折标后累加，实物量不跨品种求和。 */
final class GroupEnergy {
    private final Map<String, BigDecimal> quantities = new LinkedHashMap<>();
    private final TreeSet<Integer> months = new TreeSet<>();
    private BigDecimal total = BigDecimal.ZERO;
    private int excluded;

    BigDecimal addToRow(JdbcTemplate jdbc, long orgId, int year, Map<String, Object> row) {
        LocalDate start = LocalDate.of(year, 1, 1);
        jdbc.query("""
                select r.ts, r.qty, r.rate, r.status, d.energy_type
                from device_reading r left join device d on d.org_id = r.org_id and d.id = r.device_id
                where r.org_id = ? and r.ts >= ? and r.ts < ? order by r.ts
                """, rs -> {
            String fuel = rs.getString("energy_type");
            DeviceReading reading = new DeviceReading();
            reading.setStatus(rs.getString("status"));
            reading.setQty(rs.getBigDecimal("qty"));
            reading.setRate(rs.getBigDecimal("rate"));
            if (!EnergyMath.usable(reading, fuel)) {
                excluded++;
                return;
            }
            months.add(rs.getDate("ts").toLocalDate().getMonthValue());
            BigDecimal activity = EnergyMath.activity(reading);
            quantities.merge(fuel, activity, BigDecimal::add);
            total = total.add(EnergyMath.tce(fuel, activity));
        }, orgId, start, start.plusYears(1));
        LocalDate today = LocalDate.now();
        int end = year < today.getYear() ? 12 : year == today.getYear() ? today.getMonthValue() : 0;
        row.put("missingMonths", IntStream.rangeClosed(1, end).filter(m -> !months.contains(m)).boxed().toList());
        row.put("excluded", excluded);
        row.put("activities", quantities.entrySet().stream().map(entry ->
                Map.of("fuel", entry.getKey(), "qty", entry.getValue(), "unit", EnergyMath.unit(entry.getKey()))).toList());
        return quantities.isEmpty() ? null : total;
    }
}
