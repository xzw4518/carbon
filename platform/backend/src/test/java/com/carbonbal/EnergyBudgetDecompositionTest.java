package com.carbonbal;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

class EnergyBudgetDecompositionTest extends ApiTestSupport {
    private static final String PATH = "/api/energy-budgets";
    private static final String SCOPE = PATH + "/decomposition";
    private static final String MONTH = "2024-11";

    @Test
    @Transactional
    void checksReservesAndAppliesPlanAndEnterpriseChangesAtomically() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String member = login("filler", "Test@2026!Pass");
        var department = department(admin, "TST-PROD", "测试生产部");
        var second = department(admin, "TST-OPS", "测试运行部");
        long device = meter(admin, "TST-METER-A");
        budget(admin, MONTH);
        var outside = application(1, "100", "200", List.of(line(department, device, 101, 50)));
        assertThat(call(post(applyPath(MONTH)), member, outside).http()).isEqualTo(400);
        var duplicate = application(1, "100", "200", List.of(line(department, device, 20, 50), line(second, device, 20, 50)));
        assertThat(call(post(applyPath(MONTH)), member, duplicate).http()).isEqualTo(400);
        var request = call(post(applyPath(MONTH)), member, application(1, "120", "200", List.of(line(department, device, 5, 20))));
        assertThat(request.http()).isEqualTo(200);
        assertThat(call(get(SCOPE).param("period", MONTH), admin, null).body().hasNonNull("decomposition")).isFalse();
        assertThat(call(get(SCOPE).param("period", MONTH), admin, null).body().path("enterprise").path("energyTce").decimalValue())
                .isEqualByComparingTo("100");
        long id = request.body().path("record").path("id").asLong();
        approve(admin, id);
        var adopted = call(get(SCOPE).param("period", MONTH), member, null).body();
        assertThat(adopted.path("decomposition").path("effectiveVersion").asInt()).isEqualTo(2);
        assertThat(adopted.path("totals").path("energyReserve").decimalValue()).isEqualByComparingTo("115");
        assertThat(adopted.path("totals").path("carbonReserve").decimalValue()).isEqualByComparingTo("180");
        assertThat(call(post(applyPath(MONTH)), member, Map.of("baseVersion", 2, "energyTce", 4, "carbonTco2e", 200,
                "reason", "TST-缩减企业总额", "evidence", "TST-缩减后的预算")).http()).isEqualTo(400);

        var revise = call(post(applyPath(MONTH)), member, application(2, "4", "190", List.of(line(department, device, 3, 15))));
        assertThat(revise.http()).isEqualTo(200);
        long next = revise.body().path("record").path("id").asLong();
        approve(admin, next);
        confirmed(MONTH, device);
        var result = call(get(SCOPE).param("period", MONTH), member, null).body();
        assertThat(result.path("enterprise").path("version").asInt()).isEqualTo(3);
        assertThat(result.path("totals").path("energyReserve").decimalValue()).isEqualByComparingTo("1");
        var row = result.path("units").get(0);
        assertThat(row.path("energy").path("actual").decimalValue()).isEqualByComparingTo("12.29");
        assertThat(row.path("energy").path("status").asText()).isEqualTo("actual_over");
        assertThat(row.path("carbon").path("actual").decimalValue()).isEqualByComparingTo("25");
        assertThat(row.path("carbon").path("difference").decimalValue()).isEqualByComparingTo("10");
        assertThat(result.path("canApply").asBoolean()).isFalse();
        assertThat(call(post(applyPath(MONTH)), member, application(3, "100", "200", List.of(line(department, device, 9, 20)))).http()).isEqualTo(409);
    }

    @Test
    @Transactional
    void forecastsOnlyWithThreeComparableApprovedMonthlyScopes() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String member = login("filler", "Test@2026!Pass");
        long dept = department(admin, "TST-FC", "测试预测组");
        long meter = meter(admin, "TST-METER-F");
        long other = meter(admin, "TST-METER-B");
        YearMonth current = YearMonth.now();
        for (int i = 3; i >= 0; i--) {
            String month = current.minusMonths(i).toString();
            jdbc.update("update accounting_period set status='draft' where org_id=1 and period=?", month);
            budget(admin, month);
            var req = call(post(applyPath(month)), member, application(1, "100", "200", List.of(line(dept, meter, 5, 20))));
            assertThat(req.http()).isEqualTo(200);
            approve(admin, req.body().path("record").path("id").asLong());
            if (i > 0) confirmed(month, meter);
        }
        var forecast = call(get(SCOPE).param("period", current.toString()), admin, null).body().path("units").get(0);
        assertThat(forecast.path("samples").size()).isEqualTo(3);
        assertThat(forecast.path("energy").path("forecast").decimalValue()).isEqualByComparingTo("12.29");
        assertThat(forecast.path("carbon").path("status").asText()).isEqualTo("forecast_over");
        var req = call(post(applyPath(current.toString())), member, application(2, "100", "200", List.of(line(dept, other, 5, 20))));
        assertThat(req.http()).isEqualTo(200);
        approve(admin, req.body().path("record").path("id").asLong());
        var changed = call(get(SCOPE).param("period", current.toString()), admin, null).body().path("units").get(0);
        assertThat(changed.path("energy").path("status").asText()).isEqualTo("insufficient");
        assertThat(changed.path("energy").hasNonNull("forecast")).isFalse();
    }

    private long department(String admin, String code, String name) throws Exception {
        var response = call(post(SCOPE + "/departments"), admin, Map.of("code", code, "name", name));
        assertThat(response.http()).isEqualTo(200);
        return response.body().path("id").asLong();
    }

    private long meter(String admin, String code) throws Exception {
        var response = call(post("/api/devices"), admin, Map.of("name", code, "code", code, "energyType", "外购电力", "unit", "MWh"));
        assertThat(response.http()).isEqualTo(200);
        return response.body().path("id").asLong();
    }

    private void budget(String admin, String month) throws Exception {
        assertThat(call(put(PATH + "/" + month), admin,
                Map.of("version", 0, "energyTce", 100, "carbonTco2e", 200, "evidence", "TST-企业预算")).http()).isEqualTo(200);
    }

    private static Map<String, Object> line(long dept, long meter, int energy, int carbon) {
        return Map.of("unitId", dept, "deviceIds", List.of(meter), "energyTce", energy, "carbonTco2e", carbon);
    }

    private static Map<String, Object> application(int version, String energy, String carbon, List<Map<String, Object>> lines) {
        return Map.of("baseVersion", version, "energyTce", energy, "carbonTco2e", carbon, "evidence", "TST-方案和设备依据",
                "reason", "TST-分解理由", "decomposition", Map.of("dimension", "department", "lines", lines));
    }

    private static String applyPath(String month) {
        return PATH + "/adjustments/months/" + month;
    }

    private void approve(String admin, long id) throws Exception {
        assertThat(call(post(PATH + "/adjustments/" + id + "/decision"), admin,
                Map.of("version", 1, "approved", true, "note", "TST-核准分解")).http()).isEqualTo(200);
    }

    private void confirmed(String month, long device) {
        if (jdbc.update("update accounting_period set status='approved',total=25,calc_version=7 where org_id=1 and period=?", month) == 0) {
            jdbc.update("insert into accounting_period(org_id,period,status,total,calc_version) values(1,?,'approved',25,7)", month);
        }
        long pid = jdbc.queryForObject("select id from accounting_period where org_id=1 and period=?", Long.class, month);
        jdbc.update("""
                insert into device_reading(org_id,device_id,ts,qty,unit,rate,source,status,created_by)
                values(1,?,?,100,'MWh',1,'手工','正常','TST-预算分解')
                """, device, Timestamp.valueOf(month + "-12 10:00:00"));
        long row = jdbc.queryForObject("select max(id) from device_reading where org_id=1 and device_id=?", Long.class, device);
        jdbc.update("""
                insert into accounting_line(org_id,period_id,calc_version,reading_id,device_id,factor_id,scope_type,
                    activity,activity_unit,factor_value,emission)
                values(1,?,7,?,?,1,'scope2',100,'MWh',0.25,25)
                """, pid, row, device);
    }
}
