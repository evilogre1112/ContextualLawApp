package com.example.Simple_logic.Service.search;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;

import com.example.Simple_logic.DAO.ThanhPhanRepo;
import com.example.Simple_logic.Config.SearchConfig;
import com.example.Simple_logic.Entity.ThanhPhan;
import com.example.Simple_logic.Extension.Vvec;
import com.example.Simple_logic.Service.thanhphan.CayThanhPhanCache;

@Service
public class ThanhPhanCandidateSearchService {

    private static final int VECTOR_FALLBACK_GUARANTEE = 3;

    private final ThanhPhanRepo thanhPhanRepo;
    private final CayThanhPhanCache cayThanhPhanCache;
    private final Bm25Service bm25Service;

    public ThanhPhanCandidateSearchService(
            ThanhPhanRepo thanhPhanRepo,
            CayThanhPhanCache cayThanhPhanCache,
            Bm25Service bm25Service) {
        this.thanhPhanRepo = thanhPhanRepo;
        this.cayThanhPhanCache = cayThanhPhanCache;
        this.bm25Service = bm25Service;
    }

    public SearchContext findCandidates(String searchQuery, double[] embeddingTimKiem, int k) {
        int soUngVien = Math.max(
                k * SearchConfig.CANDIDATE_MULTIPLIER,
                SearchConfig.MIN_CANDIDATE_COUNT);
        List<String> vectorIds =
                thanhPhanRepo.findCandidateIdsByEmbeddingGoc(
                        embeddingTimKiem,
                        soUngVien,
                        SearchConfig.VECTOR_SIMILARITY_THRESHOLD);

        List<String> bm25Tokens = bm25Service.tokenize(searchQuery);
        List<String> bm25Ids = bm25Tokens.isEmpty()
                ? List.of()
                : bm25Service.topK(bm25Tokens, soUngVien).stream()
                        .map(Map.Entry::getKey)
                        .toList();

        Set<String> bm25Set = new HashSet<>(bm25Ids);
        Set<String> intersectionIds = new LinkedHashSet<>();
        for (String id : vectorIds) {
            if (bm25Set.contains(id)) {
                intersectionIds.add(id);
            }
        }

        int targetCandidates = Math.max(k * 3, 24);
        Set<String> mergedIds = new LinkedHashSet<>(intersectionIds);
        int guaranteed = Math.min(VECTOR_FALLBACK_GUARANTEE, vectorIds.size());
        for (int i = 0; i < guaranteed; i++) {
            mergedIds.add(vectorIds.get(i));
        }
        for (String id : vectorIds) {
            if (mergedIds.size() >= targetCandidates) {
                break;
            }
            mergedIds.add(id);
        }

        return loadCandidates(new ArrayList<>(mergedIds), intersectionIds);
    }

    public List<String> lexicalCandidates(String query) {
        var terms = bm25Service.tokenize(query);
        return bm25Service.topK(terms, SearchConfig.MIN_CANDIDATE_COUNT)
                .stream().map(Map.Entry::getKey).toList();
    }

    public List<String> expandTerms(List<String> alternatives) {
        var first = lexicalCandidates(alternatives.get(0));
        if (alternatives.size() == 1) return first;
        var second = lexicalCandidates(alternatives.get(1));
        var combined = new LinkedHashSet<String>();
        combined.addAll(first.stream().limit(12).toList());
        combined.addAll(second.stream().limit(8).toList());
        combined.addAll(fuse(first, second));
        return combined.stream().limit(SearchConfig.MIN_CANDIDATE_COUNT).toList();
    }

    public SearchContext findRrf(double[] vector, List<String> lexical) {
        var nodes = cayThanhPhanCache.getAllThanhPhan();
        List<String> semantic = nodes.size() > 10000
                ? thanhPhanRepo.findCandidateIdsByEmbeddingGoc(vector, SearchConfig.MIN_CANDIDATE_COUNT,
                        SearchConfig.VECTOR_SIMILARITY_THRESHOLD)
                : nodes.stream().filter(node -> node.getEmbeddingGoc() != null)
                        .map(node -> Map.entry(node.getId(), Vvec.cosineSimilarity(vector, node.getEmbeddingGoc())))
                        .filter(entry -> (entry.getValue() + 1) / 2 >= SearchConfig.VECTOR_SIMILARITY_THRESHOLD)
                        .sorted(Map.Entry.comparingByValue(Comparator.reverseOrder()))
                        .limit(SearchConfig.MIN_CANDIDATE_COUNT).map(Map.Entry::getKey).toList();
        return loadCandidates(fuse(semantic, lexical), Set.of());
    }

    static List<String> fuse(List<String> semantic, List<String> lexical) {
        Map<String, Double> scores = new java.util.LinkedHashMap<>();
        for (List<String> ranking : List.of(semantic, lexical)) {
            for (int i = 0; i < ranking.size(); i++) {
                scores.merge(ranking.get(i), 1.0 / (20 + i + 1), Double::sum);
            }
        }
        return scores.entrySet().stream()
                .sorted(Map.Entry.comparingByValue(Comparator.reverseOrder()))
                .map(Map.Entry::getKey).toList();
    }

    private SearchContext loadCandidates(List<String> candidateIds, Set<String> intersectionIds) {
        List<ThanhPhan> candidates = cayThanhPhanCache.getThanhPhanByIds(candidateIds);

        Map<String, List<String>> descendants = cayThanhPhanCache.get();
        Set<String> childIds = new HashSet<>();
        for (ThanhPhan candidate : candidates) {
            List<String> children = descendants.get(candidate.getId());
            if (children != null) {
                childIds.addAll(children);
            }
        }

        Map<String, double[]> childEmbeddings = new HashMap<>();
        if (!childIds.isEmpty()) {
            for (ThanhPhan child : cayThanhPhanCache.getThanhPhanByIds(childIds)) {
                if (child.getEmbedding() != null) {
                    childEmbeddings.put(child.getId(), child.getEmbedding());
                }
            }
        }

        return new SearchContext(candidates, descendants, childEmbeddings, intersectionIds);
    }

    public record SearchContext(
            List<ThanhPhan> candidates,
            Map<String, List<String>> descendants,
            Map<String, double[]> childEmbeddings,
            Set<String> intersectionIds) {
        public SearchContext(
                List<ThanhPhan> candidates,
                Map<String, List<String>> descendants,
                Map<String, double[]> childEmbeddings) {
            this(candidates, descendants, childEmbeddings, Set.of());
        }
    }
}
