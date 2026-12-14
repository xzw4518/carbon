package com.carbonbal.footprint;

import com.carbonbal.audit.AuditService;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.common.BizException;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.carbonbal.footprint.GreenEvidenceService.*;

@Service
public class GreenFootprintTrial {
    private final JdbcTemplate jdbc;
    private final FootprintService footprints;
    private final GreenEvidenceService evidence;
    private final AuditService audit;

    public GreenFootprintTrial(JdbcTemplate jdbc, FootprintService footprints, GreenEvidenceService evidence, AuditService audit) {
        this.jdbc = jdbc;
        this.footprints = footprints;
        this.evidence = evidence;
        this.audit = audit;
    }

    public record Edit(Integer version, Integer footprintVersion, String period, BigDecimal usageMwh, BigDecimal originalFactor,
                       BigDecimal greenFactor, String usageBasis, String factorBasis, List<Long> evidenceIds) {}
    public record Cancel(Integer version) {}
    public record Trial(long footprintId, int footprintVersion, int version, String period, BigDecimal usageMwh,
                        BigDecimal originalFactor, BigDecimal greenFactor, String usageBasis, String factorBasis,
                        BigDecimal batchQty, String outputUnit, BigDecimal originalTotal, BigDecimal originalMake, BigDecimal coveredMwh,
                        BigDecimal deduction, BigDecimal adjustedTotal, boolean cancelled, String savedBy, LocalDateTime savedAt) {}
    public record Allocation(long evidenceId, String serial, BigDecimal usedMwh) {}
    public record View(String name, String unit, BigDecimal quantity, BigDecimal originalFootprint, BigDecimal originalMake,
                       int footprintVersion, String period, Trial trial, boolean stale, List<Allocation> allocations,
                       List<GreenEvidenceService.Evidence> candidates) {}

    @Transactional(readOnly = true)
    public View view(long id, String period) {
        var footprint = footprints.detail(id);
        long org = CurrentUser.orgId();
        Trial record = load(org, id);
        String month = period == null ? record == null ? footprint.getDate().toString().substring(0, 7) : record.period() : period;
        checkPeriod(month);
        var candidates = evidence.list(org, month, id).stream().filter(e -> "confirmed".equals(e.state())).toList();
        return new View(footprint.getName(), footprint.getUnit(), footprint.getQty(), footprint.getFootprint(),
                footprint.getStageMake(), footprint.getVersion(), month, record,
                record != null && !record.cancelled() && record.footprintVersion() != footprint.getVersion(),
                allocations(id), candidates);
    }

    @Transactional
    public View save(long id, Edit input) {
        if (input == null) throw BizException.validation("请填写试算依据");
        checkPeriod(input.period());
        BigDecimal usage = amount(input.usageMwh(), 4, true, "批次用电量");
        BigDecimal originalFactor = amount(input.originalFactor(), 8, true, "原核算电力因子");
        BigDecimal greenFactor = amount(input.greenFactor(), 8, false, "绿电试算因子");
        if (greenFactor.compareTo(originalFactor) > 0) throw BizException.validation("绿电试算因子不能高于原核算因子");
        String usageBasis = required(input.usageBasis(), 512, "产品用电和批次依据");
        String factorBasis = required(input.factorBasis(), 512, "电力因子依据");
        List<Long> ids = input.evidenceIds();
        if (ids == null || ids.isEmpty() || ids.size() > 100 || ids.stream().anyMatch(Objects::isNull)
                || ids.stream().distinct().count() != ids.size()) throw BizException.validation("请选择 1 至 100 条互不重复的凭证");
        long org = evidence.lockTenant();
        var source = lockFootprint(org, id);
        version(input.footprintVersion(), source.getVersion());
        Trial before = load(org, id);
        version(input.version(), before == null ? 0 : before.version());
        if (source.getQty().signum() <= 0 || source.getStageMake().signum() < 0 || source.getFootprint().signum() < 0) {
            throw BizException.validation("原足迹的批次产品数量或排放值无效");
        }
        var eligible = evidence.list(org, input.period(), id).stream().filter(e -> "confirmed".equals(e.state()))
                .collect(Collectors.toMap(GreenEvidenceService.Evidence::id, Function.identity()));
        if (!eligible.keySet().containsAll(ids)) throw BizException.validation("只能选择本企业、同月、已核查的凭证");
        var left = usage;
        var plan = new ArrayList<Allocation>();
        for (Long certificate : ids.stream().sorted().toList()) {
            var e = eligible.get(certificate);
            BigDecimal used = left.min(e.available());
            if (used.signum() <= 0) continue;
            plan.add(new Allocation(certificate, e.serial(), used));
            left = left.subtract(used);
        }
        BigDecimal coverage = usage.subtract(left);
        if (coverage.signum() <= 0) throw BizException.insufficient("所选凭证没有可用电量", Map.of());
        BigDecimal perUnit = coverage.multiply(originalFactor.subtract(greenFactor))
                .divide(source.getQty(), 6, RoundingMode.DOWN)
                .min(source.getStageMake()).min(source.getFootprint());
        BigDecimal adjusted = source.getFootprint().subtract(perUnit);
        var previousAllocations = allocations(id);
        if (before == null) {
            jdbc.update("""
                    insert into footprint_green_trial(footprint_id,org_id,footprint_version,version,period,usage_mwh,original_factor,
                        green_factor,usage_basis,factor_basis,batch_qty,output_unit,original_total,original_make,covered_mwh,deduction,adjusted_total,saved_by)
                    values(?,?,?,1,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """, id, org, source.getVersion(), input.period(), usage, originalFactor, greenFactor, usageBasis,
                    factorBasis, source.getQty(), source.getUnit(), source.getFootprint(), source.getStageMake(), coverage, perUnit, adjusted, CurrentUser.actor());
        } else {
            jdbc.update("""
                    update footprint_green_trial set footprint_version=?,version=version+1,period=?,usage_mwh=?,original_factor=?,
                        green_factor=?,usage_basis=?,factor_basis=?,batch_qty=?,output_unit=?,original_total=?,original_make=?,covered_mwh=?,
                        deduction=?,adjusted_total=?,cancelled=false,saved_by=?,saved_at=current_timestamp where org_id=? and footprint_id=?
                    """, source.getVersion(), input.period(), usage, originalFactor, greenFactor, usageBasis, factorBasis,
                    source.getQty(), source.getUnit(), source.getFootprint(), source.getStageMake(), coverage, perUnit, adjusted, CurrentUser.actor(), org, id);
            jdbc.update("delete from footprint_green_allocation where footprint_id=?", id);
        }
        jdbc.batchUpdate("insert into footprint_green_allocation(footprint_id,evidence_id,used_mwh) values(?,?,?)",
                plan.stream().map(a -> new Object[]{id, a.evidenceId(), a.usedMwh()}).toList());
        var result = view(id, input.period());
        audit.record("footprint_green_trial", id, before == null ? "create" : "update",
                before == null ? null : Map.of("trial", before, "allocations", previousAllocations),
                Map.of("trial", result.trial(), "allocations", plan));
        return result;
    }

    @Transactional
    public View cancel(long id, Cancel input) {
        if (input == null) throw BizException.validation("请指定试算版本");
        long org = evidence.lockTenant();
        lockFootprint(org, id);
        var before = load(org, id);
        if (before == null || before.cancelled()) throw BizException.notFound("没有可撤销的试算");
        version(input.version(), before.version());
        var previousAllocations = allocations(id);
        jdbc.update("delete from footprint_green_allocation where footprint_id=?", id);
        jdbc.update("""
                update footprint_green_trial set cancelled=true,version=version+1,saved_by=?,saved_at=current_timestamp
                where org_id=? and footprint_id=?
                """, CurrentUser.actor(), org, id);
        var result = view(id, before.period());
        audit.record("footprint_green_trial", id, "cancel", Map.of("trial", before, "allocations", previousAllocations), result.trial());
        return result;
    }

    private Trial load(long org, long id) {
        return jdbc.query("select * from footprint_green_trial where org_id=? and footprint_id=?",
                DataClassRowMapper.newInstance(Trial.class), org, id).stream().findFirst().orElse(null);
    }

    private List<Allocation> allocations(long id) {
        return jdbc.query("""
                select e.id as evidence_id,e.serial,a.used_mwh from footprint_green_allocation a
                    join footprint_green_evidence e on e.id=a.evidence_id where a.footprint_id=? order by a.evidence_id
                """, DataClassRowMapper.newInstance(Allocation.class), id);
    }

    private ProductFootprint lockFootprint(long org, long id) {
        if (jdbc.queryForList("select id from product_footprint where org_id=? and id=? and disabled=0 for update",
                Long.class, org, id).isEmpty()) throw BizException.notFound("碳足迹记录不存在");
        return footprints.detail(id);
    }
}
