package com.carbonbal.analysis;

import com.carbonbal.audit.AuditService;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.auth.PageAccess;
import com.carbonbal.common.BizException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static com.carbonbal.analysis.ScopedEfficiencyService.checkVersion;
import static com.carbonbal.analysis.ScopedEfficiencyService.required;

@Service
public class EfficiencyOptimizationService {
    private final JdbcTemplate jdbc;
    private final ScopedEfficiencyService efficiency;
    private final AuditService audit;
    private final ObjectMapper json;
    private final ScopedEnergyStrategy strategy;

    public EfficiencyOptimizationService(JdbcTemplate jdbc, ScopedEfficiencyService efficiency, AuditService audit,
                                         ObjectMapper json, ScopedEnergyStrategy strategy) {
        this.jdbc = jdbc;
        this.efficiency = efficiency;
        this.audit = audit;
        this.json = json;
        this.strategy = strategy;
    }

    public record Submit(Long benchmarkId, Integer benchmarkVersion, String plan, String origin) {}
    public record Decision(Integer version, Boolean approved, String note) {}
    public record Execution(Integer version, LocalDate executedOn, String note, String evidence, BigDecimal actualSavingTce) {}

    record StoredTask(long id, long benchmarkId, String period, String snapshot, String state, int version, String plan,
                      String submittedBy, long submitterId, LocalDateTime submittedAt, String decidedBy, LocalDateTime decidedAt,
                      String decisionNote, LocalDate executedOn, String recordedBy, LocalDateTime recordedAt,
                      String executionNote, String executionEvidence, BigDecimal actualSavingTce) {}
    public record Task(StoredTask record, JsonNode source, boolean canDecide, boolean canRecord) {}
    public record View(boolean canSubmit, List<ScopedEfficiencyService.Comparison> suggestions, List<Task> tasks) {}

    @Transactional(readOnly = true)
    public View view(String from, String to) {
        var range = AnalysisSupport.range(from, to, YearMonth.now().minusMonths(1));
        long org = CurrentUser.orgId();
        var tasks = tasks(org, range);
        Set<Long> handled = tasks.stream().filter(t -> !"rejected".equals(t.state())).map(StoredTask::benchmarkId)
                .collect(Collectors.toSet());
        var suggestions = efficiency.comparisons(org, range, null).stream()
                .filter(c -> "above".equals(c.status()) && !handled.contains(c.benchmark().id())).toList();
        return new View(canWrite(), suggestions, tasks.stream().map(this::view).toList());
    }

    @Transactional(readOnly = true)
    public ScopedEnergyStrategy.View strategies(String from, String to) {
        var range = AnalysisSupport.range(from, to, YearMonth.now().minusMonths(1));
        long org = CurrentUser.orgId();
        boolean showCost = ScopedEnergyStrategy.canSeeCost();
        var tariffs = showCost ? strategy.tariffs(org, range.from().toString(), range.to().toString()) : Map.<ScopedEnergyStrategy.TariffKey, EnergyOperationsService.CostFact>of();
        var currentTasks = tasks(org, range).stream().filter(t -> !"rejected".equals(t.state()))
                .collect(Collectors.toMap(StoredTask::benchmarkId, t -> t, (latest, older) -> latest));
        var suggestions = efficiency.comparisons(org, range, null).stream().filter(c -> "above".equals(c.status()))
                .sorted(Comparator.comparing(ScopedEfficiencyService.Comparison::savingTce).reversed()
                        .thenComparingLong(c -> c.benchmark().id()))
                .map(c -> {
                    var task = currentTasks.get(c.benchmark().id());
                    return new ScopedEnergyStrategy.Suggestion(c, strategy.basis(c), showCost ? strategy.cost(c, tariffs) : null,
                            task == null ? null : task.id(), task == null ? null : task.state());
                }).toList();
        return new ScopedEnergyStrategy.View(canWrite() && PageAccess.allows("analysis.balance"), showCost, suggestions);
    }

    @Transactional(readOnly = true)
    public JsonNode strategyCost(long id) {
        if (!ScopedEnergyStrategy.canSeeCost()) throw BizException.pageForbidden();
        find(CurrentUser.orgId(), id);
        return jdbc.queryForList("select snapshot from efficiency_strategy_task_cost where task_id=?", String.class, id).stream()
                .findFirst().map(this::decode).orElse(null);
    }

    private List<StoredTask> tasks(long org, AnalysisSupport.Range range) {
        return jdbc.query("""
                select * from efficiency_optimization_task where org_id=? and period between ? and ? order by id desc
                """, DataClassRowMapper.newInstance(StoredTask.class), org, range.from().toString(), range.to().toString());
    }

    @Transactional
    public Task submit(Submit input) {
        if (input == null || input.benchmarkId() == null) throw BizException.validation("请选择一条优化建议");
        String plan = required(input.plan(), 1000, "拟执行方案");
        boolean fromStrategy = "strategy".equals(input.origin());
        if (input.origin() != null && !fromStrategy) throw BizException.validation("建议来源无效");
        if (fromStrategy && !PageAccess.allows("analysis.strategy")) throw BizException.pageForbidden();
        long org = efficiency.lockTenant();
        var source = efficiency.find(org, input.benchmarkId());
        checkVersion(input.benchmarkVersion(), source.version());
        var comparison = efficiency.comparison(org, source);
        if (!"above".equals(comparison.status())) throw BizException.conflict("该建议已变更，请重新查询", Map.of());
        if (jdbc.queryForObject("""
                select count(*) from efficiency_optimization_task where org_id=? and benchmark_id=? and state<>'rejected'
                """, Long.class, org, source.id()) > 0) {
            throw BizException.conflict("该建议已有任务，请查看任务记录", Map.of());
        }
        ObjectNode snapshot = json.valueToTree(comparison);
        ScopedEnergyStrategy.Cost cost = null;
        if (fromStrategy) {
            snapshot.set("strategy", json.valueToTree(strategy.basis(comparison)));
            cost = strategy.cost(comparison, strategy.tariffs(org, source.period(), source.period()));
        }
        jdbc.update("""
                insert into efficiency_optimization_task(org_id,benchmark_id,period,snapshot,state,version,plan,submitted_by,submitter_id)
                values (?,?,?,?,'submitted',1,?,?,?)
                """, org, source.id(), source.period(), encode(snapshot), plan, CurrentUser.actor(), requireAccount());
        long id = jdbc.queryForObject("select max(id) from efficiency_optimization_task where org_id=? and benchmark_id=?",
                Long.class, org, source.id());
        if (cost != null) {
            jdbc.update("insert into efficiency_strategy_task_cost(task_id,snapshot) values(?,?)", id, encode(cost));
        }
        var after = find(org, id);
        audit.record("efficiency_task", id, "submit", null, after);
        return view(after);
    }

    @Transactional
    public Task decide(long id, Decision input) {
        if (input == null || input.approved() == null) throw BizException.validation("请选择审批结果");
        String note = required(input.note(), 1000, "审批意见");
        long org = efficiency.lockTenant();
        var before = find(org, id);
        checkVersion(input.version(), before.version());
        if (requireAccount() == before.submitterId()) throw BizException.sod("审批人不能是任务发起人");
        if (!"submitted".equals(before.state())) throw BizException.validation("仅待审批任务可审批");
        String state = input.approved() ? "approved" : "rejected";
        jdbc.update("""
                update efficiency_optimization_task set state=?,version=version+1,decided_by=?,decided_at=current_timestamp,decision_note=?
                where org_id=? and id=?
                """, state, CurrentUser.actor(), note, org, id);
        var after = find(org, id);
        audit.record("efficiency_task", id, input.approved() ? "approve" : "reject", before, after);
        return view(after);
    }

    @Transactional
    public Task record(long id, Execution input) {
        if (input == null || input.executedOn() == null) throw BizException.validation("请填写执行日期");
        String note = required(input.note(), 1000, "执行结果");
        String evidence = required(input.evidence(), 512, "执行依据");
        BigDecimal saving = input.actualSavingTce();
        if (saving != null && (saving.scale() > 4 || saving.abs().compareTo(BigDecimal.TEN.pow(14)) >= 0)) {
            throw BizException.validation("实测节能量须在有效数值范围内且最多 4 位小数");
        }
        long org = efficiency.lockTenant();
        var before = find(org, id);
        checkVersion(input.version(), before.version());
        if (requireAccount() != before.submitterId()) throw BizException.sod("仅任务发起人可回填执行结果");
        if (!"approved".equals(before.state())) throw BizException.validation("任务获批后才可回填");
        if (input.executedOn().isAfter(LocalDate.now()) || input.executedOn().isBefore(before.decidedAt().toLocalDate())) {
            throw BizException.validation("执行日期须在批准日与今天之间");
        }
        jdbc.update("""
                update efficiency_optimization_task set state='completed',version=version+1,executed_on=?,recorded_by=?,
                recorded_at=current_timestamp,execution_note=?,execution_evidence=?,actual_saving_tce=? where org_id=? and id=?
                """, input.executedOn(), CurrentUser.actor(), note, evidence, saving, org, id);
        var after = find(org, id);
        audit.record("efficiency_task", id, "execute", before, after);
        return view(after);
    }

    private StoredTask find(long org, long id) {
        return jdbc.query("select * from efficiency_optimization_task where org_id=? and id=?",
                DataClassRowMapper.newInstance(StoredTask.class), org, id).stream().findFirst()
                .orElseThrow(() -> BizException.notFound("未找到优化任务"));
    }

    private Task view(StoredTask stored) {
        Long account = CurrentUser.userIdOrNull();
        boolean submitter = account != null && account == stored.submitterId();
        return new Task(stored, decode(stored.snapshot()),
                account != null && !submitter && "admin".equals(CurrentUser.role()) && "submitted".equals(stored.state()),
                submitter && canWrite() && "approved".equals(stored.state()));
    }

    private JsonNode decode(String encoded) {
        try {
            return json.readTree(encoded);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Invalid optimization task snapshot", e);
        }
    }

    private String encode(Object snapshot) {
        try {
            return json.writeValueAsString(snapshot);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not capture optimization task snapshot", e);
        }
    }

    private static boolean canWrite() {
        return CurrentUser.userIdOrNull() != null && ("admin".equals(CurrentUser.role()) || "user".equals(CurrentUser.role()));
    }

    private static long requireAccount() {
        Long id = CurrentUser.userIdOrNull();
        if (id == null) throw BizException.validation("请重新登录后操作优化任务");
        return id;
    }
}
