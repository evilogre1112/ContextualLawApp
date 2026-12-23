package com.example.Simple_logic.Controller;

import com.example.Simple_logic.Service.vanban.VanBanService;
import org.springframework.data.neo4j.core.Neo4jClient;

import jakarta.validation.Valid;

import org.springframework.data.domain.Pageable;


import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import com.example.Simple_logic.DAO.VanBanRepo;
import com.example.Simple_logic.DTO.ArticleRequest;
import com.example.Simple_logic.DTO.ArticleResponse;
import com.example.Simple_logic.DTO.CreateArticleRequest;
import com.example.Simple_logic.Entity.VanBan;
import com.example.Simple_logic.Mapper.ArticleMapper;



@RestController
@RequestMapping("/api/Article")
public class ArticleApi
{
    private final VanBanService vanBanService;
    private final VanBanRepo vanBanRepo;
    private final ArticleMapper articleMapper;
    private final Neo4jClient graph;
    
    public ArticleApi(
                    VanBanService vanBanService,
                    VanBanRepo vanBanRepo,
                    ArticleMapper articleMapper, Neo4jClient graph){
        this.graph = graph;
        this.vanBanService = vanBanService ;
        this.vanBanRepo = vanBanRepo;
        this.articleMapper = articleMapper;
    }

    @GetMapping("/{id}/entities")
    public ResponseEntity<?> getEntities(@PathVariable String id) {
        return ResponseEntity.ok(graph.query("""
            MATCH (c:`Thành phần`)-[:`Nhắc đến NER`]->(n:NER)
            WHERE c.id STARTS WITH $prefix
            WITH c, collect(DISTINCT {name: n.`Tên NER`, type: n.`Loại NER`}) AS entities
            RETURN c.id AS id, c.`Nội dung` AS content, entities
            """).bind(id + "/").to("prefix").fetch().all());
    }

    // Tạo văn bản, phân tích cấu trúc và cập nhật embedding thông qua service.
    @PostMapping
    public ResponseEntity<?> addArticle(@Valid @RequestBody CreateArticleRequest request ){

        return vanBanService.create(request);
    }

    // Lấy danh sách văn bản theo trang và ánh xạ sang DTO phản hồi.
    @GetMapping
    public ResponseEntity<?> getArticle(@Valid  @ModelAttribute ArticleRequest request){
        Pageable pageable = PageRequest.of(
            request.trang(),
            request.soLuong()
        );
        Page<VanBan> result = vanBanRepo.findAll(pageable);
        Page<ArticleResponse> vanBans = result.map(articleMapper::toResponse);
        return ResponseEntity.ok(vanBans);
    }

    
}
