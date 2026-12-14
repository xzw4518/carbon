package com.carbonbal.analysis;

import com.carbonbal.auth.CurrentUser;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.carbonbal.analysis.EnergyBudgetDecomposition.*;

@Service
public class EnergyBudgetScopeExecution {
    private static final Set<String> CONFIRMED = Set.of("approved", "locked");
    private final JdbcTemplate jdbc;
    private final EnergyOperationsService operations;
    private final EnergyBudgetDecomposition decomposition;
    private final ScopedEnergyReadings readings;

    public EnergyBudgetScopeExecution(JdbcTemplate jdbc, EnergyOperationsService operations,
                                      EnergyBudgetDecomposition decomposition, ScopedEnergyReadings readings) {
        this.jdbc = jdbc;
        this.operations = operations;
        this.decomposition = decomposition;
        this.readings = readings;
    }

    public record Actual(BigDecimal energyTce, BigDecimal carbonTco2e, int missingEnergyMeters, int missingCarbonMeters,
                         int excludedReadings) {}
    public record Sample(String period, BigDecimal energyTce, BigDecimal carbonTco2e) {}
    public record Measure(BigDecimal budget, BigDecimal actual, BigDecimal forecast, BigDecimal difference, String status) {}
    public record Row(Line allocation, Actual actual, List<Sample> samples, Measure energy, Measure carbon) {}
    public record View(String period, EnergyOperationsService.BudgetFact enterprise, String accountingState, int calculationVersion,
                       boolean canApply, boolean pending, boolean forecastPeriod, Stored decomposition, Totals totals,
                       List<Row> units, Options options) {}

    private record Period(Long id, String status, int calculationVersion) {}
    private record Snapshot(Plan plan, Map<Long, Actual> actuals) {}
    private record Carbon(long deviceId, BigDecimal total) {}
    private record MeterKey(long id, String fuel) {}

    @Transactional(readOnly = true)
    public View view(String requested) {
        YearMonth today = YearMonth.now();
        YearMonth month = requested == null ? today.minusMonths(1) : ScopedEfficiencyService.month(requested);
        String period = month.toString();
        long org = CurrentUser.orgId();
        var budget = operations.budgetFact(org, period);
        var accounting = getPeriod(org, period);
        var plan = decomposition.current(org, period);
        boolean pending = jdbc.queryForObject("""
                select count(*) from energy_budget_adjustment where org_id=? and period=? and status='pending'
                """, Long.class, org, period) > 0;
        boolean forecastPeriod = !month.isBefore(today) && !month.isAfter(today.plusMonths(2));
        boolean canEdit = CurrentUser.userIdOrNull() != null && List.of("user", "admin").contains(CurrentUser.role());
        boolean canApply = budget != null && !pending && !CONFIRMED.contains(accounting.status()) && canEdit;
        List<Row> rows = plan == null ? List.of() : compare(org, month, today, accounting, plan.plan(), forecastPeriod);
        return new View(period, budget, accounting.status(), accounting.calculationVersion(), canApply, pending, forecastPeriod,
                plan, totals(plan == null ? null : plan.plan(), budget == null ? null : budget.energyTce(),
                        budget == null ? null : budget.carbonTco2e()), rows, canEdit ? decomposition.options(org) : null);
    }

    private List<Row> compare(long org, YearMonth target, YearMonth today, Period accounting, Plan plan, boolean forecastPeriod) {
        var current = actuals(org, target, accounting, plan);
        Map<YearMonth, Snapshot> history = new java.util.HashMap<>();
        if (forecastPeriod) {
            for (int i = 3; i >= 1; i--) {
                YearMonth sample = today.minusMonths(i);
                var stored = decomposition.current(org, sample.toString());
                if (stored != null && stored.plan().dimension().equals(plan.dimension())) {
                    history.put(sample, new Snapshot(stored.plan(), actuals(org, sample, getPeriod(org, sample.toString()), stored.plan())));
                }
            }
        }
        return plan.lines().stream().map(line -> {
            var actual = current.get(line.unit().id());
            var samples = new ArrayList<Sample>();
            if (forecastPeriod) {
                for (int i = 3; i >= 1; i--) {
                    YearMonth sample = today.minusMonths(i);
                    Snapshot original = history.get(sample);
                    Actual comparable = original != null && sameScope(original.plan(), line)
                            ? original.actuals().get(line.unit().id()) : null;
                    samples.add(new Sample(sample.toString(), comparable == null ? null : comparable.energyTce(),
                            comparable == null ? null : comparable.carbonTco2e()));
                }
            }
            return new Row(line, actual, samples, measure(line.energyTce(), actual.energyTce(), mean(samples, Sample::energyTce), forecastPeriod),
                    measure(line.carbonTco2e(), actual.carbonTco2e(), mean(samples, Sample::carbonTco2e), forecastPeriod));
        }).toList();
    }

    private Map<Long, Actual> actuals(long org, YearMonth month, Period accounting, Plan plan) {
        boolean confirmed = CONFIRMED.contains(accounting.status()) && accounting.calculationVersion() > 0;
        if (!confirmed) return plan.lines().stream().collect(Collectors.toMap(l -> l.unit().id(), l -> new Actual(null, null, 0, 0, 0)));
        var fuels = plan.lines().stream().flatMap(l -> l.meters().stream()).collect(Collectors.toMap(Meter::id, Meter::fuel));
        var usage = readings.summarize(org, new AnalysisSupport.Range(month, month), fuels);
        var emissions = jdbc.query("""
                select device_id,sum(emission) from accounting_line where org_id=? and period_id=? and calc_version=? group by device_id
                """, (rs, i) -> new Carbon(rs.getLong(1), rs.getBigDecimal(2)), org, accounting.id(), accounting.calculationVersion())
                .stream().collect(Collectors.toMap(Carbon::deviceId, Carbon::total));
        return plan.lines().stream().collect(Collectors.toMap(l -> l.unit().id(), l -> sum(month, l, usage, emissions)));
    }

    private static Actual sum(YearMonth month, Line line, Map<ScopedEnergyReadings.MeterMonth, ScopedEnergyReadings.ReadingTotal> usage,
                              Map<Long, BigDecimal> emissions) {
        BigDecimal energy = BigDecimal.ZERO, carbon = BigDecimal.ZERO;
        int missingEnergy = 0, missingCarbon = 0, excluded = 0;
        for (var meter : line.meters()) {
            var reading = usage.get(new ScopedEnergyReadings.MeterMonth(meter.id(), month));
            if (reading == null || reading.included() == 0) missingEnergy++;
            if (reading != null) {
                energy = energy.add(reading.tce());
                excluded += reading.excluded();
            }
            BigDecimal emission = emissions.get(meter.id());
            if (emission == null) missingCarbon++;
            else carbon = carbon.add(emission);
        }
        return new Actual(missingEnergy == 0 && excluded == 0 ? energy : null,
                missingCarbon == 0 ? carbon : null, missingEnergy, missingCarbon, excluded);
    }

    private Period getPeriod(long org, String period) {
        return jdbc.query("select id,status,calc_version from accounting_period where org_id=? and period=?",
                (rs, i) -> new Period(rs.getLong(1), rs.getString(2), rs.getInt(3)), org, period).stream()
                .findFirst().orElse(new Period(null, "missing", 0));
    }

    private static boolean sameScope(Plan plan, Line subject) {
        return plan.lines().stream().filter(line -> line.unit().id() == subject.unit().id())
                .anyMatch(line -> meterKeys(line).equals(meterKeys(subject)));
    }

    private static List<MeterKey> meterKeys(Line l) {
        return l.meters().stream().map(m -> new MeterKey(m.id(), m.fuel())).toList();
    }

    private static BigDecimal mean(List<Sample> samples, Function<Sample, BigDecimal> column) {
        var values = samples.stream().map(column).filter(java.util.Objects::nonNull).toList();
        return values.size() == 3 ? values.stream().reduce(BigDecimal.ZERO, BigDecimal::add)
                .divide(BigDecimal.valueOf(3), 4, RoundingMode.HALF_UP) : null;
    }

    private static Measure measure(BigDecimal budget, BigDecimal actual, BigDecimal forecast, boolean forecastPeriod) {
        BigDecimal compared = actual == null ? forecast : actual;
        if (budget == null) return new Measure(null, actual, forecast, null, "missing_budget");
        if (compared == null) return new Measure(budget, actual, forecast, null, forecastPeriod ? "insufficient" : "pending_actual");
        BigDecimal difference = compared.subtract(budget);
        return new Measure(budget, actual, forecast, difference,
                difference.signum() <= 0 ? "within" : actual == null ? "forecast_over" : "actual_over");
    }
}
