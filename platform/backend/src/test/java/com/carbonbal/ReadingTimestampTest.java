package com.carbonbal;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 读数换月涉及两个核算期，使用独立内存库验证请求的提交与回滚。 */
@ActiveProfiles("dev")
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:reading_timestamp;MODE=MySQL;DATABASE_TO_LOWER=TRUE;CASE_INSENSITIVE_IDENTIFIERS=TRUE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "app.seed.enabled=true",
        "app.jobs.enabled=false"
})
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class ReadingTimestampTest extends ApiTestSupport {

    private static final String READINGS = "/api/device-readings";
    private static final int PERIOD_VERSION = 4;

    @Test
    void optionalTimestampPersistsAndInvalidCalendarInputDoesNotWrite() throws Exception {
        String operator = login("filler", "Test@2026!Pass");
        String initialTime = "2091-02-12T08:00:15";
        String changedTime = "2091-02-18T08:30:45";
        long id = createReading(operator, initialTime);
        Map<String, Object> before = readingRow(id);

        Resp invalid = call(put(READINGS + "/" + id), operator,
                Map.of("version", 0, "ts", "2091-02-30T08:30:45", "qty", 15));
        assertThat(invalid.http()).isEqualTo(400);
        assertThat(invalid.code()).isEqualTo("VALIDATION");
        assertThat(readingRow(id)).isEqualTo(before);

        JsonNode moved = ok(call(put(READINGS + "/" + id), operator,
                Map.of("version", 0, "ts", changedTime)));
        assertThat(moved.path("version").asInt()).isEqualTo(1);
        assertReadingAt(operator, id, changedTime);

        JsonNode changedQuantity = ok(call(put(READINGS + "/" + id), operator, Map.of("version", 1, "qty", 20)));
        assertThat(changedQuantity.path("qty").decimalValue()).isEqualByComparingTo("20");
        assertReadingAt(operator, id, changedTime);
        assertThat(ok(call(get(READINGS).param("deviceId", "1").param("from", initialTime)
                .param("to", initialTime), operator, null))).isEmpty();
    }

    @Test
    void eitherLockedMonthPreventsMoveWithoutChangingReadingOrPeriods() throws Exception {
        String operator = login("filler", "Test@2026!Pass");
        assertMoveBlocked(operator, "2091-03", "locked", "2091-04", "reviewed");
        assertMoveBlocked(operator, "2091-05", "submitted", "2091-06", "locked");
    }

    @Test
    void crossMonthMovesInvalidateBothMonthsWithoutDroppingCalculationVersions() throws Exception {
        String operator = login("filler", "Test@2026!Pass");
        assertMonthsInvalidated(operator, "2091-07", "calculated", "2091-08", "submitted");
        assertMonthsInvalidated(operator, "2091-09", "reviewed", "2091-10", "calculated");
    }

    private void assertMoveBlocked(String operator, String source, String sourceStatus,
                                   String target, String targetStatus) throws Exception {
        long id = createReading(operator, sampleTime(source));
        seedPeriod(source, sourceStatus, 2);
        seedPeriod(target, targetStatus, 3);
        Map<String, Object> beforeReading = readingRow(id);
        Map<String, Object> beforeSource = periodRow(source);
        Map<String, Object> beforeTarget = periodRow(target);

        Resp blocked = call(put(READINGS + "/" + id), operator,
                Map.of("version", 0, "ts", sampleTime(target), "qty", 25));
        assertThat(blocked.http()).isEqualTo(409);
        assertThat(blocked.code()).isEqualTo("PERIOD_LOCKED");
        assertThat(readingRow(id)).isEqualTo(beforeReading);
        assertThat(periodRow(source)).isEqualTo(beforeSource);
        assertThat(periodRow(target)).isEqualTo(beforeTarget);
    }

    private void assertMonthsInvalidated(String operator, String source, String sourceStatus,
                                         String target, String targetStatus) throws Exception {
        long id = createReading(operator, sampleTime(source));
        seedPeriod(source, sourceStatus, 2);
        seedPeriod(target, targetStatus, 3);

        JsonNode moved = ok(call(put(READINGS + "/" + id), operator,
                Map.of("version", 0, "ts", sampleTime(target))));
        assertThat(moved.path("version").asInt()).isEqualTo(1);
        assertReadingAt(operator, id, sampleTime(target));
        assertDraft(source, 2);
        assertDraft(target, 3);

        Resp submit = call(post("/api/accounting-periods/" + target + "/submit"), operator,
                Map.of("version", PERIOD_VERSION + 1));
        assertThat(submit.http()).isEqualTo(400);
        assertThat(submit.code()).isEqualTo("VALIDATION");
    }

    private long createReading(String operator, String ts) throws Exception {
        return ok(call(post(READINGS), operator, Map.of(
                "deviceId", 1, "ts", ts, "qty", 10, "unit", "kWh", "rate", 0.001, "source", "手工补录")))
                .path("id").asLong();
    }

    private void assertReadingAt(String operator, long id, String ts) throws Exception {
        JsonNode rows = ok(call(get(READINGS).param("deviceId", "1").param("from", ts).param("to", ts), operator, null));
        assertThat(rows).hasSize(1);
        JsonNode reading = rows.get(0);
        assertThat(reading.path("id").asLong()).isEqualTo(id);
        assertThat(LocalDateTime.parse(reading.path("ts").asText())).isEqualTo(LocalDateTime.parse(ts));
    }

    private void seedPeriod(String period, String status, int calcVersion) {
        LocalDateTime ts = LocalDateTime.parse(sampleTime(period));
        boolean submitted = List.of("submitted", "reviewed", "locked").contains(status);
        boolean reviewed = List.of("reviewed", "locked").contains(status);
        boolean locked = "locked".equals(status);
        jdbc.update("""
                insert into accounting_period (org_id, period, status, scope1, scope2, total, calc_version, version,
                      submitted_by, submitted_at, reviewed_by, reviewed_at, approved_by, approved_at, locked_by, locked_at)
                values (?, ?, ?, 10, 20, 30, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, DEMO_ORG_ID, period, status, calcVersion, PERIOD_VERSION,
                submitted ? "TST-submit" : null, submitted ? ts : null, reviewed ? "TST-review" : null, reviewed ? ts : null,
                locked ? "TST-approve" : null, locked ? ts : null, locked ? "TST-lock" : null, locked ? ts : null);
    }

    private Map<String, Object> readingRow(long id) {
        return jdbc.queryForMap("select * from device_reading where org_id = ? and id = ?", DEMO_ORG_ID, id);
    }

    private Map<String, Object> periodRow(String period) {
        return jdbc.queryForMap("select * from accounting_period where org_id = ? and period = ?", DEMO_ORG_ID, period);
    }

    private void assertDraft(String period, int calcVersion) {
        assertThat(periodRow(period)).as("核算期 %s", period)
                .containsEntry("status", "draft")
                .containsEntry("version", PERIOD_VERSION + 1)
                .containsEntry("calc_version", calcVersion)
                .containsEntry("scope1", null).containsEntry("scope2", null).containsEntry("total", null)
                .containsEntry("submitted_by", null).containsEntry("submitted_at", null)
                .containsEntry("reviewed_by", null).containsEntry("reviewed_at", null);
    }

    private static String sampleTime(String month) {
        return month + "-12T08:00:15";
    }

    private static JsonNode ok(Resp response) {
        assertThat(response.http()).as("响应 %s", response.json()).isEqualTo(200);
        return response.body();
    }
}
