package com.carbonbal;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

class SupplierActivityTest extends ApiTestSupport {
    private static final String PATH = "/api/suppliers/activities";
    private static final String ANALYSIS = "/api/analysis/supply-chain/activities";
    private static final String PERIOD = "2024-09";
    private static final String HEADER = "供应商编号,月份,材料编码,材料名称,材料用量,材料单位,材料凭证编号,供应商原提交方,能源名称,能源消费量,能源单位,能源凭证编号\n";

    @Test
    @Transactional
    void returnsThenPublishesSupplyActivityWithSourcesAndAttachment() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String member = login("filler", "Test@2026!Pass");
        long supplier = supplier();
        var form = new LinkedHashMap<String, Object>(Map.of("version", 0, "supplierId", supplier, "period", PERIOD,
                "materialCode", "TST-STEEL", "materialName", "测试钢材", "materialQty", "5.25", "materialUnit", "吨",
                "materialEvidence", "TST-材料报表", "sourceParty", "测试供应商填报员",
                "energies", List.of(Map.of("energy", "电力", "quantity", "10.50", "unit", "MWh", "evidence", "TST-能源抄表"))));
        var draft = call(post(PATH), member, form);
        assertThat(draft.http()).isEqualTo(200);
        long id = draft.body().path("activity").path("id").asLong();
        assertThat(call(get(ANALYSIS).param("period", PERIOD), member, null).body().path("records").size()).isZero();
        byte[] original = "%PDF-1.4\nTest original\n%%EOF".getBytes(StandardCharsets.UTF_8);
        var proof = new MockMultipartFile("file", "TST-original.pdf", "application/pdf", original);
        assertThat(mvc.perform(multipart("/api/files").file(proof).param("bizType", "SUPPLIER_ACTIVITY ")
                .param("bizId", Long.toString(id)).header("Authorization", "Bearer " + admin))
                .andReturn().getResponse().getStatus()).isEqualTo(403);
        var attached = multipartResult(PATH + "/" + id + "/attachments", member, proof, "1");
        long fileId = attached.path("body").path("attachments").get(0).path("id").asLong();
        String analysisProof = ANALYSIS + "/" + id + "/attachments/" + fileId;
        assertThat(call(get(analysisProof), admin, null).http()).isEqualTo(404);
        assertThat(call(get("/api/files/" + fileId + "/download"), admin, null).http()).isEqualTo(404);
        assertThat(call(post(PATH + "/" + id + "/submit"), member, Map.of("version", 1)).http()).isEqualTo(409);
        var submitted = call(post(PATH + "/" + id + "/submit"), member, Map.of("version", 2));
        assertThat(submitted.body().path("activity").path("status").asText()).isEqualTo("submitted");
        var sendBack = Map.of("version", 3, "approved", false, "note", "TST-请补正电量");
        assertThat(call(post(PATH + "/" + id + "/review"), member, sendBack).http()).isEqualTo(403);
        var returned = call(post(PATH + "/" + id + "/review"), admin, sendBack);
        assertThat(returned.body().path("activity").path("status").asText()).isEqualTo("returned");
        assertThat(call(get(ANALYSIS).param("period", PERIOD), member, null).body().path("records").size()).isZero();
        form.put("version", 4);
        form.put("energies", List.of(Map.of("energy", "电力", "quantity", "12.25", "unit", "MWh", "evidence", "TST-电量更正凭证")));
        var corrected = call(put(PATH + "/" + id), member, form);
        assertThat(corrected.http()).isEqualTo(200);
        assertThat(corrected.body().path("activity").path("reviewNote").asText()).isEqualTo("TST-请补正电量");
        assertThat(call(post(PATH + "/" + id + "/submit"), member, Map.of("version", 5)).http()).isEqualTo(200);
        assertThat(call(post(PATH + "/" + id + "/review"), admin, Map.of("version", 6, "approved", true, "note", "TST-核查无误")).http()).isEqualTo(200);
        var approved = call(get(ANALYSIS).param("period", PERIOD).param("supplierId", Long.toString(supplier)), member, null)
                .body().path("records").get(0);
        assertThat(approved.path("activity").path("sourceParty").asText()).isEqualTo("测试供应商填报员");
        assertThat(approved.path("activity").path("materialQty").decimalValue()).isEqualByComparingTo("5.25");
        assertThat(approved.path("energies").get(0).path("quantity").decimalValue()).isEqualByComparingTo("12.25");
        assertThat(approved.path("energies").get(0).path("evidence").asText()).isEqualTo("TST-电量更正凭证");
        var result = mvc.perform(get(analysisProof).header("Authorization", "Bearer " + member)).andReturn().getResponse();
        assertThat(result.getStatus()).isEqualTo(200);
        assertThat(result.getContentAsByteArray()).isEqualTo(original);
        form.put("version", 7);
        assertThat(call(put(PATH + "/" + id), member, form).http()).isEqualTo(400);
    }

    @Test
    @Transactional
    void importsMultipleEnergyLinesAsOneDraftAndRejectsDuplicateDrafts() throws Exception {
        String member = login("filler", "Test@2026!Pass");
        long supplier = supplier();
        String prefix = "SP-" + supplier + "," + PERIOD + ",TST-AL,测试铝材,7.5,吨,TST-材料凭证,测试供应商,";
        String csv = HEADER + prefix + "电力,2.5,MWh,TST-电表\n" + prefix + "天然气,101,Nm3,TST-燃气票\n";
        var data = new MockMultipartFile("file", "TST.csv", "text/csv", csv.getBytes(StandardCharsets.UTF_8));
        var preview = multipartResult(PATH + "/preview", member, data, null).path("body");
        assertThat(preview.path("valid").asBoolean()).isTrue();
        assertThat(preview.path("submissions").asInt()).isEqualTo(1);
        assertThat(multipartResult(PATH + "/import", member, data, null).path("body").asInt()).isEqualTo(1);
        var saved = call(get(PATH).param("period", PERIOD).param("status", "draft"), member, null).body().path("records").get(0);
        assertThat(saved.path("activity").path("materialQty").decimalValue()).isEqualByComparingTo("7.5");
        assertThat(saved.path("activity").path("sourceMethod").asText()).isEqualTo("csv");
        assertThat(saved.path("energies").size()).isEqualTo(2);
        assertThat(multipartResult(PATH + "/preview", member, data, null).path("body").path("valid").asBoolean()).isFalse();
        assertThat(call(get(ANALYSIS).param("period", PERIOD), member, null).body().path("records").size()).isZero();
    }

    private long supplier() {
        return jdbc.queryForObject("select min(id) from supplier where org_id=1 and disabled=0", Long.class);
    }

    private JsonNode multipartResult(String path, String token, MockMultipartFile file, String version) throws Exception {
        var request = multipart(path).file(file).header("Authorization", "Bearer " + token);
        if (version != null) request.param("version", version);
        var result = mvc.perform(request).andReturn().getResponse();
        assertThat(result.getStatus()).isEqualTo(200);
        return new ObjectMapper().readTree(result.getContentAsByteArray());
    }
}
