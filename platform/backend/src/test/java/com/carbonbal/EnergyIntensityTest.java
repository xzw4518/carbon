package com.carbonbal;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

class EnergyIntensityTest extends ApiTestSupport {
    private static final String PATH = "/api/analysis/energy-intensity";

    @Test
    @Transactional
    void computesThreeIntensitiesFromExplicitSourcesAndRejectsOverlappingAttribution() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        Long device = jdbc.queryForObject("select min(id) from device where org_id = 1 and energy_type = '外购电力'", Long.class);
        jdbc.update("""
                insert into device_reading(org_id, device_id, ts, qty, unit, rate, source, status, created_by)
                values (1, ?, ?, 100, 'MWh', 1, '手工', '正常', 'TST-强度')
                """, device, Timestamp.valueOf("2024-01-08 10:00:00"));
        jdbc.update("""
                insert into production_value(org_id, period, product_id, product_name, output_value, unit, qty, qty_unit)
                values (1, '2024-01', 1, 'TST-产品', 20, '万元', 5, '吨')
                """);
        Resp before = call(get(PATH).param("from", "2024-01").param("to", "2024-01"), admin, null);
        assertThat(before.http()).isEqualTo(200);
        assertThat(before.body().path("totalOutputIntensity").decimalValue()).isEqualByComparingTo("0.6145");
        assertThat(before.body().hasNonNull("totalValueAddedIntensity")).isFalse();
        assertThat(before.body().path("products").get(0).hasNonNull("intensity")).isFalse();
        assertThat(call(put(PATH + "/2024-01/value-added"), admin,
                Map.of("amount", 10, "evidence", "TST-财务台账", "version", 0)).http()).isEqualTo(200);
        assertThat(call(put(PATH + "/2024-01/products/1"), admin,
                Map.of("amount", 20, "method", "metered", "evidence", "TST-设备", "version", 0)).http()).isEqualTo(400);
        Resp saved = call(put(PATH + "/2024-01/products/1"), admin,
                Map.of("amount", 4, "method", "allocated", "evidence", "TST-分摊记录", "version", 0));
        assertThat(saved.http()).isEqualTo(200);
        assertThat(saved.body().path("totalValueAddedIntensity").decimalValue()).isEqualByComparingTo("1.2290");
        assertThat(saved.body().path("products").get(0).path("intensity").decimalValue()).isEqualByComparingTo("0.8000");
        assertThat(saved.body().path("months").get(0).path("products").get(0).path("basis").path("evidence").asText())
                .isEqualTo("TST-分摊记录");
        assertThat(call(put(PATH + "/2024-01/value-added"), admin,
                Map.of("amount", 12, "evidence", "TST-过期表单", "version", 0)).http()).isEqualTo(409);
        Resp partial = call(get(PATH).param("from", "2024-01").param("to", "2024-02"), admin, null);
        assertThat(partial.body().hasNonNull("totalOutputIntensity")).isFalse();
        assertThat(partial.body().path("products").get(0).hasNonNull("intensity")).isFalse();
    }

    @Test
    @Transactional
    void monthlyLedgerChecksNeverChangeTheSelectedSourceOrRevealRestrictedTotals() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        jdbc.update("""
                insert into total_value(org_id, period, name, output_value, unit, qty, qty_unit)
                values (1,'2023-01','TST-全厂',90,'万元',4,'吨'), (1,'2023-02','TST-全厂',23,'万元',4,'吨'),
                       (1,'2023-04','TST-全厂',18,'万元',4,'吨')
                """);
        jdbc.update("""
                insert into production_value(org_id, period, product_id, product_name, output_value, unit, qty, qty_unit)
                values (1,'2023-01',1,'TST-产品',100,'万元',4,'吨'), (1,'2023-04',1,'TST-产品',150,'元',4,'吨')
                """);
        var months = call(get(PATH).param("from","2023-01").param("to","2023-04"),admin,null).body().path("months");
        assertThat(months.get(0).at("/outputCheck/differenceWan").decimalValue()).isEqualByComparingTo("10");
        assertThat(months.get(0).path("outputWan").decimalValue()).isEqualByComparingTo("100");
        assertThat(months.get(1).path("outputSource").asText()).isEqualTo("total");
        assertThat(months.get(2).path("outputSource").asText()).isEqualTo("missing");
        assertThat(months.get(3).path("outputSource").asText()).isEqualTo("unit_uncertain");
        assertThat(months.get(3).path("outputCheck").hasNonNull("differenceWan")).isFalse();
        String limited = limitedUser(java.util.List.of("report.energy","production.value"), true);
        Resp result = call(get(PATH).param("from","2023-01").param("to","2023-01"),limited,null);
        assertThat(result.http()).isEqualTo(200);
        assertThat(result.body().at("/months/0").hasNonNull("outputCheck")).isFalse();
        assertThat(call(get("/api/total-values"),limited,null).code()).isEqualTo("PAGE_FORBIDDEN");
    }

    @Test
    @Transactional
    void distinguishZeroMissingAndExcludedWithFuelScopedDrillDown() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        Long id = jdbc.queryForObject("select min(id) from device where org_id=1 and energy_type='外购电力'", Long.class);
        jdbc.update("""
                insert into device_reading(org_id,device_id,ts,qty,unit,rate,source,status,created_by)
                values (1,?,'2023-01-10 10:00:00',0,'MWh',1,'手工','正常','TST-覆盖'),
                       (1,?,'2023-01-11 10:00:00',500,'MWh',1,'手工','异常','TST-覆盖'),
                       (1,?,'2023-02-11 10:00:00',200,'MWh',1,'手工','异常','TST-覆盖')
                """,id,id,id);
        var result = call(get("/api/analysis/energy-consumption").param("from","2023-01")
                .param("to","2023-03"),admin,null).body();
        assertThat(result.at("/series/0/values/0").isNumber()).isTrue();
        assertThat(result.at("/series/0/values/0").decimalValue()).isEqualByComparingTo("0");
        assertThat(result.at("/series/0/values/1").isNull()).isTrue();
        assertThat(result.at("/readingCoverage/0/excluded").asInt()).isEqualTo(1);
        assertThat(result.at("/readingCoverage/0/latestIncluded").asText()).startsWith("2023-01-10");
        assertThat(result.at("/readingCoverage/1/excluded").asInt()).isEqualTo(1);
        assertThat(result.at("/readingCoverage/2/excluded").asInt(-1)).isZero();
        String endpoint = "/api/device-readings/page";
        for (String fuel : java.util.List.of("外购电力","天然气")) {
            var page = call(get(endpoint).param("from","2023-01-01T00:00:00").param("to","2023-03-31T23:59:59")
                    .param("fuel",fuel).param("status","正常").param("deviceId",id.toString()),admin,null);
            assertThat(page.body().path("total").asInt(-1)).isEqualTo(fuel.equals("外购电力") ? 1 : 0);
        }
        assertThat(call(get(endpoint).param("fuel","外购电力"),limitedUser(java.util.List.of("analysis.energy"), true),null).code()).isEqualTo("PAGE_FORBIDDEN");
    }

    @Test
    @Transactional
    void lossAnalysisUsesConfirmedDataAndLeavesMissingMonthsBlank() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        jdbc.update("""
                insert into energy_boundary_metering
                  (org_id, period, input_tce, utilization_tce, loss_tce, tolerance_tce, simulated, created_by)
                values (1, '2024-02', 100, 82, 12, 0.05, false, 'TST-损失')
                """);
        Resp result = call(get("/api/analysis/energy-flow/monthly").param("from", "2024-02").param("to", "2024-03"), admin, null);
        assertThat(result.http()).isEqualTo(200);
        var months = result.body().path("months");
        var published = months.get(0).path("published");
        assertThat(published.path("utilizationRate").decimalValue()).isEqualByComparingTo("82");
        assertThat(published.path("lossRate").decimalValue()).isEqualByComparingTo("12");
        assertThat(published.path("differenceTce").decimalValue()).isEqualByComparingTo("6");
        assertThat(months.get(1).hasNonNull("published")).isFalse();
    }
}
