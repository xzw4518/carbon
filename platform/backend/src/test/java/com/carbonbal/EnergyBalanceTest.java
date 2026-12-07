package com.carbonbal;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

class EnergyBalanceTest extends ApiTestSupport {
    private static final String PATH = "/api/analysis/energy-balance";

    @Test
    @Transactional
    void normalReadingsMatchEnergyQueryAndMissingBalanceStaysUnknown() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        Long device = jdbc.queryForObject("select min(id) from device where org_id = 1 and energy_type = '外购电力'", Long.class);
        reading(device, "2024-03-10 12:00:00", 0, "正常");
        reading(device, "2024-04-10 12:00:00", 100, "正常");
        reading(device, "2024-04-11 12:00:00", 1000, "异常");
        jdbc.update("""
                insert into production_value(org_id, period, product_id, product_name, output_value, unit, qty, qty_unit)
                values (1, '2024-04', 1, 'TST-历史单位', 10000, '元', 1, '吨')
                """);
        jdbc.update("""
                insert into total_value(org_id, period, name, qty, qty_unit, output_value, unit)
                values (1, '2024-04', 'TST-同月总值', 1, '吨', 5, '万元')
                """);
        Resp result = call(get(PATH).param("from", "2024-03").param("to", "2024-05"), admin, null);
        assertThat(result.http()).isEqualTo(200);
        JsonNode body = result.body();
        assertThat(body.path("totalTce").decimalValue()).isEqualByComparingTo("12.29");
        JsonNode comparison = call(get("/api/analysis/energy-consumption")
                .param("from", "2024-03").param("to", "2024-05"), admin, null).body();
        assertThat(new BigDecimal(comparison.path("kpis").get(0).path("value").asText())).isEqualByComparingTo("12.29");
        assertThat(body.path("balance").path("status").asText()).isEqualTo("data_required");
        assertThat(body.path("demoMonths").isEmpty()).isTrue();
        assertThat(body.path("balance").hasNonNull("differenceTce")).isFalse();
        assertThat(body.path("balance").hasNonNull("lossTce")).isFalse();
        assertThat(body.path("months").get(0).path("tce").decimalValue()).isZero();
        assertThat(body.path("months").get(1).path("outputStatus").asText()).isEqualTo("unit_uncertain");
        assertThat(body.path("months").get(2).hasNonNull("tce")).isFalse();
        assertThat(body.hasNonNull("intensity")).isFalse();
        assertThat(body.path("fuels").get(0).path("excluded").asInt()).isEqualTo(1);
        assertThat(body.path("suggestions").toString()).contains("外购电力占比较高", "补核能源读数", "核查产值与金额单位");
    }

    @Test
    @Transactional
    void totalOutputFallbackAndScopeValidation() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        Long device = jdbc.queryForObject("select min(id) from device where org_id = 1 and energy_type = '外购电力'", Long.class);
        reading(device, "2024-06-08 10:00:00", 100, "正常");
        jdbc.update("""
                insert into total_value(org_id, period, name, qty, qty_unit, output_value, unit)
                values (1, '2024-06', 'TST-万元总值', 1, '吨', 10, '万元')
                """);
        Resp result = call(get(PATH).param("from", "2024-06").param("to", "2024-06"), admin, null);
        assertThat(result.http()).isEqualTo(200);
        assertThat(result.body().path("intensity").decimalValue()).isEqualByComparingTo("1.2290");
        jdbc.update("insert into energy_boundary_metering"
                        + " (org_id, period, input_tce, utilization_tce, loss_tce, tolerance_tce, simulated, created_by)"
                        + " values (1, '2024-06', 8, 6, 1, 0.05, true, 'TST-能效')");
        JsonNode balance = call(get(PATH).param("from", "2024-06").param("to", "2024-06"), admin, null)
                .body().path("balance");
        assertThat(balance.path("status").asText()).isEqualTo("warning");
        assertThat(balance.path("differenceTce").decimalValue()).isEqualByComparingTo("1");
        assertThat(balance.path("demonstration").asBoolean()).isTrue();
        assertThat(result.body().path("months").get(0).path("outputStatus").asText()).isEqualTo("total");
        assertThat(call(get(PATH).param("from", "2024-06").param("to", "2024-05"), admin, null).http()).isEqualTo(400);
        assertThat(call(get(PATH).param("from", "2023-01").param("to", "2025-01"), admin, null).http()).isEqualTo(400);
    }

    private void reading(long device, String timestamp, int qty, String status) {
        jdbc.update("""
                insert into device_reading(org_id, device_id, ts, qty, unit, rate, source, status, created_by)
                values (1, ?, ?, ?, 'MWh', 1, '手工', ?, 'TST-能效')
                """, device, Timestamp.valueOf(timestamp), qty, status);
    }
}
