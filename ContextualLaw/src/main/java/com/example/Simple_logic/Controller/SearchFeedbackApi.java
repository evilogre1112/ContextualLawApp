package com.example.Simple_logic.Controller;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.data.neo4j.core.Neo4jClient;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/search-feedback")
public class SearchFeedbackApi {
    private final Neo4jClient neo4j;

    public SearchFeedbackApi(Neo4jClient neo4j) {
        this.neo4j = neo4j;
    }

    public enum Target { PASSAGE }

    public record Lookup(@NotNull UUID browserId, @NotBlank @Size(max = 2000) String query) {}
    public record Vote(@NotNull UUID browserId, @NotBlank @Size(max = 2000) String query,
                       @NotNull Target type, @NotBlank @Size(max = 512) String targetId,
                       @Min(1) int position, @NotNull Boolean relevant) {}

    @PostMapping("/lookup")
    public Collection<Map<String, Object>> lookup(@Valid @RequestBody Lookup request) {
        return neo4j.query("""
                MATCH (f:SearchFeedback {browserId: $browserId, query: $query, type: 'PASSAGE'})-[:RATES]->(t:`Thành phần`)
                WHERE f.targetId = t.id
                RETURN f.type AS type, f.targetId AS targetId, f.relevant AS relevant
                """)
                .bind(request.browserId().toString()).to("browserId")
                .bind(request.query().strip()).to("query")
                .fetch().all();
    }

    @PutMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void save(@Valid @RequestBody Vote vote) {
        var result = neo4j.query("""
                MATCH (target:`Thành phần` {id: $targetId})
                MERGE (f:SearchFeedback {browserId: $browserId, query: $query,
                                         type: $type, targetId: $targetId})
                ON CREATE SET f.createdAt = datetime()
                SET f.relevant = $relevant, f.position = $position, f.updatedAt = datetime()
                MERGE (f)-[:RATES]->(target)
                RETURN f.relevant AS relevant
                """)
                .bindAll(Map.of("browserId", vote.browserId().toString(), "query", vote.query().strip(),
                        "type", vote.type().name(), "targetId", vote.targetId(),
                        "position", vote.position(), "relevant", vote.relevant()))
                .fetch().one();
        if (result.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy kết quả cần đánh giá");
        }
    }
}
