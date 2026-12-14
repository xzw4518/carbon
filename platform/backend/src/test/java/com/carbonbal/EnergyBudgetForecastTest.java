package com.carbonbal;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.YearMonth;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

class EnergyBudgetForecastTest extends ApiTestSupport {
    private static final String BUDGET = "/api/energy-budgets";

    @Test
    @Transactional
    void comparesForecastToEachBudgetAndTracksUnknownsSeparately() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        YearMonth current = YearMonth.now();
        Long device = jdbc.queryForObject("select min(id) from device where org_id=1 and energy_type='外购电力'", Long.class);
        for (int monthsAgo = 3; monthsAgo >= 1; monthsAgo--) {
            YearMonth month = current.minusMonths(monthsAgo);
            jdbc.update("delete from device_reading where org_id=1 and ts>=? and ts<?",
                    Timestamp.valueOf(month.atDay(1).atStartOfDay()), Timestamp.valueOf(month.plusMonths(1).atDay(1).atStartOfDay()));
            int exists = jdbc.update("update accounting_period set status='approved',total=?,calc_version=1 where org_id=1 and period=?",
                    15 * monthsAgo, month.toString());
            if (exists == 0) {
                jdbc.update("insert into accounting_period(org_id,period,status,total,calc_version) values(1,?,'approved',?,1)",
                        month.toString(), 15 * monthsAgo);
            }
            if (monthsAgo != 2) {
                jdbc.update("""
                        insert into device_reading(org_id,device_id,ts,qty,unit,rate,source,status,created_by)
                        values(1,?,?,100,'MWh',1,'手工','正常','TST-双预算预测')
                        """, device, Timestamp.valueOf(month.atDay(12).atStartOfDay()));
            }
        }
        assertThat(call(put(BUDGET + "/" + current), admin,
                Map.of("version", 0, "energyTce", 20, "carbonTco2e", 0, "evidence", "TST-预算台账")).http()).isEqualTo(200);

        var result = call(get(BUDGET + "/forecast"), admin, null);
        assertThat(result.http()).isEqualTo(200);
        assertThat(result.body().path("history").size()).isEqualTo(3);
        assertThat(result.body().path("months").size()).isEqualTo(3);
        var first = result.body().path("months").get(0);
        assertThat(first.path("period").asText()).isEqualTo(current.toString());
        assertThat(first.path("energy").path("state").asText()).isEqualTo("insufficient");
        assertThat(first.path("energy").path("samples").asInt()).isEqualTo(2);
        assertThat(first.path("energy").hasNonNull("forecast")).isFalse();
        assertThat(first.path("carbon").path("forecast").decimalValue()).isEqualByComparingTo("30");
        assertThat(first.path("carbon").path("state").asText()).isEqualTo("forecast_over");
        assertThat(first.path("carbon").path("difference").decimalValue()).isEqualByComparingTo("30");
        assertThat(result.body().path("months").get(1).path("carbon").path("state").asText()).isEqualTo("missing_budget");

        String operator = login("filler", "Test@2026!Pass");
        var payload = Map.of("baseVersion", 1, "energyTce", 20, "carbonTco2e", 40,
                "evidence", "TST-更新控制目标", "reason", "TST-按最新用能计划调整");
        var request = call(post(BUDGET + "/adjustments/months/" + current), operator, payload);
        assertThat(request.http()).isEqualTo(200);
        assertThat(call(post(BUDGET + "/adjustments/months/" + current), operator, payload).http()).isEqualTo(409);
        assertThat(call(get(BUDGET + "/forecast"), admin, null).body().path("months").get(0).path("carbon").path("state").asText())
                .isEqualTo("forecast_over");
        long id = request.body().path("record").path("id").asLong();
        var approve = Map.of("version", 1, "approved", true, "note", "TST-同意调整");
        assertThat(call(post(BUDGET + "/adjustments/" + id + "/decision"), operator, approve).http()).isEqualTo(403);
        var approved = call(post(BUDGET + "/adjustments/" + id + "/decision"), admin, approve);
        assertThat(approved.http()).isEqualTo(200);
        assertThat(approved.body().path("record").path("effectiveVersion").asInt()).isEqualTo(2);
        var read = call(get(BUDGET).param("from", current.toString()).param("to", current.toString()), admin, null);
        assertThat(read.body().path("months").get(0).path("budget").path("carbonTco2e").decimalValue()).isEqualByComparingTo("40");
        assertThat(call(get(BUDGET + "/forecast"), admin, null).body().path("months").get(0).path("carbon").path("state").asText())
                .isEqualTo("within");
        assertThat(call(post(BUDGET + "/adjustments/" + id + "/decision"), admin, approve).http()).isEqualTo(409);
    }

    @Test
    @Transactional
    void checksSelfApprovalDirectEditsAndAccountingStatusAtBothSteps() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String operator = login("filler", "Test@2026!Pass");
        String month = "2024-02";
        String expense = BUDGET + "/" + month;
        String apply = BUDGET + "/adjustments/months/" + month;
        assertThat(call(put(expense), admin, Map.of("version", 0, "energyTce", 20, "evidence", "TST-初始预算")).http()).isEqualTo(200);
        assertThat(call(put(expense), admin, Map.of("version", 1, "energyTce", 25, "evidence", "TST-绕过审批")).http()).isEqualTo(400);
        var change = Map.of("baseVersion", 1, "energyTce", 25, "evidence", "TST-预算调整", "reason", "TST-调整原因");
        var own = call(post(apply), admin, change);
        assertThat(own.http()).isEqualTo(200);
        var decision = Map.of("version", 1, "approved", true, "note", "TST-批准");
        assertThat(call(post(BUDGET + "/adjustments/" + own.body().path("record").path("id").asLong() + "/decision"), admin, decision).http()).isEqualTo(409);
        jdbc.update("insert into accounting_period(org_id,period,status,total,calc_version) values(1,?,'locked',25,1)", month);
        assertThat(call(post(apply), operator, change).http()).isEqualTo(409);

        String another = "2024-01";
        assertThat(call(put(BUDGET + "/" + another), admin, Map.of("version", 0, "energyTce", 20, "evidence", "TST-初始预算")).http()).isEqualTo(200);
        var pending = call(post(BUDGET + "/adjustments/months/" + another), operator, change);
        assertThat(pending.http()).isEqualTo(200);
        String review = BUDGET + "/adjustments/" + pending.body().path("record").path("id").asLong() + "/decision";
        jdbc.update("insert into accounting_period(org_id,period,status,total,calc_version) values(1,?,'approved',25,1)", another);
        assertThat(call(post(review), admin, decision).http()).isEqualTo(409);
        assertThat(call(post(review), admin, Map.of("version", 1, "approved", false, "note", "TST-月份已关闭"))
                .body().path("record").path("status").asText()).isEqualTo("rejected");
        var active = call(get(BUDGET).param("from", another).param("to", another), admin, null);
        assertThat(active.body().path("months").get(0).path("budget").path("version").asInt()).isEqualTo(1);
    }
}
