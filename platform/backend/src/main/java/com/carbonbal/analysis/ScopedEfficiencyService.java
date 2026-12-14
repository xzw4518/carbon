package com.carbonbal.analysis;

import com.carbonbal.audit.AuditService;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.common.BizException;
import com.carbonbal.common.EnergyMath;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
public class ScopedEfficiencyService {
    private final JdbcTemplate jdbc;
    private final ScopedEnergyReadings readings;
    private final AuditService audit;

    public ScopedEfficiencyService(JdbcTemplate jdbc, ScopedEnergyReadings readings, AuditService audit) {
        this.jdbc = jdbc;
        this.readings = readings;
        this.audit = audit;
    }

    public record Meter(long id, String code, String name, String energyType, boolean disabled) {}
    public record Benchmark(long id, String period, String kind, String code, String name, BigDecimal outputQty,
                            String outputUnit, BigDecimal target, String outputEvidence, String targetEvidence, int version) {}
    public record Edit(Long id, Integer version, String period, String kind, String code, String name, List<Long> deviceIds,
                       BigDecimal outputQty, String outputUnit, BigDecimal target, String outputEvidence, String targetEvidence) {}
    public record FuelUse(String fuel, BigDecimal tce, int readings) {}
    public record Comparison(Benchmark benchmark, List<Meter> meters, BigDecimal energyTce, BigDecimal intensity,
                             BigDecimal savingTce, int missingMeters, int excludedReadings, String status, List<FuelUse> fuels) {}
    public record View(List<String> periods, List<Comparison> comparisons, List<Meter> meters, boolean canEdit) {}

    @Transactional(readOnly = true)
    public View view(String from, String to) {
        var range = AnalysisSupport.range(from, to, YearMonth.now().minusMonths(1));
        long org = CurrentUser.orgId();
        boolean admin = "admin".equals(CurrentUser.role());
        var comparisons = comparisons(org, range, null);
        return new View(range.months().stream().map(YearMonth::toString).toList(), comparisons,
                admin ? activeMeters(org) : List.of(), admin);
    }

    @Transactional
    public Comparison save(Edit edit) {
        if (edit == null || (!"process".equals(edit.kind()) && !"device".equals(edit.kind()))) {
            throw BizException.validation("请选择工序或设备对标");
        }
        YearMonth month = month(edit.period());
        List<Long> ids = edit.deviceIds();
        if (ids == null || ids.isEmpty() || ids.size() > 100 || ids.stream().anyMatch(Objects::isNull)
                || ids.stream().distinct().count() != ids.size() || ("device".equals(edit.kind()) && ids.size() != 1)) {
            throw BizException.validation("设备对标请选择一台设备，工序请选择 1 至 100 台互不重复的计量设备");
        }
        positive(edit.outputQty(), 4, "有效产出");
        positive(edit.target(), 8, "对标值");
        String unit = required(edit.outputUnit(), 32, "产出单位");
        String outputEvidence = required(edit.outputEvidence(), 512, "产出依据");
        String targetEvidence = required(edit.targetEvidence(), 512, "对标依据");
        long org = lockTenant();
        var active = activeMeters(org).stream().collect(Collectors.toMap(Meter::id, m -> m));
        Benchmark prior = edit.id() == null ? null : find(org, edit.id());
        Comparison before = prior == null ? null : comparison(org, prior);
        checkVersion(edit.version(), prior == null ? 0 : prior.version());
        if (prior != null && (!prior.period().equals(edit.period()) || !prior.kind().equals(edit.kind()))) {
            throw BizException.validation("已登记记录的月份和对象类别不可修改");
        }
        var allowed = before == null ? active : new java.util.HashMap<>(active);
        if (before != null) before.meters().forEach(m -> allowed.putIfAbsent(m.id(), m));
        if (ids.stream().anyMatch(id -> !allowed.containsKey(id))) throw BizException.validation("存在不可用的计量设备");

        String code = "device".equals(edit.kind()) ? String.valueOf(ids.get(0))
                : required(edit.code(), 64, "工序编码").toUpperCase(java.util.Locale.ROOT);
        if (code.length() > 64) throw BizException.validation("工序编码过长");
        String name = "device".equals(edit.kind()) ? allowed.get(ids.get(0)).name() : required(edit.name(), 120, "工序名称");
        if (prior != null && !prior.code().equals(code)) throw BizException.validation("已登记的工序编码或设备不可修改");
        if ("process".equals(edit.kind())) {
            var names = jdbc.queryForList("select distinct name from efficiency_benchmark_month where org_id=? and kind='process' and code=?",
                    String.class, org, code);
            if (names.stream().anyMatch(n -> !n.equals(name))) throw BizException.validation("同一工序编码须使用已登记的名称");
            var assigned = jdbc.queryForList("""
                    select m.device_id from efficiency_benchmark_meter m join efficiency_benchmark_month b on b.id=m.benchmark_id
                    where b.org_id=? and b.period=? and b.kind='process' and b.id<>?
                    """, Long.class, org, month.toString(), prior == null ? 0L : prior.id());
            if (ids.stream().anyMatch(assigned::contains)) throw BizException.validation("同一计量设备同月只能归入一个工序");
        }

        long id;
        if (prior == null) {
            var existing = jdbc.queryForList("select id from efficiency_benchmark_month where org_id=? and period=? and kind=? and code=?",
                    Long.class, org, month.toString(), edit.kind(), code);
            if (!existing.isEmpty()) throw BizException.conflict("此对象已有当月对标记录，请编辑已有数据", Map.of());
            jdbc.update("""
                    insert into efficiency_benchmark_month(org_id,period,kind,code,name,output_qty,output_unit,target,
                      output_evidence,target_evidence,version) values (?,?,?,?,?,?,?,?,?,?,1)
                    """, org, month.toString(), edit.kind(), code, name, edit.outputQty(), unit,
                    edit.target(), outputEvidence, targetEvidence);
            id = jdbc.queryForObject("select id from efficiency_benchmark_month where org_id=? and period=? and kind=? and code=?",
                    Long.class, org, month.toString(), edit.kind(), code);
        } else {
            id = prior.id();
            jdbc.update("""
                    update efficiency_benchmark_month set output_qty=?,output_unit=?,target=?,output_evidence=?,target_evidence=?,
                    version=version+1 where org_id=? and id=?
                    """, edit.outputQty(), unit, edit.target(), outputEvidence, targetEvidence, org, id);
            jdbc.update("delete from efficiency_benchmark_meter where benchmark_id=?", id);
        }
        jdbc.batchUpdate("insert into efficiency_benchmark_meter(benchmark_id,device_id) values (?,?)",
                ids.stream().map(device -> new Object[]{id, device}).toList());
        var after = comparison(org, find(org, id));
        audit.record("efficiency_benchmark", id, before == null ? "create" : "update", before, after);
        return after;
    }

    List<Comparison> comparisons(long org, AnalysisSupport.Range range, Long id) {
        var rows = jdbc.query("""
                select * from efficiency_benchmark_month where org_id=? and period between ? and ?
                """ + (id == null ? " order by period desc,kind,code" : " and id=?"),
                DataClassRowMapper.newInstance(Benchmark.class), id == null
                        ? new Object[]{org, range.from().toString(), range.to().toString()}
                        : new Object[]{org, range.from().toString(), range.to().toString(), id});
        if (rows.isEmpty()) return List.of();
        record ScopeMeter(long benchmarkId, Meter meter) {}
        var mapped = jdbc.query("""
                select b.id as benchmark_id,d.id,d.code,d.name,d.energy_type,d.disabled
                from efficiency_benchmark_meter m join efficiency_benchmark_month b on b.id=m.benchmark_id
                join device d on d.id=m.device_id and d.org_id=b.org_id
                where b.org_id=? and b.period between ? and ? order by d.code,d.id
                """, (rs, i) -> new ScopeMeter(rs.getLong(1), new Meter(rs.getLong(2), rs.getString(3),
                rs.getString(4), rs.getString(5), rs.getBoolean(6))), org, range.from().toString(), range.to().toString());
        var meters = mapped.stream().collect(Collectors.groupingBy(ScopeMeter::benchmarkId,
                Collectors.mapping(ScopeMeter::meter, Collectors.toList())));
        var allFuels = new java.util.HashMap<Long, String>();
        mapped.forEach(m -> allFuels.put(m.meter().id(), m.meter().energyType()));
        var totals = readings.summarize(org, range, allFuels);
        List<Comparison> result = new ArrayList<>();
        for (Benchmark row : rows) {
            var devices = meters.getOrDefault(row.id(), List.of());
            var energy = BigDecimal.ZERO;
            int missing = 0, excluded = 0;
            Map<String, FuelUse> byFuel = new java.util.TreeMap<>();
            YearMonth period = YearMonth.parse(row.period());
            for (Meter device : devices) {
                var total = totals.get(new ScopedEnergyReadings.MeterMonth(device.id(), period));
                if (total == null || total.included() == 0) missing++;
                if (total != null) {
                    energy = energy.add(total.tce());
                    excluded += total.excluded();
                    if (total.included() > 0) byFuel.merge(device.energyType(),
                            new FuelUse(device.energyType(), total.tce(), total.included()),
                            (a, b) -> new FuelUse(a.fuel(), a.tce().add(b.tce()), a.readings() + b.readings()));
                }
            }
            boolean complete = !devices.isEmpty() && missing == 0 && excluded == 0;
            var overage = energy.subtract(row.target().multiply(row.outputQty()));
            boolean over = complete && overage.signum() > 0;
            var intensity = complete ? energy.divide(row.outputQty(), 8, RoundingMode.HALF_UP) : null;
            result.add(new Comparison(row, devices, complete ? energy : null, intensity,
                    over ? overage.setScale(4, RoundingMode.HALF_UP) : null, missing, excluded,
                    !complete ? "incomplete" : over ? "above" : "within", complete ? List.copyOf(byFuel.values()) : List.of()));
        }
        return result;
    }

    Benchmark find(long org, long id) {
        return jdbc.query("select * from efficiency_benchmark_month where org_id=? and id=?",
                DataClassRowMapper.newInstance(Benchmark.class), org, id).stream().findFirst()
                .orElseThrow(() -> BizException.notFound("未找到对标记录"));
    }

    Comparison comparison(long org, Benchmark benchmark) {
        YearMonth month = YearMonth.parse(benchmark.period());
        return comparisons(org, new AnalysisSupport.Range(month, month), benchmark.id()).get(0);
    }

    private List<Meter> activeMeters(long org) {
        return jdbc.query("select id,code,name,energy_type,disabled from device where org_id=? and disabled=false and deleted=false order by code",
                DataClassRowMapper.newInstance(Meter.class), org).stream()
                .filter(m -> m.energyType() != null && EnergyMath.supported(m.energyType())).toList();
    }

    long lockTenant() {
        long org = CurrentUser.orgId();
        jdbc.queryForObject("select id from org where id=? for update", Long.class, org);
        return org;
    }

    static YearMonth month(String value) {
        if (value == null || !value.matches("[0-9]{4}-(0[1-9]|1[0-2])")) throw BizException.validation("月份格式为 YYYY-MM");
        return YearMonth.parse(value);
    }

    static void checkVersion(Integer expected, int actual) {
        if (expected == null || expected != actual) throw BizException.conflict("记录已更新，请刷新后重试", Map.of("currentVersion", actual));
    }

    static String required(String value, int max, String field) {
        if (value == null || value.isBlank() || value.strip().length() > max) throw BizException.validation(field + "必填且最多 " + max + " 字");
        return value.strip();
    }

    static void positive(BigDecimal value, int scale, String field) {
        if (value == null || value.signum() <= 0 || value.scale() > scale
                || value.compareTo(BigDecimal.TEN.pow(18 - scale)) >= 0) {
            throw BizException.validation(field + "必须为正数，且最多 " + scale + " 位小数");
        }
    }
}
