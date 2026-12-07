package com.carbonbal.analysis;

import com.carbonbal.common.BizException;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

final class EnergyBoundaryCsv {
    static final List<String> HEADERS = List.of("月份", "能源输入(tce)", "终端利用(tce)", "已计量损失(tce)",
            "容差(tce)", "输入依据", "终端利用依据", "损失依据");

    private EnergyBoundaryCsv() {}

    record Row(int line, String period, EnergyBoundaryWorkflow.Data data, String error) {
        Row withError(String message) { return new Row(line, period, data, message); }
    }
    record Preview(List<Row> rows) {
        public boolean isValid() { return valid(); }
        boolean valid() { return !rows.isEmpty() && rows.stream().allMatch(row -> row.error() == null); }
    }

    static Preview parse(MultipartFile file) {
        if (file.isEmpty() || file.getSize() > 128 * 1024) {
            throw BizException.validation("请上传不超过 128 KB 的 UTF-8 CSV 文件");
        }
        List<Row> rows = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                file.getInputStream(), StandardCharsets.UTF_8.newDecoder()))) {
            String first = reader.readLine();
            if (first == null || !HEADERS.equals(cells(first.replaceFirst("^\uFEFF", "")))) {
                throw BizException.validation("表头与月度边界计量模板不一致");
            }
            int line = 1;
            String raw;
            while ((raw = reader.readLine()) != null) {
                line++;
                if (raw.isBlank()) continue;
                if (rows.size() >= 24) throw BizException.validation("每个文件最多导入 24 个月份");
                rows.add(row(line, raw));
            }
        } catch (IOException e) {
            throw BizException.validation("无法读取文件，请使用 UTF-8 编码保存 CSV");
        }
        if (rows.isEmpty()) throw BizException.validation("CSV 中没有待导入记录");
        Map<String, Long> frequency = rows.stream().filter(row -> row.period() != null)
                .map(Row::period).collect(Collectors.groupingBy(Function.identity(), Collectors.counting()));
        return new Preview(rows.stream().map(row -> row.period() != null && frequency.get(row.period()) > 1
                ? row.withError("文件内月份重复") : row).toList());
    }

    private static Row row(int line, String raw) {
        String period = null;
        try {
            List<String> cols = cells(raw);
            if (cols.size() != HEADERS.size()) throw BizException.validation("列数与模板不一致");
            period = EnergyBoundaryWorkflow.month(cols.get(0));
            var data = EnergyBoundaryWorkflow.validate(new EnergyBoundaryWorkflow.Data(
                    number(cols.get(1)), number(cols.get(2)), number(cols.get(3)), number(cols.get(4)),
                    cols.get(5), cols.get(6), cols.get(7)));
            return new Row(line, period, data, null);
        } catch (BizException e) {
            return new Row(line, period, null, e.getMessage());
        }
    }

    private static BigDecimal number(String value) {
        if (value.isBlank()) return null;
        if (!value.matches("\\d{1,14}(\\.\\d{1,4})?")) {
            throw BizException.validation("计量值须为非负数，最多 14 位整数和 4 位小数");
        }
        return new BigDecimal(value);
    }

    // 支持双引号和字段内的逗号，来源依据在模板中使用单行。
    private static List<String> cells(String line) {
        if (line.length() > 6000) throw BizException.validation("单行内容过长");
        List<String> list = new ArrayList<>();
        int i = 0;
        while (true) {
            StringBuilder value = new StringBuilder();
            if (i < line.length() && line.charAt(i) == '"') {
                i++;
                boolean closed = false;
                while (i < line.length()) {
                    char ch = line.charAt(i++);
                    if (ch != '"') {
                        value.append(ch);
                    } else if (i < line.length() && line.charAt(i) == '"') {
                        value.append('"');
                        i++;
                    } else {
                        closed = true;
                        break;
                    }
                }
                if (!closed || (i < line.length() && line.charAt(i) != ',')) {
                    throw BizException.validation("CSV 引号格式错误，来源依据请填写在一行内");
                }
            } else {
                int end = line.indexOf(',', i);
                if (end < 0) end = line.length();
                String cell = line.substring(i, end);
                if (cell.indexOf('"') >= 0) throw BizException.validation("CSV 引号格式错误");
                value.append(cell);
                i = end;
            }
            list.add(value.toString().trim());
            if (i == line.length()) return list;
            i++;
        }
    }
}
