package com.carbonbal;

import com.carbonbal.job.ScheduledJobs;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

@Transactional
class P0ExperienceTest extends ApiTestSupport {
    @Autowired ScheduledJobs jobs;
    @Autowired org.apache.ibatis.session.SqlSession session;

    private JsonNode read(String path, String token) throws Exception {
        // 同一回滚事务内用 JDBC 切换场景后，按真实请求边界清理 MyBatis 一级缓存。
        session.clearCache();
        Resp response = call(get("/api/" + path), token, null);
        assertThat(response.http()).as(path).isEqualTo(200);
        return response.body();
    }

    @Test
    void yearBasisAndZeroAndFallback() throws Exception {
        String token = login("admin", "Admin@2026!Pass");
        String path = "analysis/quota?year=2026";
        jdbc.update("update quota_year set total_qty=27700 where org_id=1 and quota_year=2026");
        var basis = read(path, token).path("quotaBasis");
        assertThat(basis.path("registered").decimalValue()).isEqualByComparingTo("27700");
        assertThat(basis.path("difference").decimalValue())
                .isEqualByComparingTo(new BigDecimal("27700").subtract(basis.path("estimated").decimalValue()));
        jdbc.update("update quota_year set total_qty=0 where org_id=1 and quota_year=2026");
        assertThat(read(path, token).at("/kpis/2/value").asText()).isEqualTo("—");
        jdbc.update("update quota_year set disabled=1 where org_id=1 and quota_year=2026");
        assertThat(read(path, token).at("/kpis/0/foot").asText()).contains("资产推算");
        var missing = read("analysis/quota?year=2038", token);
        assertThat(missing.at("/quotaBasis/year").asInt()).isEqualTo(2038);
        assertThat(missing.at("/kpis/0/value").asText()).isEqualTo("—");
        assertThat(missing.at("/series").size()).isOne();
        assertThat(missing.at("/table/rows/0/gap").isNumber()).isFalse();
    }

    @Test
    void noBaseAndValidGroupReadings() throws Exception {
        String token = login("admin", "Admin@2026!Pass");
        assertThat(read("bootstrap?year=2002", token).at("/kpi/energyYoY").isNumber()).isFalse();
        jdbc.update("update device_reading set status='异常' where org_id=1 and client_request_id='seed-06'");
        var group = read("group/summary?year=2026", token);
        assertThat(group.path("energyUnit").asText()).isEqualTo("tce");
        assertThat(group.at("/orgs/0/excluded").asInt()).isPositive();
        assertThat(group.at("/orgs/0/activities").size()).isGreaterThan(1);
        String energy = read("analysis/energy-consumption?from=2026-01&to=2026-12", token).at("/kpis/0/value").asText();
        assertThat(group.path("totalEnergy").decimalValue().setScale(2, java.math.RoundingMode.HALF_UP))
                .isEqualByComparingTo(energy);
    }

    @Test
    void supplierCoverageExcludesDraftAndOtherYear() throws Exception {
        String token = login("admin", "Admin@2026!Pass");
        jdbc.update("""
                insert into supplier_activity_month
                (org_id,supplier_id,period,material_code,material_name,material_qty,material_unit,material_evidence,
                 source_party,source_method,status,version,saved_by)
                values (1,1,'2026-09','TST-P0','TST-P0',1,'吨','TST-P0','TST-P0','manual','draft',1,'admin')
                """);
        String path = "analysis/supply-chain?year=2026";
        var first = read(path, token);
        assertThat(first.path("series").size()).isZero();
        assertThat(first.path("kpis").toString()).doesNotContain("足迹总量", "最高足迹");
        assertThat(first.at("/kpis/2/value").asText()).startsWith("0 /");
        jdbc.update("update supplier_activity_month set status='approved' where material_code='TST-P0'");
        assertThat(read(path, token).at("/kpis/2/value").asText()).startsWith("1 /");
        jdbc.update("update supplier_activity_month set period='2025-09' where material_code='TST-P0'");
        assertThat(read(path, token).at("/kpis/2/value").asText()).startsWith("0 /");
    }

    @Test
    void comparisonIsFrozenOnNewAlerts() throws Exception {
        jdbc.update("update alert_rule set op='小于', threshold=999999 where org_id=1 and metric='能耗'");
        jdbc.update("update alert_record set disabled=1 where org_id=1 and rule_id is not null");
        jobs.scanOrg(1L);
        jdbc.update("update alert_rule set op='大于' where org_id=1");
        assertThat(jdbc.queryForObject("select count(*) from alert_record where org_id=1 and trigger_op='小于'", Integer.class)).isPositive();
        assertThat(jdbc.queryForObject("select count(*) from alert_record where org_id=1 and trigger_op is null", Integer.class)).isPositive();
    }
}
