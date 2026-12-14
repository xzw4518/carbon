package com.carbonbal;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

class ScopedEnergyStrategyTest extends ApiTestSupport {
    private static final String MONTH = "2024-11";
    private static final String STRATEGY = "/api/analysis/strategy/scoped";
    private static final String COST = "/api/analysis/strategy/costs/" + MONTH;
    private static final String TASK = "/api/analysis/energy-balance/optimization";

    @Test
    @Transactional
    void pricesMixedFuelAndKeepsConfidentialSnapshotThroughExecution() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String operator = login("filler", "Test@2026!Pass");
        long electric = reading("外购电力", "100", "MWh");
        long gas = reading("天然气", "1", "万Nm3");
        var saved = call(put("/api/analysis/energy-efficiency/scoped"), admin, Map.ofEntries(
                Map.entry("period", MONTH), Map.entry("kind", "process"), Map.entry("code", "TST-STRATEGY"),
                Map.entry("name", "TST-混合能源工序"), Map.entry("version", 0), Map.entry("deviceIds", List.of(electric, gas)),
                Map.entry("outputQty", 100), Map.entry("outputUnit", "吨"), Map.entry("target", "0.11645"),
                Map.entry("outputEvidence", "TST-同期产量"), Map.entry("targetEvidence", "TST-单耗对标")));
        assertThat(saved.http()).isEqualTo(200);
        long benchmarkId = saved.body().path("benchmark").path("id").asLong();
        assertThat(call(put(COST), admin, Map.of("fuel", "外购电力", "priceYuan", 40, "invoiceYuan", 98765,
                "evidence", "TST-涉敏电费账单", "version", 0)).http()).isEqualTo(200);
        var missing = call(get(STRATEGY).param("from", MONTH).param("to", MONTH), admin, null).body().path("suggestions").get(0);
        assertThat(missing.path("comparison").path("savingTce").decimalValue()).isEqualByComparingTo("11.6450");
        assertThat(missing.path("cost").hasNonNull("estimatedYuan")).isFalse();
        assertThat(missing.path("cost").path("missingTariffs").get(0).asText()).isEqualTo("天然气");
        assertThat(missing.path("cost").path("fuels").get(0).hasNonNull("estimatedYuan")).isFalse();

        assertThat(call(put(COST), admin, Map.of("fuel", "天然气", "priceYuan", 1000, "fixedYuan", 321,
                "evidence", "TST-燃气费率", "version", 0)).http()).isEqualTo(200);
        var estimate = call(get(STRATEGY).param("from", MONTH).param("to", MONTH), admin, null).body().path("suggestions").get(0);
        assertThat(estimate.path("cost").path("estimatedYuan").decimalValue()).isEqualByComparingTo("2500.00");
        assertThat(estimate.path("comparison").path("fuels").size()).isEqualTo(2);
        var member = call(get(STRATEGY).param("from", MONTH).param("to", MONTH), operator, null);
        assertThat(member.http()).isEqualTo(200);
        assertThat(member.body().path("suggestions").get(0).hasNonNull("cost")).isFalse();
        assertThat(member.body().toString()).doesNotContain("98765", "TST-涉敏电费账单");

        var sent = call(post(TASK), operator, Map.of("benchmarkId", benchmarkId, "benchmarkVersion", 1,
                "plan", "TST-核查工序空载并复测", "origin", "strategy"));
        assertThat(sent.http()).isEqualTo(200);
        long taskId = sent.body().path("record").path("id").asLong();
        assertThat(sent.body().path("source").path("strategy").path("leadingFuel").asText()).isEqualTo("外购电力");
        assertThat(sent.body().toString()).doesNotContain("98765", "TST-涉敏电费账单");
        String task = TASK + "/" + taskId;
        assertThat(call(get(task + "/strategy-cost"), operator, null).http()).isEqualTo(403);
        assertThat(call(put(COST), admin, Map.of("fuel", "外购电力", "priceYuan", 70, "version", 1,
                "evidence", "TST-更新电费费率")).http()).isEqualTo(200);
        assertThat(call(get(task + "/strategy-cost"), admin, null).body().path("estimatedYuan").decimalValue()).isEqualByComparingTo("2500");
        var approval = call(post(task + "/decision"), admin, Map.of("approved", true, "version", 1, "note", "TST-审批通过"));
        assertThat(approval.body().path("record").path("state").asText()).isEqualTo("approved");
        var completed = call(post(task + "/execution"), operator, Map.of("version", 2, "executedOn", LocalDate.now().toString(),
                "note", "TST-已执行和复测", "evidence", "TST-执行凭证", "actualSavingTce", "8.25"));
        assertThat(completed.body().path("record").path("state").asText()).isEqualTo("completed");
        var tracked = call(get(STRATEGY).param("from", MONTH).param("to", MONTH), operator, null).body().path("suggestions").get(0);
        assertThat(tracked.path("taskId").asLong()).isEqualTo(taskId);
        assertThat(tracked.path("taskState").asText()).isEqualTo("completed");
    }

    private long reading(String energy, String amount, String unit) {
        long id = jdbc.queryForObject("select min(id) from device where org_id=1 and energy_type=?", Long.class, energy);
        jdbc.update("""
                insert into device_reading(org_id,device_id,ts,qty,unit,rate,source,status,created_by)
                values(1,?,?,?,?,1,'手工','正常','TST-策略计量')
                """, id, Timestamp.valueOf(MONTH + "-12 10:00:00"), new BigDecimal(amount), unit);
        return id;
    }
}
