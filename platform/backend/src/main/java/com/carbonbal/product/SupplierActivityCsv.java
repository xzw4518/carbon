package com.carbonbal.product;

import com.carbonbal.common.BizException;
import com.carbonbal.common.Csv;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static com.carbonbal.product.SupplierActivityService.Edit;
import static com.carbonbal.product.SupplierActivityService.Energy;

@Service
public class SupplierActivityCsv {
    static final List<String> HEADERS = List.of("供应商编号","月份","材料编码","材料名称","材料用量","材料单位",
            "材料凭证编号","供应商原提交方","能源名称","能源消费量","能源单位","能源凭证编号");

    private final SupplierActivityService service;

    public SupplierActivityCsv(SupplierActivityService service) {
        this.service = service;
    }

    public record Result(int line, Edit data, String error) {}
    public record Preview(boolean valid, int submissions, List<Result> rows) {}
    private record Key(long supplier, String month, String material) {}
    private record Definition(long supplier, String material) {}
    private record Batch(List<Result> rows, List<Edit> drafts) {}

    @Transactional(readOnly = true)
    public Preview preview(long org, MultipartFile file) {
        Batch parsed = parse(org, file);
        return new Preview(valid(parsed), parsed.drafts().size(), parsed.rows());
    }

    @Transactional
    public int commit(MultipartFile file) {
        long org = service.lockTenant();
        var batch = parse(org, file);
        if (!valid(batch)) throw BizException.validation("CSV 校验未通过，请预览并修正后重新导入");
        for (Edit draft : batch.drafts()) service.writeLocked(org, null, draft, "csv");
        return batch.drafts().size();
    }

    private static boolean valid(Batch parsed) {
        return !parsed.rows().isEmpty() && parsed.rows().stream().allMatch(r -> r.error() == null);
    }

    private Batch parse(long org, MultipartFile file) {
        if (file.isEmpty() || file.getSize() > 256 * 1024) throw BizException.validation("请上传不超过 256 KB 的 UTF-8 CSV 文件");
        List<Result> rows = new ArrayList<>();
        try (var reader = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8.newDecoder()))) {
            String head = reader.readLine();
            if (head == null || !HEADERS.equals(Csv.parseSingleLine(head.replaceFirst("^﻿", "")))) {
                throw BizException.validation("CSV 表头与供应商采集模板不一致");
            }
            int lineNumber = 1;
            String line;
            while ((line = reader.readLine()) != null) {
                lineNumber++;
                if (line.isBlank()) continue;
                if (rows.size() == 200) throw BizException.validation("每个 CSV 最多填报 200 行");
                rows.add(parseLine(line, lineNumber));
            }
        } catch (IOException e) {
            throw BizException.validation("无法读取文件，请使用 UTF-8 编码保存 CSV");
        }
        if (rows.isEmpty()) throw BizException.validation("CSV 中没有采集数据");

        Set<Long> suppliers = service.supplierOptions(org).stream().map(SupplierActivityService.SupplierOption::id).collect(Collectors.toSet());
        Map<Definition, Set<String>> names = rows.stream().filter(r -> r.data() != null).map(Result::data)
                .collect(Collectors.groupingBy(e -> new Definition(e.supplierId(), e.materialCode()),
                        Collectors.mapping(Edit::materialName, Collectors.toSet())));
        var groups = rows.stream().filter(r -> r.data() != null).collect(Collectors.groupingBy(r -> key(r.data()), LinkedHashMap::new, Collectors.toList()));
        List<Edit> drafts = new ArrayList<>();
        Map<Key, String> issues = new LinkedHashMap<>();
        for (var group : groups.entrySet()) {
            Edit first = group.getValue().get(0).data();
            try {
                if (!suppliers.contains(first.supplierId())) throw BizException.validation("供应商编号不存在或已停用");
                if (names.get(new Definition(first.supplierId(), first.materialCode())).size() != 1 || service.otherName(org, first, null)) {
                    throw BizException.validation("同一供应商的材料编码与名称不一致");
                }
                if (service.keyExists(org, first)) throw BizException.validation("已有本月同材料记录，请在台账中处理");
                if (group.getValue().stream().map(Result::data).anyMatch(r -> !sameMaterial(first, r))) {
                    throw BizException.validation("同组材料用量、单位、凭证或原提交方不一致");
                }
                var energies = group.getValue().stream().flatMap(r -> r.data().energies().stream()).toList();
                drafts.add(SupplierActivityService.validate(new Edit(0, first.supplierId(), first.period(), first.materialCode(),
                        first.materialName(), first.materialQty(), first.materialUnit(), first.materialEvidence(), first.sourceParty(), energies)));
            } catch (BizException e) {
                issues.put(group.getKey(), e.getMessage());
            }
        }
        return new Batch(rows.stream().map(r -> {
            if (r.data() == null) return r;
            return new Result(r.line(), r.data(), issues.get(key(r.data())));
        }).toList(), drafts);
    }

    private static Key key(Edit edit) {
        return new Key(edit.supplierId(), edit.period(), edit.materialCode());
    }

    private static boolean sameMaterial(Edit a, Edit b) {
        return a.materialName().equals(b.materialName()) && a.materialQty().compareTo(b.materialQty()) == 0
                && a.materialUnit().equals(b.materialUnit()) && a.materialEvidence().equals(b.materialEvidence())
                && a.sourceParty().equals(b.sourceParty());
    }

    private static Result parseLine(String value, int line) {
        try {
            var c = Csv.parseSingleLine(value);
            if (c.size() != HEADERS.size()) throw BizException.validation("列数与模板不一致");
            String code = c.get(0).toUpperCase(Locale.ROOT);
            if (!code.matches("SP-[1-9][0-9]{0,17}")) throw BizException.validation("使用供应商台账编号，例如 SP-123");
            var data = SupplierActivityService.validate(new Edit(0, Long.valueOf(code.substring(3)), c.get(1), c.get(2), c.get(3),
                    decimal(c.get(4)), c.get(5), c.get(6), c.get(7), List.of(new Energy(c.get(8), decimal(c.get(9)), c.get(10), c.get(11)))));
            return new Result(line, data, null);
        } catch (BizException e) {
            return new Result(line, null, e.getMessage());
        }
    }

    private static BigDecimal decimal(String value) {
        if (!value.matches("[0-9]{1,14}(\\.[0-9]{1,4})?")) throw BizException.validation("用量须为非负数，最多 14 位整数及 4 位小数");
        return new BigDecimal(value);
    }
}
