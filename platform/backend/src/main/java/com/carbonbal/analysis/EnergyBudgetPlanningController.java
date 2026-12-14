package com.carbonbal.analysis;

import com.carbonbal.common.ApiResponse;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/energy-budgets")
public class EnergyBudgetPlanningController {
    private final EnergyBudgetForecast forecast;
    private final EnergyBudgetAdjustments adjustments;
    private final EnergyBudgetScopeExecution scope;
    private final EnergyBudgetDecomposition decomposition;

    public EnergyBudgetPlanningController(EnergyBudgetForecast forecast, EnergyBudgetAdjustments adjustments,
                                          EnergyBudgetScopeExecution scope, EnergyBudgetDecomposition decomposition) {
        this.forecast = forecast;
        this.adjustments = adjustments;
        this.scope = scope;
        this.decomposition = decomposition;
    }

    @GetMapping("/forecast")
    public ApiResponse forecast() {
        return ApiResponse.ok(forecast.view());
    }

    @GetMapping("/decomposition")
    public ApiResponse decomposition(@RequestParam(required = false) String period) {
        return ApiResponse.ok(scope.view(period));
    }

    @PostMapping("/decomposition/departments")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse register(@RequestBody EnergyBudgetDecomposition.Department source) {
        return ApiResponse.ok(decomposition.register(source));
    }

    @GetMapping("/adjustments")
    public ApiResponse adjustments(@RequestParam(required = false) String from, @RequestParam(required = false) String to) {
        return ApiResponse.ok(adjustments.list(from, to));
    }

    @PostMapping("/adjustments/months/{period}")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse apply(@PathVariable String period, @RequestBody EnergyBudgetAdjustments.Application input) {
        return ApiResponse.ok(adjustments.apply(period, input));
    }

    @PostMapping("/adjustments/{id}/decision")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse decide(@PathVariable long id, @RequestBody EnergyBudgetAdjustments.Decision input) {
        return ApiResponse.ok(adjustments.decide(id, input));
    }
}
