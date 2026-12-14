package com.carbonbal.analysis;

import com.carbonbal.analysis.AnalysisDtos.EnergyMonth;
import com.carbonbal.audit.AuditService;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.common.BizException;
import com.carbonbal.common.EnergyMath;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class EnergyOperationsService {
    private static final List<String> STAGES = List.of("conversion", "distribution", "utilization");
    private static final List<String> FUELS = List.of("外购电力", "天然气", "外购蒸汽", "柴油", "汽油");
    private static final Set<String> METHODS = Set.of("metered", "verified", "estimated");
    private static final Set<String> CONFIRMED = Set.of("approved", "locked");
    private static final BigDecimal LIMIT = new BigDecimal("100000000000000");
    private final JdbcTemplate jdbc;
    private final EnergyBoundaryWorkflow boundary;
    private final EnergyBalanceService energy;
    private final AuditService audit;

    public EnergyOperationsService(JdbcTemplate jdbc, EnergyBoundaryWorkflow boundary,
                                   EnergyBalanceService energy, AuditService audit) {
        this.jdbc = jdbc;
        this.boundary = boundary;
        this.energy = energy;
        this.audit = audit;
    }

    public record StageEdit(Integer version, Integer boundaryRevision, BigDecimal inputTce, BigDecimal outputTce,
                            BigDecimal lossTce, String method, String evidence) {}
    public record StageFact(String period, String stage, int version, int boundaryRevision, BigDecimal inputTce,
                            BigDecimal outputTce, BigDecimal lossTce, String method, String evidence) {}
    public record StageResult(String stage, StageFact fact, String status, BigDecimal efficiency,
                              BigDecimal lossRate, BigDecimal gapTce, BigDecimal upstreamGapTce) {}
    public record StageMonth(String period, Integer boundaryRevision, BigDecimal boundaryLossTce, boolean locked,
                             List<StageResult> stages) {}
    public record StageView(boolean canEdit, List<StageMonth> months) {}

    @Transactional(readOnly = true)
    public StageView stages(String from, String to) {
        var dates = range(from, to);
        String first = dates.from().toString(), last = dates.to().toString();
        var stored = stageFacts(CurrentUser.orgId(), first, last).stream()
                .collect(Collectors.groupingBy(StageFact::period, Collectors.toMap(StageFact::stage, Function.identity())));
        return new StageView(isAdmin(), boundary.view(first, last).months().stream()
                .map(m -> stageMonth(m, stored.getOrDefault(m.period(), Map.of()))).toList());
    }

    private static StageMonth stageMonth(EnergyBoundaryWorkflow.Month month, Map<String, StageFact> facts) {
        var pub = month.published();
        boolean available = pub != null && !pub.simulated() && pub.getDifferenceTce() != null;
        Integer revision = available ? pub.revision() : null;
        List<StageResult> rows = new ArrayList<>();
        StageFact preceding = null;
        for (String stage : STAGES) {
            StageFact fact = facts.get(stage);
            if (fact == null || revision == null || fact.boundaryRevision() != revision) {
                rows.add(new StageResult(stage, fact, fact == null ? "missing" : "stale", null, null, null, null));
                preceding = null;
                continue;
            }
            BigDecimal gap = fact.inputTce().subtract(fact.outputTce()).subtract(fact.lossTce());
            BigDecimal upstream = preceding == null ? null : preceding.outputTce().subtract(fact.inputTce());
            rows.add(new StageResult(stage, fact, fact.method(),
                    rate(fact.outputTce(), fact.inputTce()), rate(fact.lossTce(), fact.inputTce()), gap, upstream));
            preceding = fact;
        }
        return new StageMonth(month.period(), revision, available ? pub.data().lossTce() : null, month.locked(), rows);
    }

    @Transactional
    public void saveStage(String period, String stage, StageEdit edit) {
        validateMonth(period);
        if (!STAGES.contains(stage) || edit == null || edit.method() == null || !METHODS.contains(edit.method())) {
            throw BizException.validation("请选择有效的能流环节和数据来源类型");
        }
        requiredAmount(edit.inputTce());
        requiredAmount(edit.outputTce());
        requiredAmount(edit.lossTce());
        String note = evidence(edit.evidence());
        long org = lockTenant();
        boundary.requireOpenAccountingPeriod(org, period);
        var month = boundary.view(period, period).months().get(0);
        var pub = month.published();
        if (pub == null || pub.simulated() || pub.getDifferenceTce() == null) {
            throw BizException.validation("请先确认本月正式边界计量");
        }
        if (edit.boundaryRevision() == null || edit.boundaryRevision() != pub.revision()) throw conflict();
        StageFact before = stageFacts(org, period, period).stream().filter(f -> stage.equals(f.stage())).findFirst().orElse(null);
        int version = nextVersion(edit.version(), before == null ? 0 : before.version());
        var after = new StageFact(period, stage, version, pub.revision(),
                edit.inputTce(), edit.outputTce(), edit.lossTce(), edit.method(), note);
        if (before == null) {
            jdbc.update("""
                    insert into energy_flow_stage (org_id, period, stage, boundary_revision, input_tce, output_tce,
                      loss_tce, method, evidence, version) values (?,?,?,?,?,?,?,?,?,?)
                    """, org, period, stage, after.boundaryRevision(), after.inputTce(), after.outputTce(), after.lossTce(),
                    after.method(), after.evidence(), version);
        } else {
            jdbc.update("""
                    update energy_flow_stage set boundary_revision=?, input_tce=?, output_tce=?, loss_tce=?,
                      method=?, evidence=?, version=? where org_id=? and period=? and stage=?
                    """, after.boundaryRevision(), after.inputTce(), after.outputTce(), after.lossTce(), after.method(),
                    after.evidence(), version, org, period, stage);
        }
        record("energy_flow_stage", period + "/" + stage, before, after);
    }

    private List<StageFact> stageFacts(long org, String first, String last) {
        return jdbc.query("""
                select period, stage, version, boundary_revision, input_tce, output_tce, loss_tce, method, evidence
                from energy_flow_stage where org_id=? and period between ? and ?
                """, (rs, n) -> new StageFact(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getInt(4),
                rs.getBigDecimal(5), rs.getBigDecimal(6), rs.getBigDecimal(7), rs.getString(8), rs.getString(9)), org, first, last);
    }

    public record CostEdit(Integer version, String fuel, BigDecimal invoiceYuan, BigDecimal priceYuan,
                           BigDecimal fixedYuan, String evidence) {}
    public record CostFact(String period, String fuel, BigDecimal invoiceYuan, BigDecimal priceYuan,
                           BigDecimal fixedYuan, String evidence, int version) {}
    public record CostRow(String period, String fuel, String unit, BigDecimal activity, int excluded, CostFact fact,
                          BigDecimal estimatedYuan, BigDecimal differenceYuan) {}
    public record CostFuel(String name, String unit) {}
    public record CostView(boolean canEdit, List<CostRow> rows, List<CostFuel> fuels, List<String> periods) {}

    @Transactional(readOnly = true)
    public CostView costs(String from, String to) {
        var dates = range(from, to);
        String first = dates.from().toString(), last = dates.to().toString();
        Map<String, Map<String, CostFact>> stored = costFacts(CurrentUser.orgId(), first, last).stream()
                .collect(Collectors.groupingBy(CostFact::period, Collectors.toMap(CostFact::fuel, Function.identity())));
        List<CostRow> rows = new ArrayList<>();
        for (EnergyMonth month : energy.analyze(first, last).months()) {
            Map<String, CostFact> facts = stored.getOrDefault(month.period(), Map.of());
            var fuels = month.fuels().stream().collect(Collectors.toMap(AnalysisDtos.EnergyFuel::name, Function.identity()));
            for (String fuel : FUELS) {
                var metered = fuels.get(fuel);
                var fact = facts.get(fuel);
                if (metered == null && fact == null) continue;
                BigDecimal activity = metered == null ? null : metered.activity();
                int excluded = metered == null ? 0 : metered.excluded();
                BigDecimal estimate = activity != null && activity.signum() >= 0 && excluded == 0
                        && fact != null && fact.priceYuan() != null
                        ? activity.multiply(fact.priceYuan()).add(fact.fixedYuan() == null ? BigDecimal.ZERO : fact.fixedYuan())
                          .setScale(2, RoundingMode.HALF_UP) : null;
                rows.add(new CostRow(month.period(), fuel, EnergyMath.unit(fuel), activity, excluded, fact, estimate,
                        fact == null ? null : difference(fact.invoiceYuan(), estimate)));
            }
        }
        List<CostFuel> options = FUELS.stream().map(f -> new CostFuel(f, EnergyMath.unit(f))).toList();
        return new CostView(isAdmin(), rows, options, dates.months().stream().map(YearMonth::toString).toList());
    }

    @Transactional
    public void saveCost(String period, CostEdit edit) {
        validateMonth(period);
        if (edit == null || edit.fuel() == null || !FUELS.contains(edit.fuel())
                || (edit.invoiceYuan() == null && edit.priceYuan() == null)) {
            throw BizException.validation("请选择能源品种，并填写结算账单金额或费率");
        }
        if (edit.priceYuan() == null && edit.fixedYuan() != null) throw BizException.validation("填写固定费用时须同时填写单位费率");
        checkAmount(edit.invoiceYuan());
        checkAmount(edit.priceYuan());
        checkAmount(edit.fixedYuan());
        String note = evidence(edit.evidence());
        long org = lockTenant();
        CostFact before = costFacts(org, period, period).stream().filter(f -> f.fuel().equals(edit.fuel())).findFirst().orElse(null);
        int version = nextVersion(edit.version(), before == null ? 0 : before.version());
        CostFact after = new CostFact(period, edit.fuel(), edit.invoiceYuan(), edit.priceYuan(), edit.fixedYuan(), note, version);
        if (before == null) {
            jdbc.update("""
                    insert into energy_cost_month (org_id, period, fuel, invoice_yuan, price_yuan, fixed_yuan, evidence, version)
                    values (?,?,?,?,?,?,?,?)
                    """, org, period, after.fuel(), after.invoiceYuan(), after.priceYuan(), after.fixedYuan(), note, version);
        } else {
            jdbc.update("""
                    update energy_cost_month set invoice_yuan=?, price_yuan=?, fixed_yuan=?, evidence=?, version=?
                    where org_id=? and period=? and fuel=?
                    """, after.invoiceYuan(), after.priceYuan(), after.fixedYuan(), note, version, org, period, after.fuel());
        }
        record("energy_cost_month", period + "/" + after.fuel(), before, after);
    }

    List<CostFact> costFacts(long org, String from, String to) {
        return jdbc.query("""
                select period, fuel, invoice_yuan, price_yuan, fixed_yuan, evidence, version
                from energy_cost_month where org_id=? and period between ? and ?
                """, (rs, n) -> new CostFact(rs.getString(1), rs.getString(2), rs.getBigDecimal(3), rs.getBigDecimal(4),
                rs.getBigDecimal(5), rs.getString(6), rs.getInt(7)), org, from, to);
    }

    public record BudgetEdit(Integer version, BigDecimal energyTce, BigDecimal carbonTco2e, String evidence) {}
    public record BudgetFact(String period, BigDecimal energyTce, BigDecimal carbonTco2e, String evidence, int version) {}
    private record Accounting(String period, String state, BigDecimal total, int calculationVersion) {}
    public record BudgetMonth(String period, BudgetFact budget, String accountingState, int calculationVersion,
                              BigDecimal energyActual, BigDecimal carbonActual, BigDecimal energyDifference,
                              BigDecimal carbonDifference, BigDecimal energyRate, BigDecimal carbonRate) {}
    public record BudgetView(boolean canEdit, List<BudgetMonth> months) {}

    @Transactional(readOnly = true)
    public BudgetView budgets(String from, String to) {
        var dates = range(from, to);
        String first = dates.from().toString(), last = dates.to().toString();
        long org = CurrentUser.orgId();
        Map<String, BudgetFact> stored = budgetFacts(org, first, last).stream()
                .collect(Collectors.toMap(BudgetFact::period, Function.identity()));
        Map<String, Accounting> accounting = jdbc.query("""
                select period, status, total, calc_version from accounting_period
                where org_id=? and period between ? and ?
                """, (rs, n) -> new Accounting(rs.getString(1), rs.getString(2), rs.getBigDecimal(3), rs.getInt(4)), org, first, last)
                .stream().collect(Collectors.toMap(Accounting::period, Function.identity()));
        List<BudgetMonth> rows = energy.analyze(first, last).months().stream().map(m -> {
            Accounting result = accounting.get(m.period());
            BudgetFact budget = stored.get(m.period());
            boolean confirmed = result != null && CONFIRMED.contains(result.state()) && result.calculationVersion() > 0;
            BigDecimal tce = confirmed && m.fuels().stream().noneMatch(f -> f.excluded() > 0) ? m.tce() : null;
            BigDecimal carbon = confirmed ? result.total() : null;
            BigDecimal energyBudget = budget == null ? null : budget.energyTce();
            BigDecimal carbonBudget = budget == null ? null : budget.carbonTco2e();
            return new BudgetMonth(m.period(), budget, result == null ? "missing" : result.state(),
                    result == null ? 0 : result.calculationVersion(), tce, carbon,
                    difference(tce, energyBudget), difference(carbon, carbonBudget),
                    rate(tce, energyBudget), rate(carbon, carbonBudget));
        }).toList();
        return new BudgetView(isAdmin(), rows);
    }

    @Transactional
    public void saveBudget(String period, BudgetEdit edit) {
        String note = validateBudget(period, edit);
        long org = lockTenant();
        BudgetFact before = budgetFact(org, period);
        int version = nextVersion(edit.version(), before == null ? 0 : before.version());
        if (before != null) throw BizException.validation("已登记的预算请通过调整审批修改");
        jdbc.update("""
                insert into energy_budget_month (org_id, period, energy_tce, carbon_tco2e, evidence, version)
                values (?,?,?,?,?,?)
                """, org, period, edit.energyTce(), edit.carbonTco2e(), note, version);
        record("energy_budget_month", period, null, new BudgetFact(period, edit.energyTce(), edit.carbonTco2e(), note, version));
    }

    static String validateBudget(String period, BudgetEdit edit) {
        validateMonth(period);
        if (edit == null || (edit.energyTce() == null && edit.carbonTco2e() == null)) {
            throw BizException.validation("请至少填写一种预算");
        }
        checkAmount(edit.energyTce());
        checkAmount(edit.carbonTco2e());
        return evidence(edit.evidence());
    }

    BudgetFact budgetFact(long org, String period) {
        return budgetFacts(org, period, period).stream().findFirst().orElse(null);
    }

    int applyBudgetAdjustment(long org, BudgetFact before, BudgetEdit edit) {
        int version = nextVersion(edit.version(), before.version());
        var after = new BudgetFact(before.period(), edit.energyTce(), edit.carbonTco2e(), edit.evidence(), version);
        int changed = jdbc.update("""
                update energy_budget_month set energy_tce=?, carbon_tco2e=?, evidence=?, version=?
                where org_id=? and period=? and version=?
                """, after.energyTce(), after.carbonTco2e(), after.evidence(), version, org, before.period(), before.version());
        if (changed != 1) throw conflict();
        audit.record("energy_budget_month", before.period(), "approve", before, after);
        return version;
    }

    private List<BudgetFact> budgetFacts(long org, String first, String last) {
        return jdbc.query("""
                select period, energy_tce, carbon_tco2e, evidence, version
                from energy_budget_month where org_id=? and period between ? and ?
                """, (rs, n) -> new BudgetFact(rs.getString(1), rs.getBigDecimal(2), rs.getBigDecimal(3), rs.getString(4),
                rs.getInt(5)), org, first, last);
    }

    long lockTenant() {
        long org = CurrentUser.orgId();
        jdbc.queryForObject("select id from org where id=? for update", Long.class, org);
        return org;
    }

    private void record(String entity, String key, Object before, Object after) {
        audit.record(entity, key, before == null ? "create" : "update", before, after);
    }

    private static AnalysisSupport.Range range(String from, String to) {
        return AnalysisSupport.range(from, to, YearMonth.now().minusMonths(1));
    }

    private static void validateMonth(String period) {
        if (period == null || !period.matches("\\d{4}-(0[1-9]|1[0-2])")) throw BizException.validation("月份格式为 YYYY-MM");
    }

    private static void requiredAmount(BigDecimal amount) {
        if (amount == null) throw BizException.validation("请填写环节输入、有效输出和损失");
        checkAmount(amount);
    }

    static void checkAmount(BigDecimal amount) {
        if (amount != null && (amount.signum() < 0 || amount.scale() > 4 || amount.compareTo(LIMIT) >= 0)) {
            throw BizException.validation("金额和计量值应为非负数，最多14位整数和4位小数");
        }
    }

    private static String evidence(String note) {
        if (note == null || note.isBlank() || note.trim().length() > 512) {
            throw BizException.validation("请填写来源依据，不超过512字");
        }
        return note.trim();
    }

    private static BigDecimal difference(BigDecimal value, BigDecimal base) {
        return value == null || base == null ? null : value.subtract(base);
    }

    private static BigDecimal rate(BigDecimal part, BigDecimal denominator) {
        return part == null || denominator == null || denominator.signum() <= 0 ? null : EnergyMath.ratio(part, denominator);
    }

    private static int nextVersion(Integer supplied, int stored) {
        if (supplied == null || supplied != stored) throw conflict();
        return stored + 1;
    }

    private static BizException conflict() {
        return BizException.conflict("依据或记录版本已更新，请重新查询后编辑", null);
    }

    private static boolean isAdmin() { return "admin".equals(CurrentUser.role()); }
}
