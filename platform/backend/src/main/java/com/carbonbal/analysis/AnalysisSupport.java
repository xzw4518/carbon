package com.carbonbal.analysis;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.carbonbal.common.BizException;
import com.carbonbal.device.DeviceReading;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

final class AnalysisSupport {
    static final String NORMAL_READING = "正常";
    static final String ELECTRICITY = "外购电力";
    static final BigDecimal ELECTRICITY_SHARE_LIMIT = new BigDecimal("60");
    static final BigDecimal MONTHLY_CHANGE_LIMIT = new BigDecimal("10");
    static final BigDecimal MONTHLY_CHANGE_MIN_TCE = new BigDecimal("0.5");

    private AnalysisSupport() {}

    static Range range(String from, String to, YearMonth defaultEnd) {
        YearMonth end = parseMonth(to, defaultEnd);
        YearMonth start = parseMonth(from, end.minusMonths(2));
        if (start.isAfter(end)) throw BizException.validation("开始月份不能晚于结束月份");
        if (ChronoUnit.MONTHS.between(start, end) > 23) throw BizException.validation("分析区间不超过 24 个月");
        return new Range(start, end);
    }

    private static YearMonth parseMonth(String value, YearMonth fallback) {
        if (value == null || value.isBlank()) return fallback;
        try {
            return YearMonth.parse(value);
        } catch (DateTimeParseException e) {
            throw BizException.validation("月份格式为 YYYY-MM");
        }
    }

    static LambdaQueryWrapper<DeviceReading> readingQuery(long orgId, Range range) {
        return Wrappers.<DeviceReading>lambdaQuery()
                .eq(DeviceReading::getOrgId, orgId)
                .ge(DeviceReading::getTs, range.from().atDay(1).atStartOfDay())
                .le(DeviceReading::getTs, range.to().atEndOfMonth().atTime(23, 59, 59));
    }

    record Range(YearMonth from, YearMonth to) {
        List<YearMonth> months() {
            List<YearMonth> months = new ArrayList<>();
            for (YearMonth month = from; !month.isAfter(to); month = month.plusMonths(1)) months.add(month);
            return months;
        }

        String label() {
            return from + " ~ " + to;
        }
    }
}
