package com.carbonbal;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

class ScopedEfficiencyTest extends ApiTestSupport {
    private static final String MONTH = "2024-07";
    private static final String BENCHMARK = "/api/analysis/energy-efficiency/scoped";
    private static final String TASK = "/api/analysis/energy-balance/optimization";

    @Test
    @Transactional
    void comparesProcessAndDeviceAndCompletesTaskWithSeparateActors() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String user = login("filler", "Test@2026!Pass");
        long meter = meter();
        reading(meter, 100, "正常");
        var edit = benchmark(meter, "process");
        assertThat(call(put(BENCHMARK), user, edit).http()).isEqualTo(403);
        var saved = call(put(BENCHMARK), admin, edit);
        assertThat(saved.http()).isEqualTo(200);
        assertThat(saved.body().path("energyTce").decimalValue()).isEqualByComparingTo("12.29");
        assertThat(saved.body().path("intensity").decimalValue()).isEqualByComparingTo("0.1229");
        assertThat(saved.body().path("savingTce").decimalValue()).isEqualByComparingTo("2.29");
        long benchmarkId = saved.body().path("benchmark").path("id").asLong();
        assertThat(call(put(BENCHMARK), admin, benchmark(meter, "device")).http()).isEqualTo(200);
        assertThat(call(get(BENCHMARK).param("from", MONTH).param("to", MONTH), admin, null).body().path("comparisons").size()).isEqualTo(2);
        assertThat(call(get(TASK).param("from", MONTH).param("to", MONTH), user, null).body().path("suggestions").size()).isEqualTo(2);

        Map<String, Object> submission = Map.of("benchmarkId", benchmarkId, "benchmarkVersion", 1, "plan", "TST-调整工序启停时段");
        var submitted = call(post(TASK), user, submission);
        assertThat(submitted.http()).isEqualTo(200);
        long id = submitted.body().path("record").path("id").asLong();
        assertThat(submitted.body().path("record").path("state").asText()).isEqualTo("submitted");
        assertThat(call(post(TASK), user, submission).http()).isEqualTo(409);

        var decision = Map.of("version", 1, "approved", true, "note", "TST-批准试行");
        var execution = new LinkedHashMap<String, Object>();
        execution.put("version", 1);
        execution.put("executedOn", LocalDate.now().toString());
        execution.put("note", "TST-班次调整完成");
        execution.put("evidence", "TST-工单-123");
        execution.put("actualSavingTce", "-0.2500");
        assertThat(call(post(TASK + "/" + id + "/execution"), user, execution).http()).isEqualTo(400);
        assertThat(call(post(TASK + "/" + id + "/decision"), user, decision).http()).isEqualTo(403);
        assertThat(call(post(TASK + "/" + id + "/decision"), admin, decision).body().path("record").path("state").asText())
                .isEqualTo("approved");
        assertThat(call(post(TASK + "/" + id + "/execution"), user, execution).http()).isEqualTo(409);
        execution.put("version", 2);
        assertThat(call(post(TASK + "/" + id + "/execution"), admin, execution).http()).isEqualTo(409);

        edit.put("id", benchmarkId);
        edit.put("version", 1);
        edit.put("target", "0.20");
        assertThat(call(put(BENCHMARK), admin, edit).body().path("status").asText()).isEqualTo("within");
        var completed = call(post(TASK + "/" + id + "/execution"), user, execution);
        assertThat(completed.http()).isEqualTo(200);
        assertThat(completed.body().path("record").path("state").asText()).isEqualTo("completed");
        assertThat(completed.body().path("record").path("actualSavingTce").decimalValue()).isEqualByComparingTo("-0.25");
        assertThat(completed.body().path("source").path("benchmark").path("target").decimalValue()).isEqualByComparingTo("0.10");
        var task = call(get(TASK).param("from", MONTH).param("to", MONTH), user, null).body().path("tasks").get(0);
        assertThat(task.path("record").path("executionEvidence").asText()).isEqualTo("TST-工单-123");
        assertThat(task.path("record").path("submittedBy").asText()).isNotEqualTo(task.path("record").path("decidedBy").asText());
    }

    @Test
    @Transactional
    void blocksSelfApprovalAndSuppressesRecommendationsFromIncompleteReadings() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        long meter = meter();
        reading(meter, 100, "正常");
        var saved = call(put(BENCHMARK), admin, benchmark(meter, "device"));
        long id = saved.body().path("benchmark").path("id").asLong();
        var submitted = call(post(TASK), admin, Map.of("benchmarkId", id, "benchmarkVersion", 1, "plan", "TST-调整设备运行"));
        long taskId = submitted.body().path("record").path("id").asLong();
        assertThat(call(post(TASK + "/" + taskId + "/decision"), admin,
                Map.of("version", 1, "approved", true, "note", "TST-尝试自审")).http()).isEqualTo(409);
        var missing = benchmark(meter, "process");
        missing.put("period", "2024-06");
        var incomplete = call(put(BENCHMARK), admin, missing);
        assertThat(incomplete.http()).isEqualTo(200);
        assertThat(incomplete.body().path("status").asText()).isEqualTo("incomplete");
        assertThat(incomplete.body().hasNonNull("energyTce")).isFalse();
        assertThat(call(post(TASK), admin, Map.of("benchmarkId", incomplete.body().path("benchmark").path("id").asLong(),
                "benchmarkVersion", 1, "plan", "TST-尝试缺读数发起")).http()).isEqualTo(409);
    }

    private Map<String, Object> benchmark(long meter, String kind) {
        return new LinkedHashMap<>(Map.ofEntries(
                Map.entry("period", MONTH), Map.entry("kind", kind), Map.entry("code", "TST-P01"), Map.entry("name", "TST-轧制"),
                Map.entry("version", 0), Map.entry("deviceIds", List.of(meter)), Map.entry("outputQty", 100), Map.entry("outputUnit", "件"),
                Map.entry("target", "0.10"), Map.entry("outputEvidence", "TST-合格品工单"), Map.entry("targetEvidence", "TST-对标批准文件")));
    }

    private long meter() {
        return jdbc.queryForObject("select min(id) from device where org_id=1 and energy_type='外购电力'", Long.class);
    }

    private void reading(long meter, int qty, String status) {
        jdbc.update("""
                insert into device_reading(org_id,device_id,ts,qty,unit,rate,source,status,created_by)
                values (1,?,?,?,'MWh',1,'手工',?,'TST-能效')
                """, meter, Timestamp.valueOf(MONTH + "-10 10:00:00"), qty, status);
    }
}
