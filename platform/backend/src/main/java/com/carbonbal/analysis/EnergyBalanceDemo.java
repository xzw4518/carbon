package com.carbonbal.analysis;

import com.carbonbal.analysis.AnalysisDtos.DemoMonth;
import com.carbonbal.analysis.EnergyBoundaryService.Metering;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import javax.sql.DataSource;
import java.io.InputStream;
import java.math.BigDecimal;
import java.sql.Connection;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 独立的 H2 演示样本。业务读数与台账走常规接口，边界计量单独模拟。 */
@Component
@Profile("dev & !prod")
@ConditionalOnProperty(name = {"app.seed.enabled", "app.seed.energy-balance"}, havingValue = "true")
public class EnergyBalanceDemo implements ApplicationRunner {
    private static final Logger LOG = LoggerFactory.getLogger(EnergyBalanceDemo.class);
    private static final long ORG = 1L;
    private static final String SEED = "energy-balance-demo";
    private static final String ALERT_TITLE = EnergyBoundaryService.SIMULATED_ALERT_TITLE;
    private final JdbcTemplate jdbc;
    private final DataSource dataSource;
    private final ObjectMapper mapper;
    private Dataset dataset;

    public EnergyBalanceDemo(JdbcTemplate jdbc, DataSource dataSource, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.dataSource = dataSource;
        this.mapper = mapper;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) throws Exception {
        try (Connection conn = dataSource.getConnection()) {
            if (!conn.getMetaData().getURL().startsWith("jdbc:h2:mem:")) {
                throw new IllegalStateException("能效演示仅可写入 H2 内存测试库");
            }
        }
        Dataset fixture;
        try (InputStream in = new ClassPathResource("demo/energy-balance.json").getInputStream()) {
            fixture = mapper.readValue(in, Dataset.class);
        }
        for (Month month : fixture.months()) {
            if (occupied(month.period())) {
                LOG.warn("跳过能效演示，月份 {} 已有其他业务数据", month.period());
                return;
            }
        }
        Map<String, Long> deviceIds = new HashMap<>();
        Map<String, Long> productIds = new HashMap<>();
        Map<String, Meter> meters = new HashMap<>();
        for (Meter meter : fixture.devices()) {
            meters.put(meter.code(), meter);
            deviceIds.put(meter.code(), seedDevice(meter));
        }
        for (ProductSpec product : fixture.products()) {
            productIds.put(product.code(), seedProduct(product));
        }
        for (Month month : fixture.months()) {
            seedMonth(month, fixture.tolerance(), meters, deviceIds, productIds);
        }
        this.dataset = fixture;
        LOG.info("能效平衡演示数据已就绪，{} 个典型月份", fixture.months().size());
    }

    private boolean occupied(String period) {
        YearMonth month = YearMonth.parse(period);
        return found("""
                select count(*) from device_reading where org_id = ? and ts >= ? and ts < ? and created_by <> ?
                """, ORG, month.atDay(1).atStartOfDay(), month.plusMonths(1).atDay(1).atStartOfDay(), SEED)
                || found("select count(*) from production_value where org_id = ? and period = ? and coalesce(created_by, '') <> ?", ORG, period, SEED)
                || found("select count(*) from total_value where org_id = ? and period = ? and coalesce(created_by, '') <> ?", ORG, period, SEED)
                || found("select count(*) from energy_boundary_metering where org_id = ? and period = ? and created_by <> ?", ORG, period, SEED);
    }

    private long seedDevice(Meter meter) {
        List<Long> ids = jdbc.queryForList("select id from device where org_id = ? and code = ?", Long.class, ORG, meter.code());
        if (!ids.isEmpty()) return ids.get(0);
        jdbc.update("""
                insert into device (org_id, name, code, energy_type, unit, status, disabled)
                values (?, ?, ?, ?, ?, 'online', false)
                """, ORG, meter.name(), meter.code(), meter.energyType(), meter.unit());
        return jdbc.queryForObject("select id from device where org_id = ? and code = ?", Long.class, ORG, meter.code());
    }

    private long seedProduct(ProductSpec product) {
        List<Long> ids = jdbc.queryForList("select id from product where org_id = ? and code = ?", Long.class, ORG, product.code());
        if (!ids.isEmpty()) return ids.get(0);
        jdbc.update("""
                insert into product (org_id, name, code, type, cls, unit, l1, l2, l3, created_by)
                values (?, ?, ?, '一般产品', '工业产品', '吨', ?, ?, ?, ?)
                """, ORG, product.name(), product.code(), product.l1(), product.l2(), product.l3(), SEED);
        return jdbc.queryForObject("select id from product where org_id = ? and code = ?", Long.class, ORG, product.code());
    }

    private void seedMonth(Month month, BigDecimal tolerance, Map<String, Meter> meters,
                           Map<String, Long> deviceIds, Map<String, Long> productIds) {
        YearMonth date = YearMonth.parse(month.period());
        for (int i = 0; i < month.readings().size(); i++) {
            Reading reading = month.readings().get(i);
            Meter meter = meters.get(reading.device());
            String requestId = SEED + "-" + month.period() + "-" + i;
            if (found("select count(*) from device_reading where org_id = ? and client_request_id = ?", ORG, requestId)) continue;
            jdbc.update("""
                    insert into device_reading (org_id, device_id, ts, qty, unit, rate, source, status, client_request_id, created_by)
                    values (?, ?, ?, ?, ?, ?, '手工补录', ?, ?, ?)
                    """, ORG, deviceIds.get(meter.code()), date.atDay(8 + i * 3).atTime(8, 0),
                    reading.qty(), meter.unit(), meter.rate(), reading.status() == null ? "正常" : reading.status(), requestId, SEED);
        }
        for (ProductOutput output : month.output()) {
            long productId = productIds.get(output.product());
            if (found("select count(*) from production_value where org_id = ? and period = ? and product_id = ?", ORG, month.period(), productId)) continue;
            String name = jdbc.queryForObject("select name from product where org_id = ? and id = ?", String.class, ORG, productId);
            jdbc.update("""
                    insert into production_value (org_id, period, product_id, product_name, output_value, unit, qty, qty_unit, created_by)
                    values (?, ?, ?, ?, ?, '万元', ?, '吨', ?)
                    """, ORG, month.period(), productId, name, output.value(), output.qty(), SEED);
        }
        if (month.totalOutput() != null && !found("select count(*) from total_value where org_id = ? and period = ?", ORG, month.period())) {
            jdbc.update("""
                    insert into total_value (org_id, period, name, output_value, unit, qty, qty_unit, created_by)
                    values (?, ?, '演示全厂生产总值', ?, '万元', ?, '吨', ?)
                    """, ORG, month.period(), month.totalOutput().value(), month.totalOutput().qty(), SEED);
        }
        Metering metering = month.metering();
        if (metering == null) return;
        if (!found("select count(*) from energy_boundary_metering where org_id = ? and period = ?", ORG, month.period())) {
            jdbc.update("insert into energy_boundary_metering"
                            + " (org_id, period, input_tce, utilization_tce, loss_tce, tolerance_tce, simulated, created_by)"
                            + " values (?, ?, ?, ?, ?, ?, true, ?)",
                    ORG, month.period(), metering.input(), metering.utilization(), metering.loss(), tolerance, SEED);
        }
        if (!metering.exceeds(tolerance)) return;
        var occurredAt = date.atEndOfMonth().atTime(20, 0);
        if (!found("select count(*) from alert_record where org_id = ? and title = ? and occurred_at = ?", ORG, ALERT_TITLE, occurredAt)) {
            jdbc.update("""
                    insert into alert_record (org_id, title, level, metric, metric_value, threshold, unit, occurred_at, status, is_read, remark)
                    values (?, ?, 'high', '能耗', ?, ?, 'tce', ?, 'open', 0, '演示计量：指标值为平衡差额绝对值')
                    """, ORG, ALERT_TITLE, metering.difference().abs(), tolerance, occurredAt);
        }
    }

    private boolean found(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args) > 0;
    }

    List<DemoMonth> scenarios(long orgId) {
        if (orgId != ORG || dataset == null) return List.of();
        return dataset.months().stream().map(month -> new DemoMonth(month.period(), month.label())).toList();
    }

    private record Dataset(BigDecimal tolerance, List<Meter> devices, List<ProductSpec> products, List<Month> months) {}
    private record Meter(String code, String name, String energyType, String unit, BigDecimal rate) {}
    private record ProductSpec(String code, String name, BigDecimal l1, BigDecimal l2, BigDecimal l3) {}
    private record ProductOutput(String product, BigDecimal value, BigDecimal qty) {}
    private record TotalOutput(BigDecimal value, BigDecimal qty) {}
    private record Reading(String device, BigDecimal qty, String status) {}
    private record Month(String period, String label, List<Reading> readings, List<ProductOutput> output,
                         TotalOutput totalOutput, Metering metering) {
        Month {
            if (output == null) output = List.of();
        }
    }
}
