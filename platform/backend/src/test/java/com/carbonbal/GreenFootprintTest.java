package com.carbonbal;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

class GreenFootprintTest extends ApiTestSupport {
    private static final String EVIDENCE = "/api/footprints/green-evidences";
    private static final String HEADERS = "环境属性唯一编号,凭证类型,适用月份,电量(MWh),权属和原件依据\n";

    @Test
    @Transactional
    void verifiesPartialEvidenceAndCapsTrialWhileAvoidingDoubleUse() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String member = login("filler", "Test@2026!Pass");
        String csv = "\uFEFF" + HEADERS + "TST-GREEN-0001,绿证,2024-09,80,\"合同，权属与原件编号\"\n";
        assertThat(sendCsv("/preview", member, csv).path("body").path("valid").asBoolean()).isTrue();
        assertThat(sendCsv("/import", member, csv).path("body").asInt()).isEqualTo(1);
        assertThat(sendCsv("/preview", member, csv).path("body").path("valid").asBoolean()).isFalse();
        assertThat(sendCsv("/preview", member, HEADERS + "TST-SAME,绿证,2024-09,2,A\ntst-same,绿电,2024-09,2,B\n")
                .path("body").path("valid").asBoolean()).isFalse();
        var entry = call(get(EVIDENCE).param("period", "2024-09"), admin, null).body().get(0);
        long certificate = entry.path("id").asLong();
        assertThat(entry.path("state").asText()).isEqualTo("pending");
        var fp = call(post("/api/footprints"), admin, footprint("TST-足迹核算 A"));
        long first = fp.body().path("id").asLong();
        var request = trial(certificate, 50);
        assertThat(call(put(path(first)), member, request).http()).isEqualTo(400);

        var approval = Map.of("version", 1, "approved", true, "approvedQuantity", 60, "note", "TST-核对凭证权属与可用量");
        assertThat(call(post(EVIDENCE + "/" + certificate + "/review"), member, approval).http()).isEqualTo(403);
        assertThat(call(post(EVIDENCE + "/" + certificate + "/review"), admin, approval).http()).isEqualTo(200);
        var trial = call(put(path(first)), member, request);
        assertThat(trial.http()).isEqualTo(200);
        assertThat(trial.body().path("trial").path("coveredMwh").decimalValue()).isEqualByComparingTo("50");
        assertThat(trial.body().path("trial").path("deduction").decimalValue()).isEqualByComparingTo("0.20");
        assertThat(trial.body().path("trial").path("adjustedTotal").decimalValue()).isEqualByComparingTo("0.30");
        assertThat(call(get("/api/footprints/" + first), member, null).body().path("footprint").decimalValue()).isEqualByComparingTo("0.50");

        var other = call(post("/api/footprints"), admin, footprint("TST-足迹核算 B"));
        long second = other.body().path("id").asLong();
        var allocated = call(put(path(second)), member, trial(certificate, 90));
        assertThat(allocated.http()).isEqualTo(200);
        assertThat(allocated.body().path("trial").path("coveredMwh").decimalValue()).isEqualByComparingTo("10");
        assertThat(allocated.body().path("trial").path("deduction").decimalValue()).isEqualByComparingTo("0.080000");
        assertThat(call(get(EVIDENCE), member, null).body().get(0).path("available").decimalValue()).isZero();
        assertThat(call(post(path(second) + "/cancel"), member, Map.of("version", 1)).http()).isEqualTo(200);
        assertThat(call(get(EVIDENCE), member, null).body().get(0).path("available").decimalValue()).isEqualByComparingTo("10");
        assertThat(call(put(path(second)), member, trial(certificate, 90)).http()).isEqualTo(409);
        var revised = footprint("TST-足迹核算 A 更正");
        revised.put("version", 0);
        revised.put("unit", "吨");
        assertThat(call(put("/api/footprints/" + first), admin, revised).http()).isEqualTo(200);
        var stale = call(get(path(first)), member, null).body();
        assertThat(stale.path("stale").asBoolean()).isTrue();
        assertThat(stale.path("trial").path("outputUnit").asText()).isEqualTo("件");
    }

    private JsonNode sendCsv(String endpoint, String token, String csv) throws Exception {
        var data = new MockMultipartFile("file", "test.csv", "text/csv", csv.getBytes(StandardCharsets.UTF_8));
        var result = mvc.perform(multipart(EVIDENCE + endpoint).file(data).header("Authorization", "Bearer " + token)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return new com.fasterxml.jackson.databind.ObjectMapper().readTree(result.getResponse().getContentAsByteArray());
    }

    private static Map<String, Object> trial(long evidenceId, int usage) {
        return Map.of("version", 0, "footprintVersion", 0, "period", "2024-09", "usageMwh", usage,
                "originalFactor", 1, "greenFactor", "0.20", "usageBasis", "TST-批次对应电表记录",
                "factorBasis", "TST-原因子和试算因子来源", "evidenceIds", List.of(evidenceId));
    }

    private static Map<String, Object> footprint(String name) {
        return new LinkedHashMap<>(Map.of("name", name, "qty", 100, "unit", "件", "footprint", "0.50",
                "stageMake", "0.20", "stageRaw", "0.20", "stageTransport", "0.10", "boundary", "摇篮到大门", "date", "2024-09-30"));
    }

    private static String path(long id) {
        return "/api/footprints/" + id + "/green-trial";
    }
}
