package com.carbonbal.analysis;

import com.carbonbal.auth.CurrentUser;
import com.carbonbal.auth.PageAccess;
import com.carbonbal.common.EnergyMath;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class ScopedEnergyStrategy {
    private final EnergyOperationsService operations;

    public ScopedEnergyStrategy(EnergyOperationsService operations) {
        this.operations = operations;
    }

    public record Basis(String action, String leadingFuel) {}
    public record FuelCost(String fuel, BigDecimal tce, BigDecimal allocatedTce, BigDecimal estimatedActivity, String unit,
                           EnergyOperationsService.CostFact tariff, BigDecimal estimatedYuan) {}
    public record Cost(String period, List<FuelCost> fuels, BigDecimal estimatedYuan, List<String> missingTariffs) {}
    public record Suggestion(ScopedEfficiencyService.Comparison comparison, Basis strategy, Cost cost, Long taskId, String taskState) {}
    public record View(boolean canSubmit, boolean canSeeCost, List<Suggestion> suggestions) {}

    record TariffKey(String period, String fuel) {}

    Map<TariffKey, EnergyOperationsService.CostFact> tariffs(long org, String from, String to) {
        return operations.costFacts(org, from, to).stream()
                .collect(Collectors.toMap(c -> new TariffKey(c.period(), c.fuel()), Function.identity()));
    }

    Basis basis(ScopedEfficiencyService.Comparison comparison) {
        String leading = comparison.fuels().stream().max(Comparator.comparing(ScopedEfficiencyService.FuelUse::tce))
                .map(ScopedEfficiencyService.FuelUse::fuel).orElse("");
        boolean process = "process".equals(comparison.benchmark().kind());
        String action;
        if (AnalysisSupport.ELECTRICITY.equals(leading)) {
            action = process ? "按班次核对工序负荷、待机电耗和有效产出，选择一项改进后复测单耗。"
                    : "核对设备空载、低负荷时段与实际产出，确认参数或维保调整方案后复测单耗。";
        } else {
            action = process ? "按工序核对主要能源的计量边界、生产节拍和停机损耗，选择一项改进后复测单耗。"
                    : "核对设备的主要能源供给、实际负荷和维护记录，实施经审批的改进方案后复测单耗。";
        }
        return new Basis(action, leading);
    }

    Cost cost(ScopedEfficiencyService.Comparison comparison, Map<TariffKey, EnergyOperationsService.CostFact> tariffs) {
        String period = comparison.benchmark().period();
        var allocations = comparison.fuels().stream().filter(f -> f.tce().signum() > 0).map(f -> {
            var tariff = tariffs.get(new TariffKey(period, f.fuel()));
            BigDecimal allocated = comparison.savingTce().multiply(f.tce())
                    .divide(comparison.energyTce(), 8, RoundingMode.HALF_UP);
            BigDecimal activity = allocated.divide(EnergyMath.tce(f.fuel(), BigDecimal.ONE), 8, RoundingMode.HALF_UP);
            BigDecimal amount = tariff == null || tariff.priceYuan() == null ? null
                    : activity.multiply(tariff.priceYuan()).setScale(2, RoundingMode.HALF_UP);
            return new FuelCost(f.fuel(), f.tce(), allocated, activity, EnergyMath.unit(f.fuel()), tariff, amount);
        }).toList();
        var missing = allocations.stream().filter(a -> a.estimatedYuan() == null).map(FuelCost::fuel).toList();
        BigDecimal estimate = missing.isEmpty() && !allocations.isEmpty()
                ? allocations.stream().map(FuelCost::estimatedYuan).reduce(BigDecimal.ZERO, BigDecimal::add) : null;
        if (!missing.isEmpty()) {
            allocations = allocations.stream().map(a -> new FuelCost(a.fuel(), a.tce(), a.allocatedTce(),
                    a.estimatedActivity(), a.unit(), a.tariff(), null)).toList();
        }
        return new Cost(period, allocations, estimate, missing);
    }

    static boolean canSeeCost() {
        return "admin".equals(CurrentUser.role()) && PageAccess.allows("analysis.strategy");
    }
}
