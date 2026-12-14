package com.carbonbal.footprint;

import com.carbonbal.common.ApiResponse;
import com.carbonbal.common.Csv;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/footprints")
public class GreenFootprintController {
    private final GreenEvidenceService evidence;
    private final GreenFootprintTrial trial;

    public GreenFootprintController(GreenEvidenceService evidence, GreenFootprintTrial trial) {
        this.evidence = evidence;
        this.trial = trial;
    }

    @GetMapping("/green-evidences")
    public ApiResponse list(@RequestParam(required = false) String period) {
        return ApiResponse.ok(evidence.list(period));
    }

    @GetMapping("/green-evidences/template")
    public ResponseEntity<byte[]> template() {
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''green-electricity-evidence.csv")
                .header(HttpHeaders.CONTENT_TYPE, "text/csv; charset=UTF-8")
                .body(Csv.build(GreenEvidenceService.HEADERS, List.of()));
    }

    @PostMapping("/green-evidences/preview")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse preview(@RequestParam MultipartFile file) {
        return ApiResponse.ok(evidence.preview(file));
    }

    @PostMapping("/green-evidences/import")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse importEvidence(@RequestParam MultipartFile file) {
        return ApiResponse.ok(evidence.commit(file));
    }

    @PostMapping("/green-evidences/{id}/review")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse review(@PathVariable long id, @RequestBody GreenEvidenceService.Review input) {
        return ApiResponse.ok(evidence.review(id, input));
    }

    @GetMapping("/{id}/green-trial")
    public ApiResponse view(@PathVariable long id, @RequestParam(required = false) String period) {
        return ApiResponse.ok(trial.view(id, period));
    }

    @PutMapping("/{id}/green-trial")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse save(@PathVariable long id, @RequestBody GreenFootprintTrial.Edit input) {
        return ApiResponse.ok(trial.save(id, input));
    }

    @PostMapping("/{id}/green-trial/cancel")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse cancel(@PathVariable long id, @RequestBody GreenFootprintTrial.Cancel input) {
        return ApiResponse.ok(trial.cancel(id, input));
    }
}
