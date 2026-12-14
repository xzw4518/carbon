package com.carbonbal.analysis;

import com.carbonbal.common.ApiResponse;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class EnergyOperationsController {
    private final EnergyOperationsService service;

    public EnergyOperationsController(EnergyOperationsService service) {
        this.service = service;
    }

    @GetMapping("/analysis/energy-flow/stages")
    public ApiResponse stages(@RequestParam(required = false) String from, @RequestParam(required = false) String to) {
        return ApiResponse.ok(service.stages(from, to));
    }

    @PutMapping("/analysis/energy-flow/stages/{period}/{stage}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse saveStage(@PathVariable String period, @PathVariable String stage,
                                 @RequestBody EnergyOperationsService.StageEdit edit) {
        service.saveStage(period, stage, edit);
        return ApiResponse.ok(service.stages(period, period));
    }

    @GetMapping("/analysis/strategy/costs")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse costs(@RequestParam(required = false) String from, @RequestParam(required = false) String to) {
        return ApiResponse.ok(service.costs(from, to));
    }

    @PutMapping("/analysis/strategy/costs/{period}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse saveCost(@PathVariable String period, @RequestBody EnergyOperationsService.CostEdit edit) {
        service.saveCost(period, edit);
        return ApiResponse.ok(service.costs(period, period));
    }

    @GetMapping("/energy-budgets")
    public ApiResponse budgets(@RequestParam(required = false) String from, @RequestParam(required = false) String to) {
        return ApiResponse.ok(service.budgets(from, to));
    }

    @PutMapping("/energy-budgets/{period}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse saveBudget(@PathVariable String period, @RequestBody EnergyOperationsService.BudgetEdit edit) {
        service.saveBudget(period, edit);
        return ApiResponse.ok(service.budgets(period, period));
    }
}
