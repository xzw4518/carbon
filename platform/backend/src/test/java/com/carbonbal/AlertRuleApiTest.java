package com.carbonbal;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

@Transactional
class AlertRuleApiTest extends ApiTestSupport {

    private static final String RULES = "/api/alert-rules";

    @Test
    void alertRuleRequiresPositiveWholeMinutesForCreateAndUpdate() throws Exception {
        String operator = login("filler", "Test@2026!Pass");
        String name = "TST-预警冷却期校验";
        Resp created = call(post(RULES), operator, alertRule(name, null, null));
        assertThat(created.http()).isEqualTo(200);
        assertThat(created.body().path("cool").asInt()).isEqualTo(60);
        String rulePath = RULES + "/" + created.body().path("id").asLong();
        int version = created.body().path("version").asInt();

        for (Number invalid : List.<Number>of(0, -1, new BigDecimal("1.5"))) {
            Resp badCreate = call(post(RULES), operator, alertRule(name, invalid, null));
            Resp badUpdate = call(put(rulePath), operator, alertRule(name, invalid, version));
            assertThat(badCreate.http()).as("新增冷却时间 %s", invalid).isEqualTo(400);
            assertThat(badCreate.code()).isEqualTo("VALIDATION");
            assertThat(badUpdate.http()).as("更新冷却时间 %s", invalid).isEqualTo(400);
            assertThat(badUpdate.code()).isEqualTo("VALIDATION");
        }
        Resp list = call(get(RULES).param("keyword", name), operator, null);
        assertThat(list.http()).isEqualTo(200);
        assertThat(list.body().path("total").asInt()).isEqualTo(1);
        Resp unchanged = call(get(rulePath), operator, null);
        assertThat(unchanged.http()).isEqualTo(200);
        assertThat(unchanged.body().path("version").asInt()).isEqualTo(version);
        assertThat(unchanged.body().path("cool").asInt()).isEqualTo(60);

        Resp minimum = call(post(RULES), operator, alertRule("TST-预警冷却期最小值", 1, null));
        assertThat(minimum.http()).isEqualTo(200);
        assertThat(minimum.body().path("cool").asInt()).isEqualTo(1);
        Resp updated = call(put(rulePath), operator, alertRule(name, 1, version));
        assertThat(updated.http()).isEqualTo(200);
        assertThat(updated.body().path("cool").asInt()).isEqualTo(1);
        Resp defaulted = call(put(rulePath), operator, alertRule(name, null, updated.body().path("version").asInt()));
        assertThat(defaulted.http()).isEqualTo(200);
        assertThat(defaulted.body().path("cool").asInt()).isEqualTo(60);
    }

    @Test
    void alertRuleToggleKeepsLegacyCooldownAndRejectsStaleVersion() throws Exception {
        String operator = login("filler", "Test@2026!Pass");
        Resp created = call(post(RULES), operator, alertRule("TST-历史预警冷却值", 1, null));
        assertThat(created.http()).isEqualTo(200);
        long id = created.body().path("id").asLong();
        int version = created.body().path("version").asInt();
        assertThat(jdbc.update("update alert_rule set cool = 0 where id = ? and org_id = ?", id, DEMO_ORG_ID)).isEqualTo(1);
        String rulePath = RULES + "/" + id;

        Resp disabled = call(post(rulePath + "/toggle"), operator, Map.of("enabled", 0, "version", version));
        assertThat(disabled.http()).isEqualTo(200);
        assertThat(disabled.body().path("version").asInt()).isEqualTo(version + 1);
        Resp stale = call(post(rulePath + "/toggle"), operator, Map.of("enabled", 1, "version", version));
        assertThat(stale.http()).isEqualTo(409);
        assertThat(stale.code()).isEqualTo("VERSION_CONFLICT");

        Resp unchanged = call(get(rulePath), operator, null);
        assertThat(unchanged.http()).isEqualTo(200);
        assertThat(unchanged.body().path("enabled").asInt(-1)).isZero();
        assertThat(unchanged.body().path("version").asInt()).isEqualTo(version + 1);
        assertThat(unchanged.body().path("cool").asInt(-1)).isZero();
        Resp enabled = call(post(rulePath + "/toggle"), operator, Map.of("enabled", 1, "version", version + 1));
        assertThat(enabled.http()).isEqualTo(200);
        assertThat(enabled.body().path("enabled").asInt()).isEqualTo(1);
        assertThat(enabled.body().path("version").asInt()).isEqualTo(version + 2);
        assertThat(enabled.body().path("cool").asInt(-1)).isZero();
    }

    private static Map<String, Object> alertRule(String name, Number cool, Integer version) {
        Map<String, Object> rule = new HashMap<>(Map.of(
                "name", name, "metric", "能耗", "op", "大于", "threshold", 60, "unit", "tce", "level", "一般"));
        if (cool != null) rule.put("cool", cool);
        if (version != null) rule.put("version", version);
        return rule;
    }
}
