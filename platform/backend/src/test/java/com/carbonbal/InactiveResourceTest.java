package com.carbonbal;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.BooleanNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 启停保留台账与既有引用，同时阻止新增关联。 */
@ActiveProfiles("dev")
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:inactive_resource;MODE=MySQL;DATABASE_TO_LOWER=TRUE;CASE_INSENSITIVE_IDENTIFIERS=TRUE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "app.seed.enabled=true",
        "app.jobs.enabled=false"
})
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class InactiveResourceTest extends ApiTestSupport {

    @Test
    void inactiveAssetRemainsVisibleButRejectsNewTradesUntilEnabled() throws Exception {
        String operator = login("filler", "Test@2026!Pass");
        String name = "TST-INACTIVE-ASSET";
        JsonNode asset = ok(call(post("/api/carbon-assets"), operator, Map.of(
                "name", name, "type", "配额资产", "qty", 10, "unit", "tCO2e", "year", 2026)));
        assertInactive(asset, false);
        long id = asset.path("id").asLong();
        String path = "/api/carbon-assets/" + id;

        Map<String, Object> sale = trade(id, "售出");
        long oldTradeId = ok(call(post("/api/carbon-trades"), operator, sale)).path("id").asLong();
        int version = ok(call(get(path), operator, null)).path("version").asInt();

        Resp missingVersion = call(post(path + "/disable"), operator, Map.of());
        assertThat(missingVersion.http()).isEqualTo(400);
        assertThat(missingVersion.code()).isEqualTo("VALIDATION");
        ok(call(post(path + "/disable"), operator, Map.of("version", version)));

        JsonNode inactive = ok(call(get(path), operator, null));
        assertInactive(inactive, true);
        assertThat(inactive.path("status").asText()).isEqualTo(asset.path("status").asText());
        assertThat(inactive.path("version").asInt()).isEqualTo(version + 1);
        assertThat(jdbc.queryForObject("select disabled from carbon_asset where id = ?", Integer.class, id)).isZero();

        JsonNode assetRows = ok(call(get("/api/carbon-assets").param("keyword", name), operator, null)).path("rows");
        assertThat(assetRows.size()).isEqualTo(1);
        assertThat(assetRows.get(0).path("id").asLong()).isEqualTo(id);
        assertInactive(assetRows.get(0), true);
        JsonNode snapshot = ok(call(get("/api/bootstrap"), operator, null));
        assertInactive(snapshotRow(snapshot.path("assets"), id), true);

        Resp stale = call(post(path + "/enable"), operator, Map.of("version", version));
        assertThat(stale.http()).isEqualTo(409);
        assertThat(stale.code()).isEqualTo("VERSION_CONFLICT");
        for (Map<String, Object> tradeRequest : List.of(sale, trade(id, "购入"))) {
            Resp blocked = call(post("/api/carbon-trades"), operator, tradeRequest);
            assertThat(blocked.http()).isEqualTo(400);
            assertThat(blocked.code()).isEqualTo("VALIDATION");
        }
        JsonNode historicalTrade = ok(call(get("/api/carbon-trades/" + oldTradeId), operator, null));
        assertThat(historicalTrade.path("assetId").asLong()).isEqualTo(id);
        JsonNode trades = ok(call(get("/api/carbon-trades").param("assetId", Long.toString(id)), operator, null));
        assertThat(trades.path("total").asLong()).isEqualTo(1);
        assertThat(ok(call(get(path), operator, null)).path("qty").decimalValue()).isEqualByComparingTo("7");

        ok(call(post(path + "/enable"), operator, Map.of("version", version + 1)));
        assertInactive(ok(call(get(path), operator, null)), false);
        ok(call(post("/api/carbon-trades"), operator, sale));
    }

    @Test
    void inactiveFacilityKeepsChildrenAndDevicesButRejectsNewAssignmentsUntilEnabled() throws Exception {
        String admin = login("admin", "Admin@2026!Pass");
        String rootCode = "TST-INACTIVE-ROOT";
        JsonNode root = ok(call(post("/api/facilities"), admin, Map.of("name", "测试厂区", "code", rootCode)));
        assertInactive(root, false);
        long id = root.path("id").asLong();
        int version = root.path("version").asInt();
        String path = "/api/facilities/" + id;
        String childCode = "TST-INACTIVE-CHILD";
        JsonNode child = ok(call(post("/api/facilities"), admin, Map.of(
                "name", "既有车间", "code", childCode, "parentId", id)));
        long childId = child.path("id").asLong();
        String deviceCode = "TST-INACTIVE-METER";
        Map<String, Object> deviceReq = Map.of(
                "name", "既有电表", "code", deviceCode, "energyType", "外购电力", "facilityId", id);
        JsonNode device = ok(call(post("/api/devices"), admin, deviceReq));
        long deviceId = device.path("id").asLong();

        ok(call(post(path + "/disable"), admin, Map.of("version", version)));
        JsonNode inactive = ok(call(get(path), admin, null));
        assertInactive(inactive, true);
        assertThat(inactive.path("version").asInt()).isEqualTo(version + 1);
        assertThat(jdbc.queryForObject("select disabled from facility where id = ?", Integer.class, id)).isZero();

        JsonNode facilityRows = ok(call(get("/api/facilities").param("keyword", rootCode), admin, null)).path("rows");
        assertThat(facilityRows.size()).isEqualTo(1);
        assertThat(facilityRows.get(0).path("id").asLong()).isEqualTo(id);
        assertInactive(facilityRows.get(0), true);
        JsonNode snapshotRoot = snapshotRow(ok(call(get("/api/bootstrap"), admin, null)).path("facilities"), id);
        assertInactive(snapshotRoot, true);
        assertInactive(snapshotRow(snapshotRoot.path("children"), childId), false);
        assertThat(ok(call(get("/api/facilities/" + childId), admin, null)).path("parentId").asLong()).isEqualTo(id);
        assertThat(ok(call(get("/api/devices/" + deviceId), admin, null)).path("facilityId").asLong()).isEqualTo(id);

        Map<String, Object> newChild = Map.of("name", "新增车间", "code", "TST-INACTIVE-NEW-CHILD", "parentId", id);
        Map<String, Object> newDevice = Map.of("name", "新增电表", "code", "TST-INACTIVE-NEW-METER",
                "energyType", "外购电力", "facilityId", id);
        Resp blockedChild = call(post("/api/facilities"), admin, newChild);
        assertThat(blockedChild.http()).isEqualTo(400);
        assertThat(blockedChild.code()).isEqualTo("VALIDATION");
        Resp blockedDevice = call(post("/api/devices"), admin, newDevice);
        assertThat(blockedDevice.http()).isEqualTo(400);
        assertThat(blockedDevice.code()).isEqualTo("VALIDATION");

        String otherCode = "TST-INACTIVE-OTHER-ROOT";
        JsonNode other = ok(call(post("/api/facilities"), admin, Map.of("name", "另一厂区", "code", otherCode)));
        long otherId = other.path("id").asLong();
        Resp blockedMove = call(put("/api/facilities/" + otherId), admin, Map.of(
                "name", "另一厂区", "code", otherCode, "parentId", id, "version", other.path("version").asInt()));
        assertThat(blockedMove.http()).isEqualTo(400);
        assertThat(blockedMove.code()).isEqualTo("VALIDATION");

        JsonNode renamedChild = ok(call(put("/api/facilities/" + childId), admin, Map.of(
                "name", "更名车间", "code", childCode, "parentId", id, "version", child.path("version").asInt())));
        assertThat(renamedChild.path("parentId").asLong()).isEqualTo(id);
        JsonNode renamedDevice = ok(call(put("/api/devices/" + deviceId), admin, Map.of(
                "name", "更名电表", "code", deviceCode, "energyType", "外购电力", "facilityId", id,
                "version", device.path("version").asInt())));
        assertThat(renamedDevice.path("facilityId").asLong()).isEqualTo(id);

        ok(call(post(path + "/enable"), admin, Map.of("version", version + 1)));
        assertInactive(ok(call(get(path), admin, null)), false);
        assertThat(ok(call(post("/api/facilities"), admin, newChild)).path("parentId").asLong()).isEqualTo(id);
        assertThat(ok(call(post("/api/devices"), admin, newDevice)).path("facilityId").asLong()).isEqualTo(id);
    }

    private static Map<String, Object> trade(long assetId, String type) {
        return Map.of("assetId", assetId, "type", type, "qty", 3, "price", 10, "tradeDate", "2026-11-27");
    }

    private static JsonNode ok(Resp response) {
        assertThat(response.http()).as("响应 %s", response.json()).isEqualTo(200);
        return response.body();
    }

    private static void assertInactive(JsonNode row, boolean inactive) {
        assertThat(row.path("inactive")).as("inactive 字段 %s", row).isEqualTo(BooleanNode.valueOf(inactive));
    }

    private static JsonNode snapshotRow(JsonNode rows, long id) {
        for (JsonNode row : rows) {
            if (row.path("dbId").asLong() == id) return row;
        }
        throw new AssertionError("快照缺少记录 dbId=" + id);
    }
}
