package com.carbonbal.analysis;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.carbonbal.analysis.AnalysisDtos.Balance;
import com.carbonbal.analysis.AnalysisDtos.EnergyBalance;
import com.carbonbal.analysis.AnalysisDtos.EnergyFuel;
import com.carbonbal.analysis.AnalysisDtos.EnergyMonth;
import com.carbonbal.analysis.AnalysisDtos.EnergySuggestion;
import com.carbonbal.analysis.AnalysisSupport.Range;
import com.carbonbal.auth.CurrentUser;
import com.carbonbal.common.EnergyMath;
import com.carbonbal.device.Device;
import com.carbonbal.device.DeviceMapper;
import com.carbonbal.device.DeviceReading;
import com.carbonbal.device.DeviceReadingMapper;
import com.carbonbal.output.EnergyOutputMath;
import com.carbonbal.output.EnergyOutputMath.MonthlyOutput;
import com.carbonbal.output.ProductionValue;
import com.carbonbal.output.ProductionValueMapper;
import com.carbonbal.output.TotalValue;
import com.carbonbal.output.TotalValueMapper;
import com.carbonbal.product.Product;
import com.carbonbal.product.ProductMapper;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

import static com.carbonbal.analysis.AnalysisSupport.*;

@Service
public class EnergyBalanceService {
    private final DeviceMapper devices;
    private final DeviceReadingMapper readings;
    private final ProductionValueMapper production;
    private final TotalValueMapper totals;
    private final ProductMapper products;
    private final EnergyBoundaryService boundary;
    private final EnergyBalanceDemo demo;

    public EnergyBalanceService(DeviceMapper devices, DeviceReadingMapper readings,
                                ProductionValueMapper production, TotalValueMapper totals, ProductMapper products,
                                EnergyBoundaryService boundary, ObjectProvider<EnergyBalanceDemo> demo) {
        this.devices = devices;
        this.readings = readings;
        this.production = production;
        this.totals = totals;
        this.products = products;
        this.boundary = boundary;
        this.demo = demo.getIfAvailable();
    }

    @Transactional(readOnly = true)
    public EnergyBalance analyze(String from, String to) {
        Range range = AnalysisSupport.range(from, to, YearMonth.now().minusMonths(1));
        long orgId = CurrentUser.orgId();
        Map<Long, Device> deviceById = devices.selectList(Wrappers.<Device>lambdaQuery().eq(Device::getOrgId, orgId))
                .stream().collect(Collectors.toMap(Device::getId, d -> d));
        Map<String, FuelTotal> allFuels = new TreeMap<>();
        Map<YearMonth, Map<String, FuelTotal>> fuelByMonth = new HashMap<>();
        for (DeviceReading r : readings.selectList(readingQuery(orgId, range))) {
            Device device = deviceById.get(r.getDeviceId());
            String fuel = device == null || device.getEnergyType() == null || device.getEnergyType().isBlank()
                    ? "未登记能源品种" : device.getEnergyType();
            Map<String, FuelTotal> month = fuelByMonth.computeIfAbsent(YearMonth.from(r.getTs()), k -> new TreeMap<>());
            BigDecimal activity = NORMAL_READING.equals(r.getStatus()) && EnergyMath.supported(fuel)
                    ? EnergyMath.activity(r) : null;
            BigDecimal tce = activity == null ? null : EnergyMath.tce(fuel, activity);
            month.computeIfAbsent(fuel, k -> new FuelTotal()).add(activity, tce);
            allFuels.computeIfAbsent(fuel, k -> new FuelTotal()).add(activity, tce);
        }

        Map<String, List<ProductionValue>> productsByMonth = production.selectList(Wrappers.<ProductionValue>lambdaQuery()
                        .eq(ProductionValue::getOrgId, orgId).eq(ProductionValue::getDisabled, 0)
                        .between(ProductionValue::getPeriod, range.from().toString(), range.to().toString()))
                .stream().collect(Collectors.groupingBy(ProductionValue::getPeriod));
        Map<String, List<TotalValue>> totalsByMonth = totals.selectList(Wrappers.<TotalValue>lambdaQuery()
                        .eq(TotalValue::getOrgId, orgId).eq(TotalValue::getDisabled, 0)
                        .between(TotalValue::getPeriod, range.from().toString(), range.to().toString()))
                .stream().collect(Collectors.groupingBy(TotalValue::getPeriod));
        Map<Long, Product> productById = products.selectList(Wrappers.<Product>lambdaQuery()
                        .eq(Product::getOrgId, orgId).eq(Product::getDisabled, 0))
                .stream().collect(Collectors.toMap(Product::getId, p -> p));

        BigDecimal allTce = meteredTce(allFuels);
        List<EnergyMonth> months = new ArrayList<>();
        List<EnergySuggestion> estimates = new ArrayList<>();
        for (YearMonth month : range.months()) {
            String period = month.toString();
            Map<String, FuelTotal> fuels = fuelByMonth.getOrDefault(month, Map.of());
            List<ProductionValue> productRows = productsByMonth.getOrDefault(period, List.of());
            MonthlyOutput output = EnergyOutputMath.output(productRows, totalsByMonth.getOrDefault(period, List.of()));
            BigDecimal monthTce = meteredTce(fuels);
            months.add(new EnergyMonth(period, monthTce, output.value(), output.status(),
                    EnergyOutputMath.intensity(monthTce, output.value()), fuelRows(fuels, monthTce)));
            if (monthTce != null && "product".equals(output.status()) && exclusions(fuels) == 0
                    && month.isBefore(YearMonth.now())) {
                productRows.forEach(row -> addBenchmark(estimates, row, productById.get(row.getProductId()),
                        monthTce, output.value()));
            }
        }

        List<EnergySuggestion> suggestions = new ArrayList<>();
        Balance balance = boundary.balance(orgId, range, suggestions);
        addChecks(suggestions, balance, months, allFuels);
        estimates.sort(Comparator.comparing(EnergySuggestion::savingTce).reversed()
                .thenComparing(EnergySuggestion::title).thenComparing(EnergySuggestion::period));
        suggestions.addAll(estimates);
        addStructureSuggestions(suggestions, range, allFuels, allTce, fuelByMonth);
        BigDecimal totalOutput = months.stream().anyMatch(m -> m.tce() == null || m.outputWan() == null) ? null
                : months.stream().map(EnergyMonth::outputWan).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new EnergyBalance(range.from().toString(), range.to().toString(), allTce,
                EnergyOutputMath.intensity(allTce, totalOutput), balance, months, fuelRows(allFuels, allTce), suggestions,
                demo == null ? List.of() : demo.scenarios(orgId));
    }

    private static void addChecks(List<EnergySuggestion> rows, Balance balance, List<EnergyMonth> months,
                                  Map<String, FuelTotal> fuels) {
        if ("data_required".equals(balance.status())) {
            rows.add(new EnergySuggestion("data", "补齐能量平衡计量", null, null, null, null, null,
                    "所选区间缺少完整的同边界输入、终端利用或损失数据。",
                    "确认边界及测点对应关系，补齐同周期的计量分项。", "flow"));
        }
        addCheck(rows, "补核能源读数", months.stream().filter(m -> m.tce() == null).count(), "个月",
                "所选区间有月份缺少可折标的正常读数。", "核对设备状态、读数及能源品种。", "readings");
        addCheck(rows, "核查未计入读数", exclusions(fuels), "条",
                "异常、未知、设备归属缺失或能源品种无折标系数的读数已排除。",
                "核对读数状态和能源品种，确认后再补正。", "readings");
        addCheck(rows, "核查产值与金额单位", months.stream().filter(m -> m.outputWan() == null).count(), "个月",
                "缺少正值产值，或计入产值的金额单位未确认统一为万元。",
                "按月核对产品产值与生产总值，检查金额单位。", "output");
    }

    private static void addCheck(List<EnergySuggestion> rows, String title, long count, String unit,
                                 String basis, String action, String reference) {
        if (count > 0) rows.add(new EnergySuggestion("data", title, null, BigDecimal.valueOf(count),
                null, unit, null, basis, action, reference));
    }

    private static void addBenchmark(List<EnergySuggestion> rows, ProductionValue row, Product product,
                                     BigDecimal tce, BigDecimal outputWan) {
        if (product == null || !positive(product.getL3()) || !positive(row.getQty()) || !positive(row.getOutputValue())
                || row.getQtyUnit() == null || !row.getQtyUnit().equals(product.getUnit())) return;
        BigDecimal share = row.getOutputValue().divide(outputWan, 6, RoundingMode.HALF_UP);
        BigDecimal allocated = tce.multiply(share).setScale(4, RoundingMode.HALF_UP);
        BigDecimal actual = EnergyOutputMath.intensity(allocated, row.getQty());
        if (actual.compareTo(product.getL3()) <= 0) return;
        BigDecimal saving = allocated.subtract(product.getL3().multiply(row.getQty()));
        if (saving.signum() <= 0) return;
        rows.add(new EnergySuggestion("benchmark", row.getProductName() + "单耗高于3级阈值",
                row.getPeriod(), actual, product.getL3(), "tce/" + row.getQtyUnit(), saving,
                "沿用能效对标的按产值分摊口径，以本产品已维护的3级单耗阈值估算。",
                "核对产品产量和分摊依据，评估维持同期产量时的改进空间。", "benchmark"));
    }

    private static void addStructureSuggestions(List<EnergySuggestion> rows, Range range, Map<String, FuelTotal> fuels,
                                                BigDecimal total, Map<YearMonth, Map<String, FuelTotal>> fuelByMonth) {
        FuelTotal electricity = fuels.get(ELECTRICITY);
        if (positive(total) && electricity != null && electricity.included > 0) {
            BigDecimal share = EnergyMath.ratio(electricity.tce, total);
            if (share.compareTo(ELECTRICITY_SHARE_LIMIT) > 0) {
                rows.add(new EnergySuggestion("structure", "外购电力占比较高", null, share, null, "%", null,
                        "沿用现有策略的电力占比 " + ELECTRICITY_SHARE_LIMIT + "% 触发线。",
                        "查看主要用电设备及用电时段，结合实际负荷评估调度空间。", "strategy"));
            }
        }
        YearMonth latest = range.to();
        YearMonth previous = latest.minusMonths(1);
        if (previous.isBefore(range.from()) || !latest.isBefore(YearMonth.now())) return;
        Map<String, FuelTotal> before = fuelByMonth.getOrDefault(previous, Map.of());
        fuelByMonth.getOrDefault(latest, Map.of()).forEach((name, current) -> {
            FuelTotal baseline = before.get(name);
            if (baseline == null || baseline.included == 0 || current.included == 0
                    || baseline.excluded > 0 || current.excluded > 0 || !positive(baseline.tce)) return;
            BigDecimal increase = current.tce.subtract(baseline.tce);
            BigDecimal percent = increase.movePointRight(2).divide(baseline.tce, 2, RoundingMode.HALF_UP);
            if (increase.compareTo(MONTHLY_CHANGE_MIN_TCE) > 0 && percent.compareTo(MONTHLY_CHANGE_LIMIT) > 0) {
                rows.add(new EnergySuggestion("structure", name + "消耗环比上升", latest.toString(), current.tce,
                        null, "tce", null, "上月 " + baseline.tce + " tce，本月增加 " + increase + " tce（" + percent + "%）。",
                        "结合生产变化核查相关设备，排查泄漏或效率下降。", "energy"));
            }
        });
    }

    private static BigDecimal meteredTce(Map<String, FuelTotal> fuels) {
        return fuels.values().stream().filter(f -> f.included > 0).map(f -> f.tce).reduce(BigDecimal::add).orElse(null);
    }

    private static int exclusions(Map<String, FuelTotal> fuels) {
        return fuels.values().stream().mapToInt(f -> f.excluded).sum();
    }

    private static List<EnergyFuel> fuelRows(Map<String, FuelTotal> fuels, BigDecimal total) {
        return fuels.entrySet().stream().map(row -> {
            FuelTotal f = row.getValue();
            BigDecimal tce = f.included == 0 ? null : f.tce;
            return new EnergyFuel(row.getKey(), EnergyMath.unit(row.getKey()), tce == null ? null : f.activity,
                    tce, tce == null || !positive(total) ? null : EnergyMath.ratio(tce, total), f.included, f.excluded);
        }).sorted(Comparator.comparing(EnergyFuel::tce, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(EnergyFuel::name)).toList();
    }

    private static boolean positive(BigDecimal value) {
        return value != null && value.signum() > 0;
    }

    private static final class FuelTotal {
        BigDecimal activity = BigDecimal.ZERO;
        BigDecimal tce = BigDecimal.ZERO;
        int included;
        int excluded;

        void add(BigDecimal activity, BigDecimal tce) {
            if (tce == null) {
                excluded++;
                return;
            }
            this.activity = this.activity.add(activity);
            this.tce = this.tce.add(tce);
            included++;
        }
    }
}
