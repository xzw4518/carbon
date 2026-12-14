package com.carbonbal.analysis;

import com.carbonbal.common.ApiResponse;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class AnalysisController {
    private final AnalysisService service;
    private final EnergyBalanceService balance;

    public AnalysisController(AnalysisService service, EnergyBalanceService balance) {
        this.service = service;
        this.balance = balance;
    }

    @GetMapping("/overview")
    public ApiResponse overview(@RequestParam(required = false) Integer year) {
        return ApiResponse.ok(service.overview(year));
    }

    @GetMapping("/analysis/energy-consumption")
    public ApiResponse energyConsumption(@RequestParam(required = false) String from,
                                         @RequestParam(required = false) String to) {
        return ApiResponse.ok(service.energyConsumption(from, to));
    }

    @GetMapping("/analysis/carbon-emission")
    public ApiResponse carbonEmission(@RequestParam(required = false) String from,
                                      @RequestParam(required = false) String to) {
        return ApiResponse.ok(service.carbonEmission(from, to));
    }

    @GetMapping("/analysis/energy-efficiency")
    public ApiResponse energyEfficiency(@RequestParam(required = false) String from,
                                        @RequestParam(required = false) String to) {
        return ApiResponse.ok(service.energyEfficiency(from, to));
    }

    @GetMapping("/analysis/energy-flow")
    public ApiResponse energyFlow(@RequestParam(required = false) String from,
                                  @RequestParam(required = false) String to) {
        return ApiResponse.ok(service.energyFlow(from, to));
    }

    @GetMapping("/analysis/energy-balance")
    public ApiResponse energyBalance(@RequestParam(required = false) String from,
                                     @RequestParam(required = false) String to) {
        return ApiResponse.ok(balance.analyze(from, to));
    }

    @GetMapping("/analysis/strategy")
    public ApiResponse strategy(@RequestParam(required = false) String from,
                                @RequestParam(required = false) String to) {
        return ApiResponse.ok(service.strategy(from, to));
    }

    @GetMapping("/analysis/quota")
    public ApiResponse quota(@RequestParam(required = false) Integer year) {
        return ApiResponse.ok(service.quota(year));
    }

    @GetMapping("/analysis/footprint")
    public ApiResponse footprint(@RequestParam(required = false) Long productId,
                                 @RequestParam(required = false) Long footprintId,
                                 @RequestParam(required = false) String product,
                                 @RequestParam(required = false) Integer year) {
        return ApiResponse.ok(service.footprintAnalysis(productId, product, year, footprintId));
    }

    @GetMapping("/analysis/supply-chain")
    public ApiResponse supplyChain(@RequestParam(required = false) String supplier,
                                   @RequestParam(required = false) Integer year) {
        return ApiResponse.ok(service.supplyChainAnalysis(supplier, year));
    }
}
