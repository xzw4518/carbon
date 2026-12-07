package com.carbonbal;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

class EnergyBoundaryWorkflowTest extends ApiTestSupport {
    private static final String FLOW = "/api/analysis/energy-flow/monthly";
    private static final String BALANCE = "/api/analysis/energy-balance";
    private static final String MONTH = "2024-07";
    private static final Map<String, Object> COUNTS = Map.of(
            "inputTce", 100, "utilizationTce", 90, "lossTce", 5, "toleranceTce", 1,
            "inputSource", "TST-总表", "utilizationSource", "TST-分表", "lossSource", "TST-损失凭证");

    @Test
    @Transactional
    void publishesOnlyAfterReviewAndReconcilesTheSameAlertOnCorrection() throws Exception {
        String token = login("admin", "Admin@2026!Pass");
        String path = FLOW + "/" + MONTH;
        assertThat(call(get(path + "/history"), token, null).http()).isEqualTo(200);
        assertThat(call(put(path), token, edit(0, COUNTS)).http()).isEqualTo(200);
        assertThat(call(put(path), token, edit(0, COUNTS)).http()).isEqualTo(409);
        assertThat(mainBalance(token, MONTH).path("status").asText()).isEqualTo("data_required");
        assertThat(call(post(path + "/submit"), token, version(1)).http()).isEqualTo(200);
        assertThat(call(put(path), token, edit(2, COUNTS)).http()).isEqualTo(400);
        assertThat(call(post(path + "/return"), token, Map.of("version", 2, "reason", "TST-核对凭证"))
                .body().path("months").get(0).path("work").path("reviewNote").asText()).isEqualTo("TST-核对凭证");
        assertThat(call(post(path + "/submit"), token, version(3)).http()).isEqualTo(200);

        Resp confirmed = call(post(path + "/confirm"), token, version(4));
        assertThat(confirmed.http()).isEqualTo(200);
        JsonNode official = confirmed.body().path("months").get(0).path("published");
        long alert = official.path("alertId").asLong();
        assertThat(alert).isPositive();
        assertThat(official.path("differenceTce").decimalValue()).isEqualByComparingTo("5");
        assertThat(mainBalance(token, MONTH).path("status").asText()).isEqualTo("warning");
        assertThat(call(get("/api/alert-records").param("recordId", String.valueOf(alert)), token, null)
                .body().path("rows").get(0).path("metricValue").decimalValue()).isEqualByComparingTo("5");

        var corrected = new java.util.HashMap<>(COUNTS);
        corrected.put("utilizationTce", 95);
        assertThat(call(put(path), token, edit(5, corrected)).http()).isEqualTo(200);
        assertThat(mainBalance(token, MONTH).path("differenceTce").decimalValue()).isEqualByComparingTo("5");
        assertThat(call(post(path + "/submit"), token, version(6)).http()).isEqualTo(200);
        assertThat(call(post(path + "/confirm"), token, version(7)).http()).isEqualTo(200);
        assertThat(mainBalance(token, MONTH).path("status").asText()).isEqualTo("closed");
        assertThat(jdbc.queryForObject("select status from alert_record where id = ?", String.class, alert))
                .isEqualTo("handled");
        assertThat(jdbc.queryForObject("select alert_record_id from energy_boundary_metering where org_id=1 and period=?",
                Long.class, MONTH)).isEqualTo(alert);
    }

    @Test
    @Transactional
    void previewsImportAndRejectsTheWholeBatchOnConflicts() throws Exception {
        String token = login("admin", "Admin@2026!Pass");
        assertThat(status(get(FLOW + "/template"), token)).isEqualTo(200);
        String first = "2024-08,0,0,0,0.05,\"TST-总表,班次\",TST-分表,TST-零损失\n";
        String second = "2024-09,2,1,,0.05,TST-总表,TST-分表,\n";
        JsonNode preview = call(multipart(FLOW + "/import/preview").file(csv(first + second)), token, null).body();
        assertThat(preview.path("valid").asBoolean()).isTrue();
        assertThat(preview.path("rows").get(0).path("data").path("inputSource").asText()).isEqualTo("TST-总表,班次");
        assertThat(jdbc.queryForObject("select count(*) from energy_boundary_work where period='2024-08'", Long.class))
                .isZero();
        assertThat(call(multipart(FLOW + "/import").file(csv(first + second)), token, null).http()).isEqualTo(200);
        assertThat(call(post(FLOW + "/2024-09/submit"), token, version(1)).http()).isEqualTo(400);

        String fresh = "2024-10,3,2,1,0.05,TST-总表,TST-分表,TST-损失\n";
        assertThat(call(multipart(FLOW + "/import").file(csv(first + fresh)), token, null).http()).isEqualTo(409);
        assertThat(jdbc.queryForObject("select count(*) from energy_boundary_work where period='2024-10'", Long.class))
                .isZero();
        assertThat(call(multipart(FLOW + "/import/preview").file(csv(fresh + fresh)), token, null)
                .body().path("valid").asBoolean()).isFalse();
        assertThat(call(post(FLOW + "/2024-08/submit"), token, version(1)).http()).isEqualTo(200);
        assertThat(call(post(FLOW + "/2024-08/confirm"), token, version(2)).http()).isEqualTo(200);
        assertThat(mainBalance(token, "2024-08").path("inputTce").decimalValue()).isZero();
    }

    @Test
    @Transactional
    void limitsConfirmationToAdministratorsAndRespectsLockedPeriods() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String operator = login("13800000002", "Test@2026!Pass");
        String period = "2024-11";
        String path = FLOW + "/" + period;
        assertThat(call(put(path), operator, edit(0, COUNTS)).http()).isEqualTo(200);
        assertThat(call(post(path + "/submit"), operator, version(1)).http()).isEqualTo(200);
        assertThat(call(post(path + "/confirm"), operator, version(2)).http()).isEqualTo(403);
        jdbc.update("insert into accounting_period (org_id, period, status) values (1, ?, 'locked')", period);
        assertThat(call(post(path + "/confirm"), admin, version(2)).code()).isEqualTo("PERIOD_LOCKED");
        assertThat(mainBalance(admin, period).path("status").asText()).isEqualTo("data_required");
    }

    private JsonNode mainBalance(String token, String month) throws Exception {
        return call(get(BALANCE).param("from", month).param("to", month), token, null).body().path("balance");
    }

    private static Map<String, Object> edit(int version, Map<String, Object> data) {
        return Map.of("version", version, "data", data);
    }

    private static Map<String, Integer> version(int version) {
        return Map.of("version", version);
    }

    private static MockMultipartFile csv(String content) {
        String header = "\uFEFF月份,能源输入(tce),终端利用(tce),已计量损失(tce),容差(tce),输入依据,终端利用依据,损失依据\n";
        return new MockMultipartFile("file", "TST-boundary.csv", "text/csv",
                (header + content).getBytes(StandardCharsets.UTF_8));
    }
}
