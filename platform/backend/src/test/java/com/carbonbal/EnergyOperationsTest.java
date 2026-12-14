package com.carbonbal;

import com.carbonbal.device.DeviceReading;
import com.carbonbal.device.DeviceReadingMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

class EnergyOperationsTest extends ApiTestSupport {
    private static final String PERIOD = "2024-08";
    @Autowired private DeviceReadingMapper readings;

    @Test
    @Transactional
    void stageRatiosAndContinuityUseTheConfirmedBoundaryRevision() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String path = "/api/analysis/energy-flow/stages";
        Map<String, Object> conversion = Map.of("inputTce", 100, "outputTce", 80, "lossTce", 12,
                "method", "metered", "evidence", "TST-转换表计", "boundaryRevision", 1, "version", 0);
        assertThat(call(put(path + "/" + PERIOD + "/conversion"), admin, conversion).http()).isEqualTo(400);
        jdbc.update("""
                insert into energy_boundary_metering (org_id, period, input_tce, utilization_tce, loss_tce,
                    tolerance_tce, revision, simulated, created_by)
                values (1, ?, 100, 72, 20, 0.1, 1, false, 'TST-计量')
                """, PERIOD);
        assertThat(call(put(path + "/" + PERIOD + "/conversion"), admin, conversion).http()).isEqualTo(200);
        var response = call(put(path + "/" + PERIOD + "/distribution"), admin,
                Map.of("inputTce", 77, "outputTce", 70, "lossTce", 7, "method", "estimated",
                        "evidence", "TST-输配估算", "boundaryRevision", 1, "version", 0));
        assertThat(response.http()).isEqualTo(200);
        var stages = response.body().path("months").get(0).path("stages");
        assertThat(stages.get(0).path("efficiency").decimalValue()).isEqualByComparingTo("80");
        assertThat(stages.get(0).path("lossRate").decimalValue()).isEqualByComparingTo("12");
        assertThat(stages.get(0).path("gapTce").decimalValue()).isEqualByComparingTo("8");
        assertThat(stages.get(1).path("upstreamGapTce").decimalValue()).isEqualByComparingTo("3");
        jdbc.update("update energy_boundary_metering set revision=2 where org_id=1 and period=?", PERIOD);
        var stale = call(get(path).param("from", PERIOD).param("to", PERIOD), admin, null)
                .body().path("months").get(0).path("stages").get(0);
        assertThat(stale.path("status").asText()).isEqualTo("stale");
        assertThat(stale.hasNonNull("efficiency")).isFalse();
        assertThat(stale.path("fact").path("evidence").asText()).isEqualTo("TST-转换表计");
        assertThat(call(put(path + "/" + PERIOD + "/conversion"), admin, conversion).http()).isEqualTo(409);
        jdbc.update("insert into accounting_period (org_id,period,status,total,calc_version) values (1,?,'approved',25,1)", PERIOD);
        var rejected = call(put(path + "/" + PERIOD + "/conversion"), admin, conversion);
        assertThat(rejected.http()).isEqualTo(409);
        assertThat(rejected.body().path("message").asText()).contains("核算期已锁定或批准");
    }

    @Test
    @Transactional
    void costsUseValidActivityAndNeverSubstituteAnEstimateForTheInvoice() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String filler = login("filler", "Test@2026!Pass");
        String path = "/api/analysis/strategy/costs";
        reading("正常", "2024-08-17 10:00:00");
        var saved = call(put(path + "/" + PERIOD), admin, Map.of("fuel", "外购电力", "priceYuan", 40,
                "fixedYuan", 150, "invoiceYuan", 5000, "evidence", "TST-发票与费率", "version", 0));
        assertThat(saved.http()).isEqualTo(200);
        var row = saved.body().path("rows").get(0);
        assertThat(row.path("estimatedYuan").decimalValue()).isEqualByComparingTo("4150");
        assertThat(row.path("differenceYuan").decimalValue()).isEqualByComparingTo("850");
        reading("异常", "2024-08-18 10:00:00");
        var incomplete = call(get(path).param("from", PERIOD).param("to", PERIOD), admin, null).body().path("rows").get(0);
        assertThat(incomplete.hasNonNull("estimatedYuan")).isFalse();
        assertThat(incomplete.path("fact").path("invoiceYuan").decimalValue()).isEqualByComparingTo("5000");
        assertThat(call(get(path), filler, null).http()).isEqualTo(403);
    }

    @Test
    @Transactional
    void budgetsCompareOnlyConfirmedActualsAndAllowAnExplicitZeroLimit() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String path = "/api/energy-budgets";
        reading("正常", "2024-08-17 10:00:00");
        jdbc.update("insert into accounting_period (org_id,period,status,total,calc_version) values (1,?,'calculated',25,1)", PERIOD);
        var draft = call(put(path + "/" + PERIOD), admin,
                Map.of("energyTce", 10, "carbonTco2e", 0, "evidence", "TST-批准预算", "version", 0));
        assertThat(draft.http()).isEqualTo(200);
        assertThat(draft.body().path("months").get(0).hasNonNull("carbonActual")).isFalse();
        jdbc.update("update accounting_period set status='approved' where org_id=1 and period=?", PERIOD);
        var confirmed = call(get(path).param("from", PERIOD).param("to", PERIOD), admin, null).body().path("months").get(0);
        assertThat(confirmed.path("energyActual").decimalValue()).isEqualByComparingTo("12.29");
        assertThat(confirmed.path("energyDifference").decimalValue()).isEqualByComparingTo("2.29");
        assertThat(confirmed.path("carbonDifference").decimalValue()).isEqualByComparingTo("25");
        assertThat(confirmed.hasNonNull("carbonRate")).isFalse();
        assertThat(call(put(path + "/" + PERIOD), admin,
                Map.of("carbonTco2e", 30, "evidence", "TST-过期修订", "version", 0)).http()).isEqualTo(409);
    }

    private void reading(String status, String timestamp) {
        Long device = jdbc.queryForObject("select min(id) from device where org_id=1 and energy_type='外购电力'", Long.class);
        DeviceReading row = new DeviceReading();
        row.setOrgId(1L);
        row.setDeviceId(device);
        row.setTs(LocalDateTime.parse(timestamp.replace(' ', 'T')));
        row.setQty(BigDecimal.valueOf(100));
        row.setUnit("MWh");
        row.setRate(BigDecimal.ONE);
        row.setSource("手工");
        row.setStatus(status);
        row.setCreatedBy("TST-执行分析");
        readings.insert(row);
    }
}
