package com.carbonbal.footprint;

import com.carbonbal.audit.AuditService;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.common.BizException;
import com.carbonbal.common.Csv;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class GreenEvidenceService {
    static final List<String> HEADERS = List.of("环境属性唯一编号", "凭证类型", "适用月份", "电量(MWh)", "权属和原件依据");
    private static final String LIST = """
            select e.*, case when e.approved_quantity is null then null else e.approved_quantity -
                coalesce((select sum(a.used_mwh) from footprint_green_allocation a
                    join footprint_green_trial t on t.footprint_id=a.footprint_id and t.org_id=e.org_id
                    join product_footprint f on f.id=t.footprint_id and f.org_id=e.org_id and f.disabled=0
                    where a.evidence_id=e.id and a.footprint_id<>?),0) end as available
            from footprint_green_evidence e where e.org_id=?
            """;
    private final JdbcTemplate jdbc;
    private final AuditService audit;

    public GreenEvidenceService(JdbcTemplate jdbc, AuditService audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    public record Evidence(long id, String serial, String kind, String period, BigDecimal quantity, String sourceRef,
                           String state, BigDecimal approvedQuantity, BigDecimal available, String importedBy,
                           LocalDateTime importedAt, String reviewer, LocalDateTime reviewedAt, String reviewNote, int version) {}
    public record Imported(String serial, String kind, String period, BigDecimal quantity, String sourceRef) {}
    public record Row(int line, Imported data, String error) {}
    public record Preview(List<Row> rows, boolean valid) {}
    public record Review(Integer version, Boolean approved, BigDecimal approvedQuantity, String note) {}

    @Transactional(readOnly = true)
    public List<Evidence> list(String period) {
        if (period != null) checkPeriod(period);
        return list(CurrentUser.orgId(), period, 0);
    }

    List<Evidence> list(long org, String period, long excludeFootprint) {
        return jdbc.query(LIST + (period == null ? "" : " and e.period=?") + " order by e.period desc,e.id desc",
                DataClassRowMapper.newInstance(Evidence.class),
                period == null ? new Object[]{excludeFootprint, org} : new Object[]{excludeFootprint, org, period});
    }

    @Transactional(readOnly = true)
    public Preview preview(MultipartFile file) {
        return preview(CurrentUser.orgId(), file);
    }

    @Transactional
    public int commit(MultipartFile file) {
        long org = lockTenant();
        var parsed = preview(org, file);
        if (!parsed.valid()) throw BizException.validation("导入校验失败，请重新预览并修正标记行");
        for (var row : parsed.rows()) {
            var data = row.data();
            jdbc.update("""
                    insert into footprint_green_evidence(org_id,serial,kind,period,quantity,source_ref,state,imported_by,version)
                    values (?,?,?,?,?,?,'pending',?,1)
                    """, org, data.serial(), data.kind(), data.period(), data.quantity(), data.sourceRef(), CurrentUser.actor());
            long id = jdbc.queryForObject("select id from footprint_green_evidence where org_id=? and serial=?",
                    Long.class, org, data.serial());
            audit.record("footprint_green_evidence", id, "import", null, data);
        }
        return parsed.rows().size();
    }

    @Transactional
    public Evidence review(long id, Review input) {
        if (input == null || input.approved() == null) throw BizException.validation("请选择核查结果");
        String note = required(input.note(), 1000, "核查意见");
        long org = lockTenant();
        Evidence before = find(org, id);
        version(input.version(), before.version());
        if (!"pending".equals(before.state())) throw BizException.validation("仅待核查凭证可以核查");
        BigDecimal quantity = input.approved() ? amount(input.approvedQuantity(), 4, true, "核查电量") : null;
        if (quantity != null && quantity.compareTo(before.quantity()) > 0) throw BizException.validation("核查电量不可超过导入电量");
        jdbc.update("""
                update footprint_green_evidence set state=?,approved_quantity=?,reviewer=?,reviewed_at=current_timestamp,
                    review_note=?,version=version+1 where org_id=? and id=?
                """, input.approved() ? "confirmed" : "rejected", quantity, CurrentUser.actor(), note, org, id);
        Evidence after = find(org, id);
        audit.record("footprint_green_evidence", id, input.approved() ? "approve" : "reject", before, after);
        return after;
    }

    private Preview preview(long org, MultipartFile file) {
        if (file.isEmpty() || file.getSize() > 256 * 1024) throw BizException.validation("请上传不超过 256 KB 的 UTF-8 CSV");
        List<Row> rows = new ArrayList<>();
        try (var reader = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8.newDecoder()))) {
            String first = reader.readLine();
            if (first == null || !HEADERS.equals(Csv.parseSingleLine(first.replaceFirst("^﻿", "")))) {
                throw BizException.validation("CSV 表头与绿电绿证模板不一致");
            }
            String line;
            int lineNumber = 1;
            while ((line = reader.readLine()) != null) {
                lineNumber++;
                if (line.isBlank()) continue;
                if (rows.size() == 100) throw BizException.validation("每次最多导入 100 条凭证");
                rows.add(parse(line, lineNumber));
            }
        } catch (IOException e) {
            throw BizException.validation("无法读取文件，请使用 UTF-8 编码保存 CSV");
        }
        if (rows.isEmpty()) throw BizException.validation("CSV 中没有凭证记录");
        var counts = rows.stream().map(Row::data).filter(Objects::nonNull).map(Imported::serial)
                .collect(Collectors.groupingBy(s -> s, Collectors.counting()));
        Set<String> existing = new HashSet<>();
        if (!counts.isEmpty()) {
            String marks = String.join(",", java.util.Collections.nCopies(counts.size(), "?"));
            List<Object> args = new ArrayList<>();
            args.add(org);
            args.addAll(counts.keySet());
            existing.addAll(jdbc.queryForList("select serial from footprint_green_evidence where org_id=? and serial in (" + marks + ")",
                    String.class, args.toArray()));
        }
        var checked = rows.stream().map(r -> {
            if (r.data() == null) return r;
            String serial = r.data().serial();
            if (counts.get(serial) > 1) return new Row(r.line(), r.data(), "文件内环境属性编号重复");
            return existing.contains(serial) ? new Row(r.line(), r.data(), "该环境属性编号已导入") : r;
        }).toList();
        return new Preview(checked, checked.stream().allMatch(r -> r.error() == null));
    }

    private static Row parse(String line, int lineNumber) {
        try {
            var cols = Csv.parseSingleLine(line);
            if (cols.size() != HEADERS.size()) throw BizException.validation("列数与模板不一致");
            String serial = required(cols.get(0), 100, "环境属性唯一编号").toUpperCase(Locale.ROOT);
            if (!serial.matches("[A-Z0-9][A-Z0-9./_:-]{0,99}")) throw BizException.validation("编号请使用字母、数字或 . / _ : -");
            String kind = switch (cols.get(1)) {
                case "绿电" -> "green_power";
                case "绿证" -> "certificate";
                default -> throw BizException.validation("凭证类型须为绿电或绿证");
            };
            String period = cols.get(2);
            checkPeriod(period);
            if (!cols.get(3).matches("[0-9]{1,14}(\\.[0-9]{1,4})?")) throw BizException.validation("电量应为正数，最多4位小数");
            BigDecimal quantity = amount(new BigDecimal(cols.get(3)), 4, true, "电量");
            return new Row(lineNumber, new Imported(serial, kind, period, quantity, required(cols.get(4), 512, "权属和原件依据")), null);
        } catch (BizException e) {
            return new Row(lineNumber, null, e.getMessage());
        }
    }

    private Evidence find(long org, long id) {
        return jdbc.query(LIST + " and e.id=?", DataClassRowMapper.newInstance(Evidence.class), 0, org, id).stream()
                .findFirst().orElseThrow(() -> BizException.notFound("未找到绿电绿证凭证"));
    }

    long lockTenant() {
        long org = CurrentUser.orgId();
        jdbc.queryForObject("select id from org where id=? for update", Long.class, org);
        return org;
    }

    static void checkPeriod(String period) {
        if (period == null || !period.matches("[0-9]{4}-(0[1-9]|1[0-2])")) throw BizException.validation("适用月份格式为 YYYY-MM");
    }

    static BigDecimal amount(BigDecimal amount, int scale, boolean positive, String label) {
        if (amount == null || amount.signum() < (positive ? 1 : 0)
                || amount.scale() > scale || amount.compareTo(BigDecimal.TEN.pow(18 - scale)) >= 0) {
            throw BizException.validation(label + "数值无效，最多 " + scale + " 位小数");
        }
        return amount;
    }

    static String required(String value, int limit, String label) {
        if (value == null || value.isBlank() || value.strip().length() > limit) throw BizException.validation(label + "必填且最多 " + limit + " 字");
        return value.strip();
    }

    static void version(Integer value, int current) {
        if (value == null || value != current) throw BizException.conflict("记录已更新，请重新查询", Map.of("currentVersion", current));
    }
}
