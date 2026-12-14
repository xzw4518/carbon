package com.carbonbal.analysis;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.List;
import java.util.function.Function;

@Service
public class EnergyBudgetForecast {
    private static final int WINDOW = 3;
    private final EnergyOperationsService operations;

    public EnergyBudgetForecast(EnergyOperationsService operations) {
        this.operations = operations;
    }

    public record Sample(String period, BigDecimal energyActual, BigDecimal carbonActual) {}
    public record Measure(BigDecimal forecast, BigDecimal budget, BigDecimal actual,
                          BigDecimal difference, String state, int samples) {}
    public record ForecastMonth(String period, Measure energy, Measure carbon) {}
    public record View(String from, String to, List<Sample> history, List<ForecastMonth> months) {}

    @Transactional(readOnly = true)
    public View view() {
        YearMonth first = YearMonth.now();
        YearMonth end = first.plusMonths(WINDOW - 1);
        var months = operations.budgets(first.minusMonths(WINDOW).toString(), end.toString()).months();
        var history = months.subList(0, WINDOW);
        var energy = history.stream().map(EnergyOperationsService.BudgetMonth::energyActual).filter(java.util.Objects::nonNull).toList();
        var carbon = history.stream().map(EnergyOperationsService.BudgetMonth::carbonActual).filter(java.util.Objects::nonNull).toList();
        var energyForecast = average(energy);
        var carbonForecast = average(carbon);
        List<ForecastMonth> forecast = months.subList(WINDOW, months.size()).stream().map(m -> new ForecastMonth(m.period(),
                measure(m, EnergyOperationsService.BudgetMonth::energyActual, EnergyOperationsService.BudgetFact::energyTce, energyForecast, energy.size()),
                measure(m, EnergyOperationsService.BudgetMonth::carbonActual, EnergyOperationsService.BudgetFact::carbonTco2e, carbonForecast, carbon.size()))).toList();
        return new View(first.toString(), end.toString(), history.stream().map(m ->
                new Sample(m.period(), m.energyActual(), m.carbonActual())).toList(), forecast);
    }

    private static BigDecimal average(List<BigDecimal> values) {
        if (values.size() != WINDOW) return null;
        return values.stream().reduce(BigDecimal.ZERO, BigDecimal::add)
                .divide(BigDecimal.valueOf(WINDOW), 4, RoundingMode.HALF_UP);
    }

    private static Measure measure(EnergyOperationsService.BudgetMonth month,
                                   Function<EnergyOperationsService.BudgetMonth, BigDecimal> actualField,
                                   Function<EnergyOperationsService.BudgetFact, BigDecimal> budgetField,
                                   BigDecimal forecast, int samples) {
        BigDecimal budget = month.budget() == null ? null : budgetField.apply(month.budget());
        BigDecimal actual = actualField.apply(month);
        BigDecimal comparable = actual == null ? forecast : actual;
        BigDecimal difference = comparable == null || budget == null ? null : comparable.subtract(budget);
        String state = budget == null ? "missing_budget" : comparable == null ? "insufficient"
                : difference.signum() <= 0 ? "within" : actual == null ? "forecast_over" : "actual_over";
        return new Measure(forecast, budget, actual, difference, state, samples);
    }
}
