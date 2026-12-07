package com.carbonbal.analysis;

import com.carbonbal.common.ApiResponse;
import com.carbonbal.common.Csv;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/analysis")
public class EnergyBoundaryController {
    private static final String FLOW = "/energy-flow/monthly";
    private static final String BALANCE = "/energy-balance/monthly";
    private final EnergyBoundaryWorkflow workflow;

    public EnergyBoundaryController(EnergyBoundaryWorkflow workflow) {
        this.workflow = workflow;
    }

    @GetMapping({FLOW, BALANCE})
    public ApiResponse view(@RequestParam(required = false) String from, @RequestParam(required = false) String to) {
        return ApiResponse.ok(workflow.view(from, to));
    }

    @GetMapping({FLOW + "/{period}/history", BALANCE + "/{period}/history"})
    public ApiResponse history(@PathVariable String period) {
        return ApiResponse.ok(workflow.history(period));
    }

    @PutMapping(FLOW + "/{period}")
    @PreAuthorize("hasAnyRole('ADMIN', 'USER')")
    public ApiResponse save(@PathVariable String period, @RequestBody EnergyBoundaryWorkflow.Edit req) {
        workflow.save(period, req);
        return ApiResponse.ok(workflow.view(period, period));
    }

    @PostMapping(FLOW + "/{period}/submit")
    @PreAuthorize("hasAnyRole('ADMIN', 'USER')")
    public ApiResponse submit(@PathVariable String period, @RequestBody EnergyBoundaryWorkflow.Decision req) {
        workflow.submit(period, req);
        return ApiResponse.ok(workflow.view(period, period));
    }

    @PostMapping(FLOW + "/{period}/return")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse sendBack(@PathVariable String period, @RequestBody EnergyBoundaryWorkflow.Decision req) {
        workflow.sendBack(period, req);
        return ApiResponse.ok(workflow.view(period, period));
    }

    @PostMapping(FLOW + "/{period}/confirm")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse confirm(@PathVariable String period, @RequestBody EnergyBoundaryWorkflow.Decision req) {
        workflow.confirm(period, req);
        return ApiResponse.ok(workflow.view(period, period));
    }

    @GetMapping(FLOW + "/template")
    @PreAuthorize("hasAnyRole('ADMIN', 'USER')")
    public ResponseEntity<byte[]> template() {
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''energy-boundary.csv")
                .contentType(MediaType.parseMediaType("text/csv; charset=UTF-8"))
                .body(Csv.build(EnergyBoundaryCsv.HEADERS, List.of()));
    }

    @PostMapping(FLOW + "/import/preview")
    @PreAuthorize("hasAnyRole('ADMIN', 'USER')")
    public ApiResponse preview(@RequestParam("file") MultipartFile file) {
        return ApiResponse.ok(workflow.preview(file));
    }

    @PostMapping(FLOW + "/import")
    @PreAuthorize("hasAnyRole('ADMIN', 'USER')")
    public ApiResponse importDrafts(@RequestParam("file") MultipartFile file) {
        return ApiResponse.ok(workflow.importDrafts(file));
    }
}
