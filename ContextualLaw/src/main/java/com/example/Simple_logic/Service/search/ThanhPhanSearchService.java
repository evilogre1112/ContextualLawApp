package com.example.Simple_logic.Service.search;

import java.util.List;
import java.util.Comparator;
import java.util.concurrent.CompletableFuture;
import java.util.stream.IntStream;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Value;

import com.example.Simple_logic.DTO.Point;
import com.example.Simple_logic.DTO.ThanhPhanFullResponse;
import com.example.Simple_logic.Entity.ThanhPhan;
import com.example.Simple_logic.Extension.Rranking;

@Service
public class ThanhPhanSearchService {
    private static final Logger log = LoggerFactory.getLogger(ThanhPhanSearchService.class);

    private final ThanhPhanQueryEmbeddingService queryEmbeddingService;
    private final ThanhPhanCandidateSearchService candidateSearchService;
    private final ThanhPhanSearchScoringService searchScoringService;
    private final RankingService rankingService;
    private final ThanhPhanSearchResultService searchResultService;
    private final Bm25Service bm25Service;
    private final QueryNormalizationService queryNormalizationService;
    private final RelevanceFilterService relevanceFilter;

    @Value("${LAW_SEARCH_RRF:true}")
    private boolean useRrf;

    public ThanhPhanSearchService(
            ThanhPhanQueryEmbeddingService queryEmbeddingService,
            ThanhPhanCandidateSearchService candidateSearchService,
            ThanhPhanSearchScoringService searchScoringService,
            RankingService rankingService,
            ThanhPhanSearchResultService searchResultService,
            Bm25Service bm25Service,
            QueryNormalizationService queryNormalizationService,
            RelevanceFilterService relevanceFilter) {
        this.queryEmbeddingService = queryEmbeddingService;
        this.candidateSearchService = candidateSearchService;
        this.searchScoringService = searchScoringService;
        this.rankingService = rankingService;
        this.searchResultService = searchResultService;
        this.bm25Service = bm25Service;
        this.queryNormalizationService = queryNormalizationService;
        this.relevanceFilter = relevanceFilter;
    }

    // Điều phối chuẩn hóa ngầm, tạo embedding, tìm ứng viên, chấm điểm, xếp hạng và dựng kết quả.
    public List<ThanhPhanFullResponse> search(String query, int k) {
        if (k <= 0 || query.isBlank()) return List.of();
        int poolSize = relevanceFilter.enabled() ? 8 : k;
        long start = System.nanoTime();
        String searchQuery = queryNormalizationService.normalizeForSearch(query);
        if (useRrf) return searchRrf(query, searchQuery, k);
        double[] embeddingTimKiem = queryEmbeddingService.createSearchEmbedding(searchQuery);
        long embedded = System.nanoTime();
        ThanhPhanCandidateSearchService.SearchContext context = candidateSearchService.findCandidates(searchQuery, embeddingTimKiem, poolSize);
        ThanhPhanSearchScoringService.ScoringResult scoringResult = searchScoringService.score(context, embeddingTimKiem);
        List<Point> rankingPoints = scoringResult.points();
        double[] bm25Scores = computeBranchBm25Scores(searchQuery, context, scoringResult);
        List<Integer> ranking = prioritizeIntersectionWithVectorFallback(
                rankingService.rankHybrid(rankingPoints, bm25Scores), context);

        var results = searchResultService.buildResults(poolSize, context, scoringResult, ranking);
        long ranked = System.nanoTime();
        try {
            return relevanceFilter.filter(query, results, k);
        } finally {
            long end = System.nanoTime();
            if (end - start >= TimeUnit.SECONDS.toNanos(1)) {
                log.info("Search timing: preprocessing={}ms retrieval={}ms filter={}ms candidates={}",
                        TimeUnit.NANOSECONDS.toMillis(embedded - start),
                        TimeUnit.NANOSECONDS.toMillis(ranked - embedded),
                        TimeUnit.NANOSECONDS.toMillis(end - ranked), results.size());
            }
        }
    }

    private List<ThanhPhanFullResponse> searchRrf(String query, String normalized, int k) {
        var lexical = CompletableFuture.supplyAsync(() -> candidateSearchService.lexicalCandidates(query));
        double[] vector = queryEmbeddingService.createSearchEmbedding(normalized);
        var results = retrieve(vector, lexical.join(), relevanceFilter.enabled() ? 20 : k, false);
        if (!relevanceFilter.enabled() || results.isEmpty()) return results;
        if (query.strip().length() >= 40) {
            var quoted = results.stream()
                    .filter(hit -> query.strip().equalsIgnoreCase(hit.thanhPhan().getNoi_dung().strip()))
                    .limit(k).toList();
            if (!quoted.isEmpty()) return quoted;
        }
        var decision = relevanceFilter.rank(query, results, k, true);
        boolean expanded = false;
        if (decision.hits().isEmpty() && !decision.terms().isBlank()) {
            var alternatives = java.util.Arrays.stream(decision.terms().split("[|]"))
                    .map(String::strip).filter(term -> !term.isEmpty() && term.length() <= 100)
                    .filter(term -> !bm25Service.tokenize(term).equals(bm25Service.tokenize(query)))
                    .distinct().limit(2).toList();
            if (!alternatives.isEmpty()) {
                var terms = candidateSearchService.expandTerms(alternatives);
                var vector2 = queryEmbeddingService.createSearchEmbedding(String.join(" ", alternatives));
                var more = retrieve(vector2, terms, 24, true);
                if (!more.isEmpty() && !ids(results).containsAll(ids(more))) {
                    expanded = true;
                    decision = relevanceFilter.rank(query, more, k, false);
                }
            }
        }
        log.info("RRF search: candidates={}, expansion={}, returned={}",
                results.size(), expanded, decision.hits().size());
        return decision.hits();
    }

    private static List<String> ids(List<ThanhPhanFullResponse> hits) {
        return hits.stream().map(hit -> hit.thanhPhan().getId()).toList();
    }

    private List<ThanhPhanFullResponse> retrieve(double[] vector, List<String> lexical, int limit, boolean expanded) {
        var context = candidateSearchService.findRrf(vector, lexical);
        var scoring = searchScoringService.score(context, vector);
        int size = context.candidates().size();
        double[] scores = new double[size];
        for (int i = 0; i < size; i++) scores[i] = 1.0 / (21 + i);
        var contextual = Rranking.rank(scoring.points());
        for (int i = 0; i < contextual.size(); i++) scores[contextual.get(i)] += 0.35 / (21 + i);
        var ranking = IntStream.range(0, size).boxed()
                .sorted(Comparator.comparingDouble((Integer i) -> scores[i]).reversed()).toList();
        if (!relevanceFilter.enabled()) return searchResultService.passages(limit, context, ranking);
        var indices = new java.util.HashMap<String, Integer>();
        for (int i = 0; i < size; i++) indices.put(context.candidates().get(i).getId(), i);
        var merged = new java.util.LinkedHashSet<Integer>();
        if (!expanded) ranking.stream().limit(12).forEach(merged::add);
        lexical.stream().limit(expanded ? 20 : 8).map(indices::get)
                .filter(java.util.Objects::nonNull).forEach(merged::add);
        merged.addAll(ranking);
        return searchResultService.passages(limit, context, List.copyOf(merged));
    }

    private double[] computeBranchBm25Scores(
        String query,
        ThanhPhanCandidateSearchService.SearchContext context,
        ThanhPhanSearchScoringService.ScoringResult scoringResult) 
    {
        List<ThanhPhan> candidates = context.candidates();
        List<Point> points = scoringResult.points();
        double[] scores = new double[candidates.size()];
        List<String> qTokens = bm25Service.tokenize(query);
        if (qTokens.isEmpty()) {
            return scores;
        }
        for (int i = 0; i < candidates.size(); i++) {
            ThanhPhan candidate = candidates.get(i);
            switch (Rranking.chooseBranch(points.get(i))) {
                case THIS -> scores[i] = bm25Service.score(qTokens, candidate.getId());
                case PARENT -> {
                    ThanhPhan parent = scoringResult.parents().get(candidate.getId());
                    scores[i] = parent != null ? bm25Service.score(qTokens, parent.getId()) : 0.0;
                }
                case CHILD -> {
                    List<String> childIds = context.descendants().get(candidate.getId());
                    if (childIds != null) {
                        double maxChild = 0.0;
                        for (String childId : childIds) {
                            maxChild = Math.max(maxChild, bm25Service.score(qTokens, childId));
                        }
                        scores[i] = maxChild;
                    }
                }
                case NONE -> scores[i] = 0.0;
            }
        }
        return scores;
    }

    private List<Integer> prioritizeIntersectionWithVectorFallback(
            List<Integer> hybridRanking,
            ThanhPhanCandidateSearchService.SearchContext context) {
        if (hybridRanking.isEmpty() || context.intersectionIds().isEmpty()) {
            return hybridRanking;
        }
        java.util.List<Integer> intersectionRanked = new java.util.ArrayList<>();
        java.util.List<Integer> fallbackRanked = new java.util.ArrayList<>();
        for (int idx : hybridRanking) {
            String id = context.candidates().get(idx).getId();
            if (context.intersectionIds().contains(id)) {
                intersectionRanked.add(idx);
            } else {
                fallbackRanked.add(idx);
            }
        }
        java.util.List<Integer> ordered = new java.util.ArrayList<>(hybridRanking.size());
        int leadIntersection = Math.min(5, intersectionRanked.size());
        ordered.addAll(intersectionRanked.subList(0, leadIntersection));
        int leadFallback = Math.min(3, fallbackRanked.size());
        ordered.addAll(fallbackRanked.subList(0, leadFallback));
        ordered.addAll(intersectionRanked.subList(leadIntersection, intersectionRanked.size()));
        ordered.addAll(fallbackRanked.subList(leadFallback, fallbackRanked.size()));
        return ordered;
    }
}
