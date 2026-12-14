package com.carbonbal.analysis;

import com.carbonbal.audit.AuditService;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.common.BizException;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;

@Service
public class EnergyBudgetAdjustments {
    private final JdbcTemplate jdbc;
    private final EnergyOperationsService operations;
    private final EnergyBoundaryWorkflow accountingLock;
    private final AuditService audit;
    private final EnergyBudgetDecomposition decomposition;

    public EnergyBudgetAdjustments(JdbcTemplate jdbc, EnergyOperationsService operations,
                                   EnergyBoundaryWorkflow accountingLock, AuditService audit, EnergyBudgetDecomposition decomposition) {
        this.jdbc = jdbc;
        this.operations = operations;
        this.accountingLock = accountingLock;
        this.audit = audit;
        this.decomposition = decomposition;
    }

    public record Application(Integer baseVersion, BigDecimal energyTce, BigDecimal carbonTco2e, String evidence, String reason,
                              EnergyBudgetDecomposition.Edit decomposition) {}
    public record Decision(Integer version, Boolean approved, String note) {}
    public record Adjustment(long id, String period, int baseVersion, BigDecimal previousEnergy, BigDecimal previousCarbon,
                             BigDecimal proposedEnergy, BigDecimal proposedCarbon, String evidence, String reason, String status,
                             int version, long applicantId, String applicant, LocalDateTime appliedAt, String reviewer,
                             LocalDateTime reviewedAt, String decision, Integer effectiveVersion) {}
    public record Item(Adjustment record, boolean canReview, EnergyBudgetDecomposition.Change decomposition) {}
    public record View(boolean canApply, List<Item> adjustments) {}

    @Transactional(readOnly = true)
    public View list(String from, String to) {
        var range = AnalysisSupport.range(from, to, YearMonth.now().minusMonths(1));
        var records = jdbc.query("""
                select * from energy_budget_adjustment where org_id=? and period between ? and ? order by id desc
                """, DataClassRowMapper.newInstance(Adjustment.class), CurrentUser.orgId(), range.from().toString(), range.to().toString());
        return new View(CurrentUser.userIdOrNull() != null && List.of("user", "admin").contains(CurrentUser.role()),
                records.stream().map(this::present).toList());
    }

    @Transactional
    public Item apply(String period, Application input) {
        if (input == null) throw BizException.validation("请填写预算调整申请");
        var desired = new EnergyOperationsService.BudgetEdit(input.baseVersion(), input.energyTce(), input.carbonTco2e(), input.evidence());
        String evidence = EnergyOperationsService.validateBudget(period, desired);
        String reason = requiredNote(input.reason(), "调整理由");
        long applicant = account();
        long org = operations.lockTenant();
        accountingLock.requireOpenAccountingPeriod(org, period);
        var before = existingBudget(org, period);
        requireVersion(input.baseVersion(), before.version());
        var stored = decomposition.current(org, period);
        var previous = stored == null ? null : stored.plan();
        var proposed = input.decomposition() == null ? previous : decomposition.normalize(org, input.decomposition());
        EnergyBudgetDecomposition.validateTotals(proposed, desired.energyTce(), desired.carbonTco2e());
        boolean changedPlan = !java.util.Objects.equals(previous, proposed);
        if (equalAmount(before.energyTce(), desired.energyTce()) && equalAmount(before.carbonTco2e(), desired.carbonTco2e()) && !changedPlan) {
            throw BizException.validation("请至少调整一项企业预算或分解方案");
        }
        if (jdbc.queryForObject("""
                select count(*) from energy_budget_adjustment where org_id=? and period=? and status='pending'
                """, Long.class, org, period) > 0) {
            throw BizException.conflict("本月已有待审批的预算调整申请", Map.of());
        }
        jdbc.update("""
                insert into energy_budget_adjustment(org_id,period,base_version,previous_energy,previous_carbon,
                  proposed_energy,proposed_carbon,evidence,reason,status,version,applicant_id,applicant)
                values(?,?,?,?,?,?,?,?,?,'pending',1,?,?)
                """, org, period, before.version(), before.energyTce(), before.carbonTco2e(),
                desired.energyTce(), desired.carbonTco2e(), evidence, reason, applicant, CurrentUser.actor());
        long id = jdbc.queryForObject("select max(id) from energy_budget_adjustment where org_id=? and period=?", Long.class, org, period);
        var saved = find(org, id);
        if (changedPlan) {
            decomposition.submit(id, previous, proposed);
            audit.record("energy_budget_decomposition", period, "submit", previous, proposed);
        }
        audit.record("energy_budget_adjustment", id, "submit", null, saved);
        return present(saved);
    }

    @Transactional
    public Item decide(long id, Decision input) {
        if (input == null || input.approved() == null) throw BizException.validation("请选择预算调整审批结果");
        String note = requiredNote(input.note(), "审批意见");
        long reviewer = account();
        long org = operations.lockTenant();
        var before = find(org, id);
        requireVersion(input.version(), before.version());
        if (reviewer == before.applicantId()) throw BizException.sod("审批人不能是调整申请人");
        if (!"pending".equals(before.status())) throw BizException.validation("仅待审批申请可以审批");
        Integer effectiveVersion = null;
        if (input.approved()) {
            accountingLock.requireOpenAccountingPeriod(org, before.period());
            var budget = existingBudget(org, before.period());
            var edit = new EnergyOperationsService.BudgetEdit(before.baseVersion(), before.proposedEnergy(),
                    before.proposedCarbon(), before.evidence());
            var stored = decomposition.current(org, before.period());
            var change = decomposition.change(id);
            var proposed = change == null ? stored == null ? null : stored.plan() : change.proposed();
            EnergyBudgetDecomposition.validateTotals(proposed, edit.energyTce(), edit.carbonTco2e());
            if (change != null && !proposed.equals(decomposition.normalize(org, proposed.edit()))) {
                throw BizException.conflict("单位或设备台账已变更，请退回后重新提交分解方案", Map.of());
            }
            effectiveVersion = operations.applyBudgetAdjustment(org, budget, edit);
            if (change != null) decomposition.publish(org, before.period(), effectiveVersion, stored, proposed);
        }
        jdbc.update("""
                update energy_budget_adjustment set status=?,version=version+1,reviewer=?,reviewed_at=current_timestamp,
                    decision=?,effective_version=? where org_id=? and id=?
                """, input.approved() ? "approved" : "rejected", CurrentUser.actor(), note, effectiveVersion, org, id);
        var saved = find(org, id);
        audit.record("energy_budget_adjustment", id, input.approved() ? "approve" : "reject", before, saved);
        return present(saved);
    }

    private Item present(Adjustment item) {
        Long id = CurrentUser.userIdOrNull();
        return new Item(item, "pending".equals(item.status()) && "admin".equals(CurrentUser.role())
                && id != null && id != item.applicantId(), decomposition.change(item.id()));
    }

    private Adjustment find(long org, long id) {
        return jdbc.query("select * from energy_budget_adjustment where org_id=? and id=?",
                DataClassRowMapper.newInstance(Adjustment.class), org, id).stream().findFirst()
                .orElseThrow(() -> BizException.notFound("未找到预算调整申请"));
    }

    private EnergyOperationsService.BudgetFact existingBudget(long org, String period) {
        var budget = operations.budgetFact(org, period);
        if (budget == null) throw BizException.notFound("本月尚未登记预算");
        return budget;
    }

    private static String requiredNote(String value, String label) {
        if (value == null || value.isBlank() || value.strip().length() > 1000) {
            throw BizException.validation("请填写" + label + "，不超过1000字");
        }
        return value.strip();
    }

    private static void requireVersion(Integer supplied, int actual) {
        if (supplied == null || supplied != actual) throw BizException.conflict("版本已变更，请重新读取", Map.of("currentVersion", actual));
    }

    private static boolean equalAmount(BigDecimal a, BigDecimal b) {
        return a == null ? b == null : b != null && a.compareTo(b) == 0;
    }

    private static long account() {
        Long id = CurrentUser.userIdOrNull();
        if (id == null) throw BizException.validation("请重新登录后操作预算调整");
        return id;
    }
}
