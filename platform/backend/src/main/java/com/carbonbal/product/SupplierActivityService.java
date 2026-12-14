package com.carbonbal.product;

import com.carbonbal.audit.AuditService;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.common.BizException;
import com.carbonbal.file.FileObject;
import com.carbonbal.file.FileService;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class SupplierActivityService {
    private static final Set<String> STATES = Set.of("draft", "submitted", "returned", "approved");
    private final JdbcTemplate jdbc;
    private final AuditService audit;
    private final FileService files;

    public SupplierActivityService(JdbcTemplate jdbc, AuditService audit, FileService files) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.files = files;
    }

    public record SupplierOption(long id, String name, String product, Long parentId) {}
    public record Energy(String energy, BigDecimal quantity, String unit, String evidence) {}
    public record Edit(Integer version, Long supplierId, String period, String materialCode, String materialName,
                       BigDecimal materialQty, String materialUnit, String materialEvidence, String sourceParty, List<Energy> energies) {}
    public record Revision(Integer version) {}
    public record Decision(Integer version, Boolean approved, String note) {}
    public record Activity(long id, long supplierId, String supplierName, String period, String materialCode, String materialName,
                           BigDecimal materialQty, String materialUnit, String materialEvidence, String sourceParty, String sourceMethod,
                           String status, int version, String savedBy, LocalDateTime savedAt, String submittedBy, LocalDateTime submittedAt,
                           String reviewedBy, LocalDateTime reviewedAt, String reviewNote) {}
    public record Attachment(long id, String name, long size) {}
    public record Row(Activity activity, List<Energy> energies, List<Attachment> attachments) {}
    public record View(String period, List<SupplierOption> suppliers, List<Row> records) {}

    private static final String BASE = """
            select a.*, s.name as supplier_name from supplier_activity_month a
            join supplier s on s.id=a.supplier_id and s.org_id=a.org_id where a.org_id=?
            """;

    @Transactional(readOnly = true)
    public View list(String period, Long supplierId, String status, boolean analysis) {
        long org = CurrentUser.orgId();
        String month = period == null ? YearMonth.now().minusMonths(1).toString() : month(period);
        if (status != null && !STATES.contains(status)) throw BizException.validation("采集状态无效");
        var catalog = supplierOptions(org);
        List<Object> args = new ArrayList<>(List.of(org, month));
        String where = " and a.period=?";
        if (supplierId != null) {
            where += " and a.supplier_id=?";
            args.add(supplierId);
        }
        String state = analysis ? "approved" : status;
        if (state != null) {
            where += " and a.status=?";
            args.add(state);
        }
        var activities = jdbc.query(BASE + where + " order by s.name,a.material_code,a.id", DataClassRowMapper.newInstance(Activity.class), args.toArray());
        return new View(month, catalog, assemble(activities));
    }

    @Transactional
    public Row write(Long id, Edit edit) {
        long org = lockTenant();
        return writeLocked(org, id, validate(edit), "manual");
    }

    Row writeLocked(long org, Long id, Edit edit, String method) {
        if (supplierOptions(org).stream().noneMatch(s -> s.id() == edit.supplierId())) {
            throw BizException.validation("供应商不可用，请选择本企业有效的供应商");
        }
        Activity before = id == null ? null : find(org, id);
        version(edit.version(), before == null ? 0 : before.version());
        if (before != null) {
            editable(before);
            if (before.supplierId() != edit.supplierId() || !before.period().equals(edit.period())
                    || !before.materialCode().equals(edit.materialCode())) throw BizException.validation("供应商、月份和材料编码不可修改");
        }
        if (keyExists(org, edit) && before == null) {
            throw BizException.conflict("该供应商、材料和月份已有采集记录，请在原记录处理", Map.of());
        }
        if (otherName(org, edit, id)) throw BizException.validation("同一供应商的材料编码须使用已登记的名称");
        Row prior = before == null ? null : assemble(List.of(before)).get(0);
        long activityId;
        if (before == null) {
            jdbc.update("""
                    insert into supplier_activity_month(org_id,supplier_id,period,material_code,material_name,
                      material_qty,material_unit,material_evidence,source_party,source_method,status,version,saved_by)
                    values(?,?,?,?,?,?,?,?,?,?,'draft',1,?)
                    """, org, edit.supplierId(), edit.period(), edit.materialCode(), edit.materialName(), edit.materialQty(),
                    edit.materialUnit(), edit.materialEvidence(), edit.sourceParty(), method, CurrentUser.actor());
            activityId = jdbc.queryForObject("""
                    select id from supplier_activity_month where org_id=? and supplier_id=? and period=? and material_code=?
                    """, Long.class, org, edit.supplierId(), edit.period(), edit.materialCode());
        } else {
            activityId = before.id();
            jdbc.update("""
                    update supplier_activity_month set material_name=?,material_qty=?,material_unit=?,material_evidence=?,
                      source_party=?,version=version+1,saved_by=?,saved_at=current_timestamp where org_id=? and id=?
                    """, edit.materialName(), edit.materialQty(), edit.materialUnit(), edit.materialEvidence(),
                    edit.sourceParty(), CurrentUser.actor(), org, activityId);
            jdbc.update("delete from supplier_activity_energy where activity_id=?", activityId);
        }
        jdbc.batchUpdate("insert into supplier_activity_energy(activity_id,energy,quantity,unit,evidence) values(?,?,?,?,?)",
                edit.energies().stream().map(e -> new Object[]{activityId, e.energy(), e.quantity(), e.unit(), e.evidence()}).toList());
        var after = read(org, activityId);
        audit.record("supplier_activity", activityId, "csv".equals(method) ? "import" : before == null ? "create" : "update", prior, after);
        return after;
    }

    @Transactional
    public Row submit(long id, Revision input) {
        long org = lockTenant();
        var prior = read(org, id);
        version(input == null ? null : input.version(), prior.activity().version());
        editable(prior.activity());
        jdbc.update("""
                update supplier_activity_month set status='submitted',version=version+1,submitted_by=?,submitted_at=current_timestamp
                where org_id=? and id=?
                """, CurrentUser.actor(), org, id);
        var after = read(org, id);
        audit.record("supplier_activity", id, "submit", prior, after);
        return after;
    }

    @Transactional
    public Row review(long id, Decision input) {
        if (input == null || input.approved() == null) throw BizException.validation("请选择核查结果");
        String note = required(input.note(), 1000, "核查意见");
        long org = lockTenant();
        var prior = read(org, id);
        version(input.version(), prior.activity().version());
        if (!"submitted".equals(prior.activity().status())) throw BizException.validation("仅待核查记录可核查");
        jdbc.update("""
                update supplier_activity_month set status=?,version=version+1,reviewed_by=?,reviewed_at=current_timestamp,
                  review_note=? where org_id=? and id=?
                """, input.approved() ? "approved" : "returned", CurrentUser.actor(), note, org, id);
        var after = read(org, id);
        audit.record("supplier_activity", id, input.approved() ? "approve" : "reject", prior, after);
        return after;
    }

    @Transactional
    public Row upload(long id, int expectedVersion, MultipartFile file) {
        long org = lockTenant();
        var before = read(org, id);
        version(expectedVersion, before.activity().version());
        editable(before.activity());
        String name = Objects.toString(file.getOriginalFilename(), "").toLowerCase(Locale.ROOT);
        if (file.isEmpty() || file.getSize() > 10 * 1024 * 1024 || !name.matches(".*\\.(pdf|png|jpe?g)$")) {
            throw BizException.validation("请上传不超过 10 MB 的 PDF、PNG 或 JPG 凭证");
        }
        if (before.attachments().size() >= 5) throw BizException.validation("每条记录最多附 5 份凭证");
        files.store(file, FileService.SUPPLIER_ACTIVITY, String.valueOf(id));
        jdbc.update("update supplier_activity_month set version=version+1 where org_id=? and id=?", org, id);
        var after = read(org, id);
        audit.record("supplier_activity", id, "update", before, after);
        return after;
    }

    public FileObject attachment(long id, long fileId, boolean analysis) {
        var activity = find(CurrentUser.orgId(), id);
        if (analysis && !"approved".equals(activity.status())) throw BizException.notFound("没有已核查的凭证");
        FileObject file = files.meta(fileId);
        if (!FileService.SUPPLIER_ACTIVITY.equals(file.getBizType()) || !String.valueOf(id).equals(file.getBizId())) {
            throw BizException.notFound("凭证不属于本条采集记录");
        }
        return file;
    }

    List<SupplierOption> supplierOptions(long org) {
        return jdbc.query("select id,name,product,parent_id from supplier where org_id=? and disabled=0 order by name,id",
                DataClassRowMapper.newInstance(SupplierOption.class), org);
    }

    boolean keyExists(long org, Edit e) {
        return jdbc.queryForObject("""
                select count(*) from supplier_activity_month where org_id=? and supplier_id=? and period=? and material_code=?
                """, Long.class, org, e.supplierId(), e.period(), e.materialCode()) > 0;
    }

    boolean otherName(long org, Edit e, Long id) {
        return jdbc.queryForList("""
                select distinct material_name from supplier_activity_month where org_id=? and supplier_id=? and material_code=? and id<>?
                """, String.class, org, e.supplierId(), e.materialCode(), id == null ? 0 : id).stream()
                .anyMatch(n -> !n.equals(e.materialName()));
    }

    private Row read(long org, long id) {
        return assemble(List.of(find(org, id))).get(0);
    }

    private Activity find(long org, long id) {
        return jdbc.query(BASE + " and a.id=?", DataClassRowMapper.newInstance(Activity.class), org, id).stream()
                .findFirst().orElseThrow(() -> BizException.notFound("采集记录不存在"));
    }

    private List<Row> assemble(List<Activity> activities) {
        if (activities.isEmpty()) return List.of();
        var ids = activities.stream().map(Activity::id).toList();
        record LinkedEnergy(long id, Energy energy) {}
        var raw = jdbc.query("select activity_id,energy,quantity,unit,evidence from supplier_activity_energy where activity_id in ("
                        + String.join(",", java.util.Collections.nCopies(ids.size(), "?")) + ") order by energy",
                (rs, i) -> new LinkedEnergy(rs.getLong(1), new Energy(rs.getString(2), rs.getBigDecimal(3),
                        rs.getString(4), rs.getString(5))), ids.toArray());
        var energies = raw.stream().collect(Collectors.groupingBy(LinkedEnergy::id, Collectors.mapping(LinkedEnergy::energy, Collectors.toList())));
        var attachments = files.byBizIds(FileService.SUPPLIER_ACTIVITY, ids.stream().map(String::valueOf).toList()).stream()
                .collect(Collectors.groupingBy(FileObject::getBizId, Collectors.mapping(
                        f -> new Attachment(f.getId(), f.getName(), f.getSize()), Collectors.toList())));
        return activities.stream().map(a -> new Row(a, energies.getOrDefault(a.id(), List.of()),
                attachments.getOrDefault(String.valueOf(a.id()), List.of()))).toList();
    }

    long lockTenant() {
        long org = CurrentUser.orgId();
        jdbc.queryForObject("select id from org where id=? for update", Long.class, org);
        return org;
    }

    static Edit validate(Edit edit) {
        if (edit == null || edit.supplierId() == null || edit.supplierId() <= 0) throw BizException.validation("请选择有效的供应商");
        var energies = edit.energies();
        if (energies == null || energies.isEmpty() || energies.size() > 20 || energies.stream().anyMatch(Objects::isNull)) {
            throw BizException.validation("请填写 1 至 20 条能源消费明细。零用能可登记为 0");
        }
        String code = required(edit.materialCode(), 64, "材料编码").toUpperCase(Locale.ROOT);
        if (!code.matches("[A-Z0-9][A-Z0-9._:/-]{0,63}")) throw BizException.validation("材料编码请用字母、数字或 . _ : / -");
        Set<String> used = new java.util.HashSet<>();
        List<Energy> items = new ArrayList<>();
        for (Energy e : energies) {
            String name = required(e.energy(), 64, "能源名称");
            if (!used.add(name.toLowerCase(Locale.ROOT))) throw BizException.validation("同一材料同月的能源名称重复，请合并同口径用量");
            items.add(new Energy(name, amount(e.quantity(), "能源消费量"), required(e.unit(), 32, "能源单位"),
                    required(e.evidence(), 512, "能源凭证编号或依据")));
        }
        return new Edit(edit.version(), edit.supplierId(), month(edit.period()), code, required(edit.materialName(), 120, "材料名称"),
                amount(edit.materialQty(), "材料用量"), required(edit.materialUnit(), 32, "材料单位"),
                required(edit.materialEvidence(), 512, "材料凭证编号或依据"), required(edit.sourceParty(), 120, "供应商原提交方"), items);
    }

    private static BigDecimal amount(BigDecimal n, String label) {
        if (n == null || n.signum() < 0 || n.scale() > 4 || n.compareTo(BigDecimal.TEN.pow(14)) >= 0) {
            throw BizException.validation(label + "须为非负数，最多 14 位整数和 4 位小数");
        }
        return n;
    }

    private static String month(String value) {
        if (value == null || !value.matches("[0-9]{4}-(0[1-9]|1[0-2])")) throw BizException.validation("月份格式为 YYYY-MM");
        return value;
    }

    private static String required(String value, int limit, String label) {
        if (value == null || value.isBlank() || value.strip().length() > limit) throw BizException.validation(label + "必填且最多 " + limit + " 字");
        return value.strip();
    }

    private static void editable(Activity activity) {
        if (!Set.of("draft", "returned").contains(activity.status())) throw BizException.validation("仅草稿和退回待补正的记录可编辑或提交");
    }

    private static void version(Integer expected, int current) {
        if (expected == null || expected != current) throw BizException.conflict("记录已更新，请刷新后重试", Map.of("currentVersion", current));
    }
}
