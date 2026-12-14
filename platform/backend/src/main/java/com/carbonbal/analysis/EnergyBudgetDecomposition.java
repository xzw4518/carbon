package com.carbonbal.analysis;

import com.carbonbal.audit.AuditService;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.common.BizException;
import com.carbonbal.common.EnergyMath;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class EnergyBudgetDecomposition {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final EnergyOperationsService operations;
    private final AuditService audit;

    public EnergyBudgetDecomposition(JdbcTemplate jdbc, ObjectMapper json, EnergyOperationsService operations, AuditService audit) {
        this.jdbc = jdbc;
        this.json = json;
        this.operations = operations;
        this.audit = audit;
    }

    public record Unit(long id, String code, String name) {}
    public record Meter(long id, String code, String name, String fuel, Long facilityId) {}
    public record Department(String code, String name) {}
    public record LineEdit(Long unitId, BigDecimal energyTce, BigDecimal carbonTco2e, List<Long> deviceIds) {}
    public record Edit(String dimension, List<LineEdit> lines) {}
    public record Line(Unit unit, BigDecimal energyTce, BigDecimal carbonTco2e, List<Meter> meters) {}
    public record Plan(String dimension, List<Line> lines) {
        Edit edit() {
            return new Edit(dimension, lines.stream().map(l -> new LineEdit(l.unit().id(), l.energyTce(), l.carbonTco2e(),
                    l.meters().stream().map(Meter::id).toList())).toList());
        }
    }
    public record Stored(int effectiveVersion, Plan plan) {}
    public record Change(Plan previous, Plan proposed) {}
    public record Totals(BigDecimal energyAssigned, BigDecimal carbonAssigned, BigDecimal energyReserve, BigDecimal carbonReserve) {}
    public record Options(List<Unit> workshops, List<Unit> departments, List<Meter> meters) {}

    Options options(long org) {
        var workshops = jdbc.query("""
                select id,code,name from facility where org_id=? and tree_level=2 and disabled=0 and inactive=false order by code,id
                """, DataClassRowMapper.newInstance(Unit.class), org);
        var departments = jdbc.query("select id,code,name from budget_responsibility_department where org_id=? order by code,id",
                DataClassRowMapper.newInstance(Unit.class), org);
        var meters = jdbc.query("""
                select id,code,name,energy_type as fuel,facility_id from device where org_id=? and deleted=false and disabled=false order by code,id
                """, DataClassRowMapper.newInstance(Meter.class), org).stream()
                .filter(m -> m.fuel() != null && EnergyMath.supported(m.fuel())).toList();
        return new Options(workshops, departments, meters);
    }

    @Transactional
    public Unit register(Department source) {
        if (source == null) throw BizException.validation("请填写部门信息");
        String code = ScopedEfficiencyService.required(source.code(), 64, "部门编码").toUpperCase(Locale.ROOT);
        if (!code.matches("[A-Z0-9][A-Z0-9._/-]{0,63}")) throw BizException.validation("部门编码请使用字母、数字或 . _ / -");
        String name = ScopedEfficiencyService.required(source.name(), 120, "部门名称");
        long org = operations.lockTenant();
        if (jdbc.queryForObject("select count(*) from budget_responsibility_department where org_id=? and (code=? or name=?)",
                Long.class, org, code, name) > 0) throw BizException.duplicate("部门名称或编码已登记");
        jdbc.update("insert into budget_responsibility_department(org_id,code,name) values(?,?,?)", org, code, name);
        long id = jdbc.queryForObject("select id from budget_responsibility_department where org_id=? and code=?", Long.class, org, code);
        Unit result = new Unit(id, code, name);
        audit.record("budget_department", id, "create", null, result);
        return result;
    }

    Plan normalize(long org, Edit edit) {
        if (edit == null || (!"workshop".equals(edit.dimension()) && !"department".equals(edit.dimension()))) {
            throw BizException.validation("请选择一种分解维度");
        }
        if (edit.lines() == null || edit.lines().isEmpty() || edit.lines().size() > 100
                || edit.lines().stream().anyMatch(Objects::isNull)) throw BizException.validation("请填写 1 至 100 个分解单位");
        boolean workshop = "workshop".equals(edit.dimension());
        var catalog = options(org);
        var units = (workshop ? catalog.workshops() : catalog.departments()).stream().collect(Collectors.toMap(Unit::id, Function.identity()));
        var meters = catalog.meters().stream().collect(Collectors.toMap(Meter::id, Function.identity()));
        var unitIds = new HashSet<Long>();
        var mapped = new HashSet<Long>();
        var lines = edit.lines().stream().map(l -> {
            Unit unit = units.get(l.unitId());
            if (unit == null || !unitIds.add(unit.id())) throw BizException.validation("分解单位不可用或重复");
            if (l.energyTce() == null && l.carbonTco2e() == null) throw BizException.validation("每个分解单位至少填写一项预算");
            EnergyOperationsService.checkAmount(l.energyTce());
            EnergyOperationsService.checkAmount(l.carbonTco2e());
            if (l.deviceIds() == null || l.deviceIds().isEmpty() || l.deviceIds().size() > 100
                    || l.deviceIds().stream().anyMatch(Objects::isNull)) {
                throw BizException.validation("每个分解单位请选择 1 至 100 台计量设备");
            }
            var devices = l.deviceIds().stream().sorted().map(id -> {
                Meter m = meters.get(id);
                if (m == null || !mapped.add(id)) throw BizException.validation("计量设备不可用或在同月重复分配");
                if (workshop && !Objects.equals(m.facilityId(), unit.id())) throw BizException.validation("车间只能分配台账归属本车间的设备");
                return m;
            }).toList();
            return new Line(unit, scale(l.energyTce()), scale(l.carbonTco2e()), devices);
        }).sorted(java.util.Comparator.comparingLong(l -> l.unit().id())).toList();
        return new Plan(edit.dimension(), lines);
    }

    static Totals totals(Plan plan, BigDecimal energy, BigDecimal carbon) {
        var lines = plan == null ? List.<Line>of() : plan.lines();
        BigDecimal energySum = sum(lines, Line::energyTce, energy);
        BigDecimal carbonSum = sum(lines, Line::carbonTco2e, carbon);
        return new Totals(energySum, carbonSum, energy == null ? null : energy.subtract(energySum),
                carbon == null ? null : carbon.subtract(carbonSum));
    }

    static void validateTotals(Plan plan, BigDecimal energy, BigDecimal carbon) {
        var total = totals(plan, energy, carbon);
        if ((energy == null && total.energyAssigned() != null) || (carbon == null && total.carbonAssigned() != null)) {
            throw BizException.validation("企业未登记的预算项不可分解，请同时在申请中登记总额");
        }
        if ((total.energyReserve() != null && total.energyReserve().signum() < 0)
                || (total.carbonReserve() != null && total.carbonReserve().signum() < 0)) {
            throw BizException.validation("分解合计超过企业月度预算，请调整总额或同时修改分解方案");
        }
    }

    private static BigDecimal sum(List<Line> lines, Function<Line, BigDecimal> item, BigDecimal total) {
        var values = lines.stream().map(item).filter(Objects::nonNull).toList();
        return values.isEmpty() && total == null ? null : values.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    Stored current(long org, String period) {
        return jdbc.query("select effective_version,plan from energy_budget_decomposition where org_id=? and period=?",
                (rs, i) -> new Stored(rs.getInt(1), decode(rs.getString(2))), org, period).stream().findFirst().orElse(null);
    }

    Change change(long id) {
        return jdbc.query("select previous_plan,proposed_plan from energy_budget_adjustment_decomposition where adjustment_id=?",
                (rs, i) -> new Change(decode(rs.getString(1)), decode(rs.getString(2))), id).stream().findFirst().orElse(null);
    }

    void submit(long id, Plan previous, Plan proposed) {
        jdbc.update("insert into energy_budget_adjustment_decomposition(adjustment_id,previous_plan,proposed_plan) values(?,?,?)",
                id, encode(previous), encode(proposed));
    }

    void publish(long org, String period, int version, Stored before, Plan plan) {
        if (before == null) {
            jdbc.update("insert into energy_budget_decomposition(org_id,period,effective_version,plan) values(?,?,?,?)",
                    org, period, version, encode(plan));
        } else {
            jdbc.update("update energy_budget_decomposition set effective_version=?,plan=? where org_id=? and period=?",
                    version, encode(plan), org, period);
        }
        audit.record("energy_budget_decomposition", period, "approve", before, new Stored(version, plan));
    }

    private String encode(Plan plan) {
        if (plan == null) return null;
        try {
            return json.writeValueAsString(plan);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot encode budget decomposition", e);
        }
    }

    private Plan decode(String value) {
        if (value == null) return null;
        try {
            return json.readValue(value, Plan.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot read budget decomposition", e);
        }
    }

    private static BigDecimal scale(BigDecimal n) {
        return n == null ? null : n.setScale(4);
    }
}
