package com.carbonbal.analysis;

import com.carbonbal.common.ApiResponse;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/analysis/energy-intensity")
public class EnergyIntensityController {
    private final EnergyIntensityService service;

    public EnergyIntensityController(EnergyIntensityService service) {
        this.service = service;
    }

    @GetMapping
    public ApiResponse view(@RequestParam(required = false) String from, @RequestParam(required = false) String to) {
        return ApiResponse.ok(service.view(from, to));
    }

    @PutMapping("/{period}/value-added")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse saveValueAdded(@PathVariable String period, @RequestBody EnergyIntensityService.Edit request) {
        service.saveValueAdded(period, request);
        return ApiResponse.ok(service.view(period, period));
    }

    @PutMapping("/{period}/products/{productId}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse saveProduct(@PathVariable String period, @PathVariable long productId,
                                   @RequestBody EnergyIntensityService.Edit request) {
        service.saveProduct(period, productId, request);
        return ApiResponse.ok(service.view(period, period));
    }
}
