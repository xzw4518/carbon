package com.carbonbal;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

@SpringBootTest(properties = {
        "app.seed.energy-balance=true",
        "spring.datasource.url=jdbc:h2:mem:balance-demo-test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;CASE_INSENSITIVE_IDENTIFIERS=TRUE;DB_CLOSE_DELAY=-1"
})
@DirtiesContext
class EnergyBalanceDemoTest extends ApiTestSupport {
    @Test
    void closedAndPeakScenariosAgreeWithOtherAnalysisPagesAndAlerts() throws Exception {
        String token = login("admin", "Admin@2026!Pass");
        JsonNode april = month("energy-balance", "2025-04", token);
        assertThat(april.path("demoMonths").size()).isEqualTo(6);
        assertThat(april.path("balance").path("status").asText()).isEqualTo("closed");
        assertThat(april.path("balance").path("differenceTce").decimalValue()).isZero();
        assertThat(april.path("suggestions").isEmpty()).isTrue();

        JsonNode june = month("energy-balance", "2025-06", token);
        assertThat(june.path("totalTce").decimalValue()).isGreaterThan(april.path("totalTce").decimalValue());
        assertThat(june.path("balance").path("differenceTce").decimalValue()).isEqualByComparingTo("8.25");
        assertThat(june.path("balance").path("status").asText()).isEqualTo("warning");
        assertThat(june.path("suggestions").toString()).contains("单耗高于3级阈值", "差额超出容差");
        assertThat(month("energy-consumption", "2025-06", token).path("series").get(0).path("values").get(0).decimalValue())
                .isEqualByComparingTo(june.path("totalTce").decimalValue());
        assertThat(month("energy-flow", "2025-06", token).path("sankey").path("layers").get(0).get(0).path("value").decimalValue())
                .isEqualByComparingTo(june.path("totalTce").decimalValue().setScale(2, java.math.RoundingMode.HALF_UP));
        assertThat(new BigDecimal(month("energy-efficiency", "2025-06", token).path("kpis").get(1).path("value").asText()))
                .isEqualByComparingTo(june.path("intensity").decimalValue());
        JsonNode alerts = call(get("/api/alert-records").param("from", "2025-06-01T00:00:00")
                .param("to", "2025-06-30T23:59:59"), token, null).body().path("rows");
        assertThat(alerts.get(0).path("metricValue").decimalValue()).isEqualByComparingTo("8.25");
        assertThat(alerts.get(0).path("threshold").decimalValue()).isEqualByComparingTo("0.05");
    }

    @Test
    void abnormalZeroAndMissingScenariosStayDistinct() throws Exception {
        String token = login("admin", "Admin@2026!Pass");
        JsonNode july = month("energy-balance", "2025-07", token);
        assertThat(july.path("months").get(0).path("outputStatus").asText()).isEqualTo("total");
        assertThat(july.path("months").get(0).path("outputWan").decimalValue()).isEqualByComparingTo("460.5");
        assertThat(july.path("balance").path("inputTce").decimalValue()).isEqualByComparingTo("36.2");
        assertThat(july.path("balance").hasNonNull("lossTce")).isFalse();
        assertThat(july.path("suggestions").toString()).contains("核查未计入读数", "补齐能量平衡计量");
        assertThat(month("energy-consumption", "2025-07", token).path("series").get(0).path("values").get(0).decimalValue())
                .isEqualByComparingTo(july.path("totalTce").decimalValue());
        JsonNode august = month("energy-balance", "2025-08", token);
        assertThat(august.path("totalTce").decimalValue()).isZero();
        assertThat(august.path("balance").path("differenceTce").decimalValue()).isZero();
        assertThat(august.hasNonNull("intensity")).isFalse();
        JsonNode september = month("energy-balance", "2025-09", token);
        assertThat(september.hasNonNull("totalTce")).isFalse();
        assertThat(september.path("balance").hasNonNull("differenceTce")).isFalse();
        assertThat(month("energy-consumption", "2025-09", token).path("series").get(0).path("values").get(0).isNull()).isTrue();
    }

    private JsonNode month(String analysis, String period, String token) throws Exception {
        Resp response = call(get("/api/analysis/" + analysis).param("from", period).param("to", period), token, null);
        assertThat(response.http()).isEqualTo(200);
        return response.body();
    }
}
