package com.carbonbal.analysis;

import com.carbonbal.common.EnergyMath;
import com.carbonbal.device.DeviceReading;
import com.carbonbal.device.DeviceReadingMapper;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.Map;

@Component
class ScopedEnergyReadings {
    private final DeviceReadingMapper readings;

    ScopedEnergyReadings(DeviceReadingMapper readings) {
        this.readings = readings;
    }

    record MeterMonth(long deviceId, YearMonth month) {}

    record ReadingTotal(BigDecimal tce, int included, int excluded) {
        private static final ReadingTotal EMPTY = new ReadingTotal(BigDecimal.ZERO, 0, 0);

        private ReadingTotal include(BigDecimal value) {
            return new ReadingTotal(tce.add(value), included + 1, excluded);
        }

        private ReadingTotal exclude() {
            return new ReadingTotal(tce, included, excluded + 1);
        }
    }

    Map<MeterMonth, ReadingTotal> summarize(long org, AnalysisSupport.Range range, Map<Long, String> meterFuels) {
        if (meterFuels.isEmpty()) return Map.of();
        Map<MeterMonth, ReadingTotal> totals = new HashMap<>();
        for (var reading : readings.selectList(AnalysisSupport.readingQuery(org, range)
                .in(DeviceReading::getDeviceId, meterFuels.keySet()))) {
            long deviceId = reading.getDeviceId();
            String fuel = meterFuels.get(deviceId);
            var key = new MeterMonth(deviceId, YearMonth.from(reading.getTs()));
            var total = totals.getOrDefault(key, ReadingTotal.EMPTY);
            boolean valid = EnergyMath.usable(reading, fuel);
            totals.put(key, valid ? total.include(EnergyMath.tce(reading, fuel)) : total.exclude());
        }
        return totals;
    }
}
