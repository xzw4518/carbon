package com.carbonbal.output;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Objects;

/** 能源强度使用的同月万元产值，按产品优先、总值补缺。 */
public final class EnergyOutputMath {
    private EnergyOutputMath() {}

    public record MonthlyOutput(BigDecimal value, String status) {}

    public static MonthlyOutput output(List<ProductionValue> products, List<TotalValue> totals) {
        List<Amount> values = products.stream().map(p -> new Amount(p.getOutputValue(), p.getUnit())).toList();
        boolean fromProducts = positive(sum(values));
        List<Amount> selected = fromProducts ? values
                : totals.stream().map(t -> new Amount(t.getOutputValue(), t.getUnit())).toList();
        BigDecimal value = sum(selected);
        if (!positive(value)) return new MonthlyOutput(null, "missing");
        if (selected.stream().anyMatch(row -> row.value() == null || !"万元".equals(row.unit()))) {
            return new MonthlyOutput(null, "unit_uncertain");
        }
        return new MonthlyOutput(value, fromProducts ? "product" : "total");
    }

    public static BigDecimal intensity(BigDecimal tce, BigDecimal denominator) {
        return tce == null || !positive(denominator) ? null : tce.divide(denominator, 4, RoundingMode.HALF_UP);
    }

    private static boolean positive(BigDecimal value) {
        return value != null && value.signum() > 0;
    }

    private static BigDecimal sum(List<Amount> rows) {
        return rows.stream().map(Amount::value).filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private record Amount(BigDecimal value, String unit) {}
}
