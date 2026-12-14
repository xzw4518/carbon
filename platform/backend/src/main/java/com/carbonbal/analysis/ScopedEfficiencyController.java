package com.carbonbal.analysis;

import com.carbonbal.common.ApiResponse;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/analysis")
public class ScopedEfficiencyController {
    private final ScopedEfficiencyService efficiency;
    private final EfficiencyOptimizationService optimization;

    public ScopedEfficiencyController(ScopedEfficiencyService efficiency, EfficiencyOptimizationService optimization) {
        this.efficiency = efficiency;
        this.optimization = optimization;
    }

    @GetMapping("/energy-efficiency/scoped")
    public ApiResponse benchmarks(@RequestParam(required = false) String from, @RequestParam(required = false) String to) {
        return ApiResponse.ok(efficiency.view(from, to));
    }

    @PutMapping("/energy-efficiency/scoped")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse save(@RequestBody ScopedEfficiencyService.Edit edit) {
        return ApiResponse.ok(efficiency.save(edit));
    }

    @GetMapping("/energy-balance/optimization")
    public ApiResponse optimization(@RequestParam(required = false) String from, @RequestParam(required = false) String to) {
        return ApiResponse.ok(optimization.view(from, to));
    }

    @GetMapping("/strategy/scoped")
    public ApiResponse scopedStrategies(@RequestParam(required = false) String from, @RequestParam(required = false) String to) {
        return ApiResponse.ok(optimization.strategies(from, to));
    }

    @GetMapping("/energy-balance/optimization/{id}/strategy-cost")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse strategyCost(@PathVariable long id) {
        return ApiResponse.ok(optimization.strategyCost(id));
    }

    @PostMapping("/energy-balance/optimization")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse submit(@RequestBody EfficiencyOptimizationService.Submit input) {
        return ApiResponse.ok(optimization.submit(input));
    }

    @PostMapping("/energy-balance/optimization/{id}/decision")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse decide(@PathVariable long id, @RequestBody EfficiencyOptimizationService.Decision input) {
        return ApiResponse.ok(optimization.decide(id, input));
    }

    @PostMapping("/energy-balance/optimization/{id}/execution")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse record(@PathVariable long id, @RequestBody EfficiencyOptimizationService.Execution input) {
        return ApiResponse.ok(optimization.record(id, input));
    }
}
