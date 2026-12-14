package com.carbonbal.analysis;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.carbonbal.alert.AlertRecord;
import com.carbonbal.alert.AlertRecordMapper;
import com.carbonbal.audit.AuditService;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.auth.PageAccess;
import com.carbonbal.common.BizException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.carbonbal.analysis.EnergyBoundaryService.ALERT_TITLE;
import static com.carbonbal.analysis.EnergyBoundaryService.Metering;

@Service
public class EnergyBoundaryWorkflow {
    private static final String ENTITY = "energy_boundary_metering";
    private static final String DATA_COLUMNS = "input_tce, utilization_tce, loss_tce, tolerance_tce,"
            + " input_source, utilization_source, loss_source, entry_mode";
    private static final String DRAFT = "draft";
    private static final String SUBMITTED = "submitted";
    private static final String CONFIRMED = "confirmed";

    private final JdbcTemplate jdbc;
    private final AuditService audit;
    private final AlertRecordMapper alerts;

    public EnergyBoundaryWorkflow(JdbcTemplate jdbc, AuditService audit, AlertRecordMapper alerts) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.alerts = alerts;
    }

    public record Data(BigDecimal inputTce, BigDecimal utilizationTce, BigDecimal lossTce, BigDecimal toleranceTce,
                       String inputSource, String utilizationSource, String lossSource) {
        Metering metering() { return new Metering(inputTce, utilizationTce, lossTce); }
    }

    public record Edit(Integer version, Data data) {}
    public record Decision(Integer version, String reason) {}
    public record Published(String period, Data data, boolean simulated, int revision, String entryMode,
                            String confirmedBy, LocalDateTime confirmedAt, Long alertId) {
        public BigDecimal getDifferenceTce() { return difference(data); }
        public boolean isOverTolerance() { return data.metering().exceeds(data.toleranceTce()); }
        public BigDecimal getUtilizationRate() { return boundaryRate(data.utilizationTce()); }
        public BigDecimal getLossRate() { return boundaryRate(data.lossTce()); }

        private BigDecimal boundaryRate(BigDecimal amount) {
            if (getDifferenceTce() == null || data.inputTce().signum() <= 0) return null;
            return com.carbonbal.common.EnergyMath.ratio(amount, data.inputTce());
        }
    }
    public record Work(String period, Data data, String state, int version, String entryMode, String reviewNote,
                       String updatedBy, LocalDateTime updatedAt) {
        public BigDecimal getDifferenceTce() { return difference(data); }
    }
    public record Month(String period, Published published, Work work, int version, boolean locked) {}
    public record View(List<Month> months, boolean canEdit, boolean canReview, String latestPeriod) {}

    @Transactional(readOnly = true)
    public View view(String from, String to) {
        var range = AnalysisSupport.range(from, to, YearMonth.now().minusMonths(1));
        long org = CurrentUser.orgId();
        String first = range.from().toString(), last = range.to().toString();
        Map<String, Published> published = published(org, first, last).stream()
                .collect(Collectors.toMap(Published::period, Function.identity()));
        Map<String, Work> work = works(org, first, last).stream()
                .collect(Collectors.toMap(Work::period, Function.identity()));
        List<String> locked = jdbc.queryForList("""
                select period from accounting_period
                where org_id = ? and period between ? and ? and status in ('approved', 'locked')
                """, String.class, org, first, last);
        List<Month> rows = range.months().stream().map(YearMonth::toString).map(period -> {
            Work row = work.get(period);
            return new Month(period, published.get(period), row == null || CONFIRMED.equals(row.state()) ? null : row,
                    row == null ? 0 : row.version(), locked.contains(period));
        }).toList();
        String latest = jdbc.queryForObject(
                "select max(period) from energy_boundary_metering where org_id = ?", String.class, org);
        return new View(rows, PageAccess.allows("analysis.flow") && List.of("admin", "user").contains(CurrentUser.role()),
                "admin".equals(CurrentUser.role()) && PageAccess.allows("analysis.flow"), latest);
    }

    public List<History> history(String period) {
        String key = month(period);
        long org = CurrentUser.orgId();
        return jdbc.query("""
                select id, action, actor, logged_at, before_json, after_json
                from audit_log where org_id = ? and entity = ? and entity_id = ?
                union all
                select h.id, h.action, h.actor, h.logged_at, h.before_json, h.after_json
                from audit_log_archive h where h.org_id = ? and h.entity = ? and h.entity_id = ?
                  and not exists (select 1 from audit_log a where a.id = h.id)
                order by id desc limit 30
                """, (rs, n) -> new History(AuditService.actionLabel(rs.getString("action")), rs.getString("actor"),
                rs.getTimestamp("logged_at").toLocalDateTime(), rs.getString("before_json"), rs.getString("after_json")),
                org, ENTITY, key, org, ENTITY, key);
    }

    public record History(String action, String actor, LocalDateTime at, String before, String after) {}

    @Transactional
    public void save(String period, Edit req) {
        String key = month(period);
        Data data = validate(req.data());
        long org = lockTenant();
        Work current = currentWork(org, key);
        expectVersion(current, req.version());
        if (current != null && SUBMITTED.equals(current.state())) {
            throw BizException.validation("请先退回待复核记录再修改");
        }
        saveWork(org, key, data, "manual", current);
        audit.record(ENTITY, key, "update", current, currentWork(org, key));
    }

    @Transactional
    public void submit(String period, Decision req) {
        String key = month(period);
        long org = lockTenant();
        Work work = requireState(org, key, req.version(), DRAFT);
        requireComplete(work.data());
        transition(org, work, SUBMITTED, null);
        audit.record(ENTITY, key, "submit", work, currentWork(org, key));
    }

    @Transactional
    public void sendBack(String period, Decision req) {
        String key = month(period);
        String reason = note(req.reason());
        if (reason == null) throw BizException.validation("请填写退回原因");
        long org = lockTenant();
        Work work = requireState(org, key, req.version(), SUBMITTED);
        transition(org, work, DRAFT, reason);
        audit.record(ENTITY, key, "reject", work, currentWork(org, key));
    }

    @Transactional
    public void confirm(String period, Decision req) {
        String key = month(period);
        long org = lockTenant();
        Work work = requireState(org, key, req.version(), SUBMITTED);
        requireComplete(work.data());
        amount(difference(work.data()).abs(), "平衡差额");
        if (!YearMonth.parse(key).isBefore(YearMonth.now())) {
            throw BizException.validation("只能确认已结束月份的边界计量");
        }
        requireOpenAccountingPeriod(org, key);
        Published previous = published(org, key, key).stream().findFirst().orElse(null);
        Long alertId = syncAlert(org, key, work.data(), previous == null ? null : previous.alertId());
        publish(org, work, previous, alertId);
        transition(org, work, CONFIRMED, null);
        audit.record(ENTITY, key, "approve", previous, published(org, key, key).get(0));
    }

    @Transactional(readOnly = true)
    public EnergyBoundaryCsv.Preview preview(MultipartFile file) {
        return checkImport(CurrentUser.orgId(), file);
    }

    @Transactional
    public EnergyBoundaryCsv.Preview importDrafts(MultipartFile file) {
        long org = lockTenant();
        var preview = checkImport(org, file);
        if (!preview.valid()) {
            throw BizException.duplicate("导入检查未通过，请重新预览并修正冲突", preview);
        }
        for (var row : preview.rows()) {
            saveWork(org, row.period(), row.data(), "csv", null);
            audit.record(ENTITY, row.period(), "import", null, currentWork(org, row.period()));
        }
        return preview;
    }

    private EnergyBoundaryCsv.Preview checkImport(long org, MultipartFile file) {
        var preview = EnergyBoundaryCsv.parse(file);
        return new EnergyBoundaryCsv.Preview(preview.rows().stream().map(row -> {
            if (row.error() != null) return row;
            if (currentWork(org, row.period()) == null && published(org, row.period(), row.period()).isEmpty()) return row;
            return row.withError("该月份已有计量或草稿，请在月度明细中修订");
        }).toList());
    }

    private long lockTenant() {
        long org = CurrentUser.orgId();
        jdbc.queryForObject("select id from org where id = ? for update", Long.class, org);
        return org;
    }

    void requireOpenAccountingPeriod(long org, String period) {
        List<String> states = jdbc.queryForList(
                "select status from accounting_period where org_id = ? and period = ? for update",
                String.class, org, period);
        if (states.contains("locked") || states.contains("approved")) {
            throw BizException.locked("本月核算期已锁定或批准，请先按现有流程解锁或重新开启");
        }
    }

    private Work requireState(long org, String key, Integer version, String state) {
        Work work = currentWork(org, key);
        expectVersion(work, version);
        if (work == null || !state.equals(work.state())) throw BizException.validation("记录当前状态无法执行此操作");
        return work;
    }

    private static void expectVersion(Work work, Integer version) {
        int current = work == null ? 0 : work.version();
        if (version == null || version < 0) throw BizException.validation("缺少有效的计量版本");
        if (version != current) throw BizException.conflict("计量记录已更新，请重新打开明细", Map.of("version", current));
    }

    private Work currentWork(long org, String period) {
        return works(org, period, period).stream().findFirst().orElse(null);
    }

    private List<Work> works(long org, String first, String last) {
        return jdbc.query("select period, status, version, review_note, updated_by, updated_at, " + DATA_COLUMNS
                        + " from energy_boundary_work where org_id = ? and period between ? and ?",
                (rs, n) -> new Work(rs.getString("period"), data(rs), rs.getString("status"), rs.getInt("version"),
                        rs.getString("entry_mode"), rs.getString("review_note"), rs.getString("updated_by"),
                        rs.getTimestamp("updated_at").toLocalDateTime()), org, first, last);
    }

    private List<Published> published(long org, String first, String last) {
        return jdbc.query("select period, simulated, revision, confirmed_by, confirmed_at, alert_record_id, " + DATA_COLUMNS
                        + " from energy_boundary_metering where org_id = ? and period between ? and ?",
                (rs, n) -> new Published(rs.getString("period"), data(rs), rs.getBoolean("simulated"),
                        rs.getInt("revision"), rs.getString("entry_mode"), rs.getString("confirmed_by"),
                        rs.getObject("confirmed_at", LocalDateTime.class), rs.getObject("alert_record_id", Long.class)),
                org, first, last);
    }

    private static Data data(ResultSet rs) throws SQLException {
        return new Data(rs.getBigDecimal("input_tce"), rs.getBigDecimal("utilization_tce"), rs.getBigDecimal("loss_tce"),
                rs.getBigDecimal("tolerance_tce"), rs.getString("input_source"), rs.getString("utilization_source"),
                rs.getString("loss_source"));
    }

    private void saveWork(long org, String period, Data d, String mode, Work before) {
        if (before == null) {
            jdbc.update("insert into energy_boundary_work (org_id, period, status, version, updated_by, updated_at, "
                            + DATA_COLUMNS + ") values (?, ?, 'draft', 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    org, period, CurrentUser.username(), LocalDateTime.now(), d.inputTce(), d.utilizationTce(),
                    d.lossTce(), d.toleranceTce(), d.inputSource(), d.utilizationSource(), d.lossSource(), mode);
        } else {
            jdbc.update("""
                    update energy_boundary_work set status = 'draft', version = version + 1,
                    input_tce = ?, utilization_tce = ?, loss_tce = ?, tolerance_tce = ?,
                    input_source = ?, utilization_source = ?, loss_source = ?, entry_mode = ?,
                    review_note = null, updated_by = ?, updated_at = ? where org_id = ? and period = ?
                    """, d.inputTce(), d.utilizationTce(), d.lossTce(), d.toleranceTce(), d.inputSource(),
                    d.utilizationSource(), d.lossSource(), mode, CurrentUser.username(), LocalDateTime.now(), org, period);
        }
    }

    private void transition(long org, Work work, String state, String reason) {
        jdbc.update("""
                update energy_boundary_work set status = ?, version = version + 1, review_note = ?,
                updated_by = ?, updated_at = ? where org_id = ? and period = ?
                """, state, reason, CurrentUser.username(), LocalDateTime.now(), org, work.period());
    }

    private void publish(long org, Work work, Published previous, Long alertId) {
        Data d = work.data();
        String user = CurrentUser.username();
        LocalDateTime now = LocalDateTime.now();
        if (previous == null) {
            jdbc.update("insert into energy_boundary_metering (org_id, period, simulated, created_by, revision,"
                            + " confirmed_by, confirmed_at, alert_record_id, " + DATA_COLUMNS
                            + ") values (?, ?, false, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    org, work.period(), user, user, now, alertId, d.inputTce(), d.utilizationTce(), d.lossTce(),
                    d.toleranceTce(), d.inputSource(), d.utilizationSource(), d.lossSource(), work.entryMode());
        } else {
            jdbc.update("""
                    update energy_boundary_metering set input_tce = ?, utilization_tce = ?, loss_tce = ?,
                    tolerance_tce = ?, input_source = ?, utilization_source = ?, loss_source = ?, entry_mode = ?,
                    simulated = false, revision = revision + 1, confirmed_by = ?, confirmed_at = ?, alert_record_id = ?
                    where org_id = ? and period = ?
                    """, d.inputTce(), d.utilizationTce(), d.lossTce(), d.toleranceTce(), d.inputSource(),
                    d.utilizationSource(), d.lossSource(), work.entryMode(), user, now, alertId, org, work.period());
        }
    }

    private Long syncAlert(long org, String period, Data data, Long priorId) {
        AlertRecord old = priorId == null ? null : alerts.selectOne(Wrappers.<AlertRecord>lambdaQuery()
                .eq(AlertRecord::getId, priorId).eq(AlertRecord::getOrgId, org).eq(AlertRecord::getDisabled, 0)
                .last("FOR UPDATE"));
        BigDecimal difference = difference(data).abs();
        BigDecimal tolerance = data.toleranceTce();
        if (difference.compareTo(tolerance) <= 0) {
            if (old != null && "open".equals(old.getStatus())) {
                alerts.update(null, Wrappers.<AlertRecord>lambdaUpdate().eq(AlertRecord::getId, old.getId())
                        .eq(AlertRecord::getOrgId, org).set(AlertRecord::getStatus, "handled")
                        .set(AlertRecord::getIsRead, 1).set(AlertRecord::getHandledBy, CurrentUser.username())
                        .set(AlertRecord::getHandledAt, LocalDateTime.now()));
                audit.record("alert_record", old.getId(), "handle", old, alerts.selectById(old.getId()));
            }
            return priorId;
        }
        if (old != null) {
            if (difference.compareTo(old.getMetricValue()) == 0 && tolerance.compareTo(old.getThreshold()) == 0
                    && "open".equals(old.getStatus())) return old.getId();
            alerts.update(null, Wrappers.<AlertRecord>lambdaUpdate().eq(AlertRecord::getId, old.getId())
                    .eq(AlertRecord::getOrgId, org).set(AlertRecord::getMetricValue, difference)
                    .set(AlertRecord::getTriggerOp, ">").set(AlertRecord::getThreshold, tolerance).set(AlertRecord::getStatus, "open")
                    .set(AlertRecord::getIsRead, 0).set(AlertRecord::getHandledBy, null).set(AlertRecord::getHandledAt, null));
            audit.record("alert_record", old.getId(), "update", old, alerts.selectById(old.getId()));
            return old.getId();
        }
        AlertRecord alert = new AlertRecord();
        alert.setOrgId(org);
        alert.setTitle(ALERT_TITLE);
        alert.setLevel("mid");
        alert.setMetric("能耗");
        alert.setMetricValue(difference);
        alert.setThreshold(tolerance);
        alert.setTriggerOp(">");
        alert.setUnit("tce");
        alert.setOccurredAt(YearMonth.parse(period).atEndOfMonth().atTime(23, 59, 59));
        alert.setStatus("open");
        alert.setIsRead(0);
        alert.setDisabled(0);
        alert.setRemark(period + " 月度边界计量复核超差");
        alerts.insert(alert);
        audit.record("alert_record", alert.getId(), "create", null, alert);
        return alert.getId();
    }

    static String month(String value) {
        if (value == null || !value.matches("\\d{4}-(0[1-9]|1[0-2])$") || value.startsWith("0000")) {
            throw BizException.validation("月份格式应为 YYYY-MM");
        }
        return value;
    }

    static Data validate(Data d) {
        if (d == null) throw BizException.validation("请填写月度计量");
        return new Data(amount(d.inputTce(), "能源输入"), amount(d.utilizationTce(), "终端利用"),
                amount(d.lossTce(), "已计量损失"), amount(d.toleranceTce(), "容差"),
                note(d.inputSource()), note(d.utilizationSource()), note(d.lossSource()));
    }

    private static BigDecimal amount(BigDecimal value, String label) {
        if (value != null && (value.signum() < 0 || value.scale() > 4 || (long) value.precision() - value.scale() > 14)) {
            throw BizException.validation(label + "须为非负数，最多 14 位整数和 4 位小数");
        }
        return value;
    }

    private static String note(String value) {
        if (value == null || value.isBlank()) return null;
        if (value.length() > 500) throw BizException.validation("来源依据或处理说明最多 500 字");
        return value.trim();
    }

    private static void requireComplete(Data data) {
        if (!data.metering().complete() || data.toleranceTce() == null) {
            throw BizException.validation("请补齐能源输入、终端利用、已计量损失和容差");
        }
        if (data.inputSource() == null || data.utilizationSource() == null || data.lossSource() == null) {
            throw BizException.validation("请为三个计量分项填写来源依据");
        }
    }

    private static BigDecimal difference(Data data) {
        return data.metering().complete() ? data.metering().difference() : null;
    }
}
