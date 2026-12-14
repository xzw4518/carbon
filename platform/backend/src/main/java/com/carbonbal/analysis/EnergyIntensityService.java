package com.carbonbal.analysis;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.carbonbal.analysis.AnalysisDtos.EnergyMonth;
import com.carbonbal.audit.AuditService;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.auth.PageAccess;
import com.carbonbal.common.BizException;
import com.carbonbal.output.EnergyOutputMath;
import com.carbonbal.output.ProductionValue;
import com.carbonbal.output.ProductionValueMapper;
import com.carbonbal.output.TotalValue;
import com.carbonbal.output.TotalValueMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class EnergyIntensityService {
    private static final Set<String> PRODUCT_METHODS = Set.of("metered", "allocated");
    private final JdbcTemplate jdbc;
    private final EnergyBalanceService energy;
    private final ProductionValueMapper production;
    private final TotalValueMapper totals;
    private final AuditService audit;

    public EnergyIntensityService(JdbcTemplate jdbc, EnergyBalanceService energy, ProductionValueMapper production,
                                  TotalValueMapper totals, AuditService audit) {
        this.jdbc = jdbc;
        this.energy = energy;
        this.production = production;
        this.totals = totals;
        this.audit = audit;
    }

    public record Edit(BigDecimal amount, String method, String evidence, Integer version) {}
    public record Basis(BigDecimal amount, String method, String evidence, int version) {}
    public record ProductMonth(String period, long productId, long productionId, String product, BigDecimal quantity,
                               String unit, Basis basis, String status, BigDecimal intensity) {}
    public record ProductPeriod(long productId, String product, String unit, BigDecimal energyTce,
                                BigDecimal quantity, BigDecimal intensity) {}
    public record LedgerAmount(int records, BigDecimal amountWan) {}
    public record OutputCheck(LedgerAmount production, LedgerAmount factory, BigDecimal differenceWan) {}

    // 仅对有两本台账权限的账号提供对照。无记录、单位不明和零值互不替代。
    private static OutputCheck compareLedgers(List<ProductionValue> products, List<TotalValue> totals) {
        if (!PageAccess.allows("production.value") || !PageAccess.allows("total.value")) return null;
        BigDecimal production = products.isEmpty() ? null : total(products,
                p -> "万元".equals(p.getUnit()) ? p.getOutputValue() : null);
        BigDecimal factory = totals.isEmpty() ? null : total(totals,
                t -> "万元".equals(t.getUnit()) ? t.getOutputValue() : null);
        return new OutputCheck(new LedgerAmount(products.size(), production), new LedgerAmount(totals.size(), factory),
                production == null || factory == null ? null : production.subtract(factory));
    }

    public record Month(String period, BigDecimal energyTce, boolean meterComplete, int excludedReadings,
                        BigDecimal outputWan, String outputSource, List<Long> outputRecordIds, Basis valueAdded,
                        BigDecimal outputIntensity, BigDecimal valueAddedIntensity, boolean locked,
                        List<ProductMonth> products, OutputCheck outputCheck) {}
    public record View(List<Month> months, List<ProductPeriod> products, boolean canEdit,
                       BigDecimal totalEnergyTce, BigDecimal totalOutputIntensity, BigDecimal totalValueAddedIntensity) {}

    @Transactional(readOnly = true)
    public View view(String from, String to) {
        var range = AnalysisSupport.range(from, to, YearMonth.now().minusMonths(1));
        String first = range.from().toString(), last = range.to().toString();
        long org = CurrentUser.orgId();
        var products = production.selectList(Wrappers.<ProductionValue>lambdaQuery()
                        .eq(ProductionValue::getOrgId, org).eq(ProductionValue::getDisabled, 0)
                        .between(ProductionValue::getPeriod, first, last)
                        .orderByAsc(ProductionValue::getProductId))
                .stream().collect(Collectors.groupingBy(ProductionValue::getPeriod));
        var totalRecords = totals.selectList(Wrappers.<TotalValue>lambdaQuery()
                        .eq(TotalValue::getOrgId, org).eq(TotalValue::getDisabled, 0)
                        .between(TotalValue::getPeriod, first, last))
                .stream().collect(Collectors.groupingBy(TotalValue::getPeriod));
        Map<String, Basis> values = new HashMap<>();
        jdbc.query("""
                select period, amount_wan, evidence, version from industrial_value_added
                where org_id = ? and period between ? and ?
                """, rs -> { values.put(rs.getString(1), new Basis(rs.getBigDecimal(2), "finance", rs.getString(3), rs.getInt(4))); },
                org, first, last);
        Map<String, Map<Long, Basis>> shares = new HashMap<>();
        jdbc.query("""
                select period, product_id, energy_tce, method, evidence, version from product_energy_basis
                where org_id = ? and period between ? and ?
                """, rs -> { shares.computeIfAbsent(rs.getString(1), key -> new HashMap<>())
                        .put(rs.getLong(2), new Basis(rs.getBigDecimal(3), rs.getString(4), rs.getString(5), rs.getInt(6))); },
                org, first, last);
        Set<String> locked = Set.copyOf(jdbc.queryForList("""
                select period from accounting_period where org_id = ? and period between ? and ?
                and status in ('approved', 'locked')
                """, String.class, org, first, last));

        List<Month> months = new ArrayList<>();
        for (EnergyMonth metered : energy.analyze(first, last).months()) {
            String period = metered.period();
            int excluded = metered.fuels().stream().mapToInt(AnalysisDtos.EnergyFuel::excluded).sum();
            boolean complete = metered.tce() != null && excluded == 0;
            List<ProductionValue> rows = products.getOrDefault(period, List.of());
            Map<Long, Basis> productBasis = shares.getOrDefault(period, Map.of());
            BigDecimal attributed = rows.stream().map(r -> productBasis.get(r.getProductId()))
                    .filter(b -> b != null).map(Basis::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
            boolean excess = complete && attributed.compareTo(metered.tce()) > 0;
            List<ProductMonth> breakdown = rows.stream()
                    .map(row -> productMonth(row, productBasis.get(row.getProductId()), excess)).toList();
            List<Long> sources = switch (metered.outputStatus()) {
                case "product" -> rows.stream().map(ProductionValue::getId).toList();
                case "total" -> totalRecords.getOrDefault(period, List.of()).stream().map(TotalValue::getId).toList();
                default -> List.of();
            };
            Basis added = values.get(period);
            months.add(new Month(period, metered.tce(), complete, excluded, metered.outputWan(), metered.outputStatus(),
                    sources, added, complete ? EnergyOutputMath.intensity(metered.tce(), metered.outputWan()) : null,
                    complete && added != null ? EnergyOutputMath.intensity(metered.tce(), added.amount()) : null,
                    locked.contains(period), breakdown, compareLedgers(rows, totalRecords.getOrDefault(period, List.of()))));
        }
        BigDecimal tce = total(months, m -> m.meterComplete() ? m.energyTce() : null);
        return new View(months, productPeriods(months), "admin".equals(CurrentUser.role()), tce,
                EnergyOutputMath.intensity(tce, total(months, Month::outputWan)),
                EnergyOutputMath.intensity(tce, total(months, m -> m.valueAdded() == null ? null : m.valueAdded().amount())));
    }

    private static ProductMonth productMonth(ProductionValue row, Basis basis, boolean excess) {
        String unit = row.getQtyUnit();
        String status = excess ? "excess" : row.getQty() == null || row.getQty().signum() <= 0
                || unit == null || unit.isBlank() ? "quantity_required" : basis == null ? "basis_required" : "ready";
        return new ProductMonth(row.getPeriod(), row.getProductId(), row.getId(), row.getProductName(), row.getQty(),
                unit, basis, status, "ready".equals(status) ? EnergyOutputMath.intensity(basis.amount(), row.getQty()) : null);
    }

    private static List<ProductPeriod> productPeriods(List<Month> months) {
        var grouped = months.stream().flatMap(m -> m.products().stream())
                .collect(Collectors.groupingBy(ProductMonth::productId, java.util.TreeMap::new, Collectors.toList()));
        return grouped.values().stream().map(rows -> {
            ProductMonth last = rows.get(rows.size() - 1);
            boolean comparable = rows.size() == months.size() && rows.stream().allMatch(
                    r -> r.intensity() != null && Objects.equals(last.unit(), r.unit()));
            BigDecimal energy = comparable ? total(rows, r -> r.basis().amount()) : null;
            BigDecimal quantity = comparable ? total(rows, ProductMonth::quantity) : null;
            return new ProductPeriod(last.productId(), last.product(), last.unit(), energy, quantity,
                    EnergyOutputMath.intensity(energy, quantity));
        }).toList();
    }

    private static <T> BigDecimal total(List<T> rows, Function<T, BigDecimal> value) {
        BigDecimal sum = BigDecimal.ZERO;
        for (T row : rows) {
            BigDecimal amount = value.apply(row);
            if (amount == null) return null;
            sum = sum.add(amount);
        }
        return sum;
    }

    @Transactional
    public void saveValueAdded(String period, Edit request) {
        validate(period, request, true);
        long org = CurrentUser.orgId();
        ensureEditable(org, period);
        Basis before = valueBasis(org, period);
        Basis after = next(before, request, "finance");
        try {
            int n = before == null
                    ? jdbc.update("insert into industrial_value_added values (?, ?, ?, ?, ?)",
                            org, period, after.amount(), after.evidence(), after.version())
                    : jdbc.update("""
                            update industrial_value_added set amount_wan = ?, evidence = ?, version = ?
                            where org_id = ? and period = ? and version = ?
                            """, after.amount(), after.evidence(), after.version(), org, period, before.version());
            if (n != 1) throw conflict();
        } catch (DuplicateKeyException ex) {
            throw conflict();
        }
        audit.record("industrial_value_added", period, before == null ? "create" : "update", before, after, org);
    }

    @Transactional
    public void saveProduct(String period, long productId, Edit request) {
        validate(period, request, false);
        if (request.method() == null || !PRODUCT_METHODS.contains(request.method())) {
            throw BizException.validation("请选择专属计量或已确认分摊");
        }
        long org = CurrentUser.orgId();
        ensureEditable(org, period);
        // 串行核对同租户的归属写入，避免不同产品同时分配造成累计超额。
        jdbc.queryForObject("select id from org where id = ? for update", Long.class, org);
        if (production.selectCount(Wrappers.<ProductionValue>lambdaQuery()
                .eq(ProductionValue::getOrgId, org).eq(ProductionValue::getPeriod, period)
                .eq(ProductionValue::getProductId, productId).eq(ProductionValue::getDisabled, 0)) == 0) {
            throw BizException.notFound("该月没有此产品的产值记录");
        }
        Month month = view(period, period).months().get(0);
        BigDecimal others = month.products().stream().filter(p -> p.productId() != productId && p.basis() != null)
                .map(p -> p.basis().amount()).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (month.meterComplete() && others.add(request.amount()).compareTo(month.energyTce()) > 0) {
            throw BizException.validation("该月产品归属量合计超过企业已计量综合能耗");
        }
        Basis before = month.products().stream().filter(p -> p.productId() == productId)
                .findFirst().orElseThrow().basis();
        Basis after = next(before, request, request.method());
        try {
            int n = before == null
                    ? jdbc.update("insert into product_energy_basis values (?, ?, ?, ?, ?, ?, ?)",
                            org, period, productId, after.amount(), after.method(), after.evidence(), after.version())
                    : jdbc.update("""
                            update product_energy_basis set energy_tce = ?, method = ?, evidence = ?, version = ?
                            where org_id = ? and period = ? and product_id = ? and version = ?
                            """, after.amount(), after.method(), after.evidence(), after.version(),
                            org, period, productId, before.version());
            if (n != 1) throw conflict();
        } catch (DuplicateKeyException ex) {
            throw conflict();
        }
        audit.record("product_energy_basis", period + "/" + productId, before == null ? "create" : "update", before, after, org);
    }

    private Basis valueBasis(long org, String period) {
        return jdbc.query("""
                select amount_wan, evidence, version from industrial_value_added where org_id = ? and period = ?
                """, (rs, n) -> new Basis(rs.getBigDecimal(1), "finance", rs.getString(2), rs.getInt(3)), org, period)
                .stream().findFirst().orElse(null);
    }

    private void ensureEditable(long org, String period) {
        List<String> state = jdbc.queryForList("""
                select status from accounting_period where org_id = ? and period = ? for update
                """, String.class, org, period);
        if (state.contains("approved") || state.contains("locked")) {
            throw BizException.locked("该月份已批准或锁定，请按期间管理流程更正");
        }
    }

    private static void validate(String period, Edit request, boolean positive) {
        try {
            if (!YearMonth.parse(period).toString().equals(period) || period.length() != 7) throw new IllegalArgumentException();
        } catch (DateTimeParseException | IllegalArgumentException e) {
            throw BizException.validation("月份格式为 YYYY-MM");
        }
        if (request == null || request.amount() == null || request.amount().scale() > 4
                || request.amount().compareTo(new BigDecimal("100000000000000")) >= 0
                || request.amount().signum() < (positive ? 1 : 0)) {
            throw BizException.validation(positive ? "工业增加值须为正数，最多四位小数" : "产品综合能耗须为非负数，最多四位小数");
        }
        if (request.evidence() == null || request.evidence().isBlank() || request.evidence().trim().length() > 512) {
            throw BizException.validation("请填写有效来源或凭证编号，不超过512字");
        }
    }

    private static Basis next(Basis before, Edit request, String method) {
        int version = before == null ? 0 : before.version();
        if (request.version() == null || request.version() != version) throw conflict();
        return new Basis(request.amount(), method, request.evidence().trim(), version + 1);
    }

    private static BizException conflict() {
        return BizException.conflict("该记录已更新，请重新查询后再保存", null);
    }
}
