package com.carbonbal.product;

import com.carbonbal.auth.CurrentUser;
import com.carbonbal.common.ApiResponse;
import com.carbonbal.common.Csv;
import com.carbonbal.file.FileService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;

@RestController
@RequestMapping("/api")
public class SupplierActivityController {
    private static final String ACTIVITY = "/suppliers/activities";
    private static final String ANALYSIS = "/analysis/supply-chain/activities";
    private final SupplierActivityService activities;
    private final SupplierActivityCsv csv;
    private final FileService files;

    public SupplierActivityController(SupplierActivityService activities, SupplierActivityCsv csv, FileService files) {
        this.activities = activities;
        this.csv = csv;
        this.files = files;
    }

    @GetMapping(ACTIVITY)
    public ApiResponse list(@RequestParam(required = false) String period, @RequestParam(required = false) Long supplierId,
                            @RequestParam(required = false) String status) {
        return ApiResponse.ok(activities.list(period, supplierId, status, false));
    }

    @GetMapping(ANALYSIS)
    public ApiResponse analysis(@RequestParam(required = false) String period, @RequestParam(required = false) Long supplierId) {
        return ApiResponse.ok(activities.list(period, supplierId, null, true));
    }

    @GetMapping(ACTIVITY + "/template")
    public ResponseEntity<byte[]> template() {
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''supplier-activity.csv")
                .header(HttpHeaders.CONTENT_TYPE, "text/csv; charset=UTF-8").body(Csv.build(SupplierActivityCsv.HEADERS, List.of()));
    }

    @PostMapping(ACTIVITY + "/preview")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse preview(@RequestParam("file") MultipartFile file) {
        return ApiResponse.ok(csv.preview(CurrentUser.orgId(), file));
    }

    @PostMapping(ACTIVITY + "/import")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse importDrafts(@RequestParam("file") MultipartFile file) {
        return ApiResponse.ok(csv.commit(file));
    }

    @PostMapping(ACTIVITY)
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse create(@RequestBody SupplierActivityService.Edit edit) {
        return ApiResponse.ok(activities.write(null, edit));
    }

    @PutMapping(ACTIVITY + "/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse update(@PathVariable long id, @RequestBody SupplierActivityService.Edit edit) {
        return ApiResponse.ok(activities.write(id, edit));
    }

    @PostMapping(ACTIVITY + "/{id}/submit")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse submit(@PathVariable long id, @RequestBody SupplierActivityService.Revision input) {
        return ApiResponse.ok(activities.submit(id, input));
    }

    @PostMapping(ACTIVITY + "/{id}/review")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse review(@PathVariable long id, @RequestBody SupplierActivityService.Decision input) {
        return ApiResponse.ok(activities.review(id, input));
    }

    @PostMapping(ACTIVITY + "/{id}/attachments")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public ApiResponse upload(@PathVariable long id, @RequestParam int version, @RequestParam("file") MultipartFile file) {
        return ApiResponse.ok(activities.upload(id, version, file));
    }

    @GetMapping(ACTIVITY + "/{id}/attachments/{fileId}")
    public ResponseEntity<byte[]> download(@PathVariable long id, @PathVariable long fileId) {
        return attachment(id, fileId, false);
    }

    @GetMapping(ANALYSIS + "/{id}/attachments/{fileId}")
    public ResponseEntity<byte[]> analysisDownload(@PathVariable long id, @PathVariable long fileId) {
        return attachment(id, fileId, true);
    }

    @GetMapping(ACTIVITY + "/{id}/attachments/{fileId}/preview")
    public ResponseEntity<byte[]> preview(@PathVariable long id, @PathVariable long fileId) {
        return previewPdf(id, fileId, false);
    }

    @GetMapping(ANALYSIS + "/{id}/attachments/{fileId}/preview")
    public ResponseEntity<byte[]> analysisPreview(@PathVariable long id, @PathVariable long fileId) {
        return previewPdf(id, fileId, true);
    }

    private ResponseEntity<byte[]> previewPdf(long id, long fileId, boolean analysis) {
        byte[] data = attachment(id, fileId, analysis).getBody();
        if (data == null || data.length < 5 || !"%PDF-".equals(new String(data, 0, 5, StandardCharsets.US_ASCII))) {
            return ResponseEntity.status(415).build();
        }
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "inline")
                .header(HttpHeaders.CACHE_CONTROL, "private, no-store")
                .contentType(MediaType.APPLICATION_PDF).body(data);
    }

    private ResponseEntity<byte[]> attachment(long id, long fileId, boolean analysis) {
        var file = activities.attachment(id, fileId, analysis);
        String name = URLEncoder.encode(file.getName(), StandardCharsets.UTF_8).replace("+", "%20");
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + name)
                .header("X-Content-SHA256", file.getSha256())
                .contentType(MediaType.APPLICATION_OCTET_STREAM).body(files.bytes(fileId));
    }
}
