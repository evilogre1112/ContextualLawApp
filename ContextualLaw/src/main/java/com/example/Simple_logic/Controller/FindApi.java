package com.example.Simple_logic.Controller;


import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.Simple_logic.DTO.ThanhPhanFullResponse;
import com.example.Simple_logic.Service.search.ThanhPhanSearchService;
import com.example.Simple_logic.Service.search.SearchIndexSyncService;

@RestController 
@RequestMapping ("/api/Find")
public class FindApi {
    private final ThanhPhanSearchService thanhPhanService;
    
    private final SearchIndexSyncService index;
    public FindApi(ThanhPhanSearchService thanhPhanService, SearchIndexSyncService index) {
        this.index = index;
        this.thanhPhanService = thanhPhanService;
    }

   // Tìm các thành phần pháp lý liên quan đến truy vấn và giới hạn số kết quả.
   @GetMapping
    public ResponseEntity<List<ThanhPhanFullResponse>> find(
            @RequestParam String q,
            @RequestParam(defaultValue = "5") int k) {

        if (!index.isReady()) {
            return ResponseEntity.status(503).header("Retry-After", "10").build();
        }
        return ResponseEntity.ok(thanhPhanService.search(q, k));
    }
    
}
