package com.example.Simple_logic.Service.search;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.data.neo4j.core.Neo4jClient;
import org.springframework.stereotype.Service;

import com.example.Simple_logic.DTO.ArticleBriefResponse;
import com.example.Simple_logic.DTO.EntityParentsResponse;
import com.example.Simple_logic.DTO.Point;
import com.example.Simple_logic.DTO.ThanhPhanFullResponse;
import com.example.Simple_logic.Entity.ThanhPhan;
import com.example.Simple_logic.Extension.Ppath;
import com.example.Simple_logic.Extension.Rranking;
import com.example.Simple_logic.Mapper.ThanhPhanMapper;
import com.example.Simple_logic.Service.thanhphan.CayThanhPhanCache;

@Service
public class ThanhPhanSearchResultService {

    private final CayThanhPhanCache cayThanhPhanCache;
    private final ThanhPhanMapper thanhPhanMapper;
    private final Neo4jClient neo4j;

    public ThanhPhanSearchResultService(
            CayThanhPhanCache cayThanhPhanCache,
            ThanhPhanMapper thanhPhanMapper,
            Neo4jClient neo4j) {
        this.cayThanhPhanCache = cayThanhPhanCache;
        this.thanhPhanMapper = thanhPhanMapper;
        this.neo4j = neo4j;
    }

    public List<ThanhPhanFullResponse> buildResults(
            int k,
            ThanhPhanCandidateSearchService.SearchContext context,
            ThanhPhanSearchScoringService.ScoringResult scoringResult,
            List<Integer> ranking) {
        Map<String, List<String>> childrenMap = context.descendants();
        Map<String, ThanhPhan> selected = new LinkedHashMap<>();

        for (int j = 0; j < ranking.size() && selected.size() < k; j++) {
            int index = ranking.get(j);
            ThanhPhan candidate = context.candidates().get(index);
            Point scores = scoringResult.points().get(index);
            ThanhPhan parent = scoringResult.parents().get(candidate.getId());
            ThanhPhan chosen = switch (Rranking.chooseBranch(scores)) {
                case THIS -> ("Điểm".equals(candidate.getLoaithanhphan()) && parent != null)
                        ? parent
                        : candidate;
                case PARENT -> parent;
                case CHILD -> candidate;
                case NONE -> null;
            };
            if (chosen == null || isBroadContainer(chosen) || hasMoreThanOneChildLevel(chosen.getId(), childrenMap)) {
                continue;
            }
            selected.putIfAbsent(chosen.getId(), chosen);
        }
        if (selected.isEmpty()) {
            return List.of();
        }

        return toResponses(consolidateResults(selected, childrenMap));
    }

    public List<ThanhPhanFullResponse> passages(int limit,
            ThanhPhanCandidateSearchService.SearchContext context, List<Integer> ranking) {
        List<GroupedResult> passages = new ArrayList<>();
        for (int index : ranking) {
            ThanhPhan node = context.candidates().get(index);
            if (isBroadContainer(node)) continue;
            List<String> children = context.descendants().getOrDefault(node.getId(), List.of());
            passages.add(new GroupedResult(node, cayThanhPhanCache.getThanhPhanByIds(children)));
            if (passages.size() >= limit) break;
        }
        return toResponses(passages);
    }

    private List<ThanhPhanFullResponse> toResponses(List<GroupedResult> grouped) {
        if (grouped.isEmpty()) {
            return List.of();
        }

        Set<String> vanBanIds = new HashSet<>();
        for (GroupedResult g : grouped) {
            String vanBanId = Ppath.extractVanBanId(g.root().getId());
            if (vanBanId != null) {
                vanBanIds.add(vanBanId);
            }
        }
        Map<String, ArticleBriefResponse> vanBanById = new HashMap<>();
        if (!vanBanIds.isEmpty()) {
            neo4j.query("""
                    MATCH (v:VBPL) WHERE v.id IN $ids
                    RETURN v.id AS id, v.`Tên văn bản` AS ten, v.URL AS url
                    """)
                    .bind(vanBanIds).to("ids")
                    .fetchAs(ArticleBriefResponse.class)
                    .mappedBy((types, row) -> new ArticleBriefResponse(row.get("id").asString(),
                            row.get("ten").asString(null), row.get("url").asString(null)))
                    .all().forEach(doc -> vanBanById.put(doc.id(), doc));
        }
        List<ThanhPhanFullResponse> fullResults = new ArrayList<>(grouped.size());
        for (GroupedResult g : grouped) {
            ThanhPhan tp = g.root();
            String tpId = tp.getId();
            String vanBanId = Ppath.extractVanBanId(tpId);
            ArticleBriefResponse vanBan = vanBanById.get(vanBanId);
            List<String> parentIds = Ppath.extractParentIdsFromRoot(tpId);
            List<ThanhPhan> parents = parentIds.isEmpty()
                    ? List.of()
                    : cayThanhPhanCache.getThanhPhanByIds(parentIds);
            EntityParentsResponse parentsDto = new EntityParentsResponse(vanBan, thanhPhanMapper.toResponses(parents));
            fullResults.add(thanhPhanMapper.toFullResponse(
                    parentsDto,
                    thanhPhanMapper.toResponse(tp),
                    thanhPhanMapper.toResponses(g.children())));
        }
        return fullResults;
    }

    private record GroupedResult(ThanhPhan root, List<ThanhPhan> children) {}

    private static boolean isBroadContainer(ThanhPhan tp) {
        return "Chương".equals(tp.getLoaithanhphan()) || "Mục".equals(tp.getLoaithanhphan());
    }

    static boolean hasMoreThanOneChildLevel(String tpId, Map<String, List<String>> childrenMap) {
        if (tpId == null || childrenMap == null) {
            return false;
        }
        List<String> directChildren = childrenMap.get(tpId);
        if (directChildren == null || directChildren.isEmpty()) {
            return false;
        }
        for (String childId : directChildren) {
            List<String> grandChildren = childrenMap.get(childId);
            if (grandChildren != null && !grandChildren.isEmpty()) {
                return true;
            }
        }
        return false;
    }

    private List<GroupedResult> consolidateResults(
            Map<String, ThanhPhan> selected,
            Map<String, List<String>> childrenMap) {
        Map<String, Integer> rankOf = new HashMap<>();
        int r = 0;
        for (String id : selected.keySet()) {
            rankOf.put(id, r++);
        }
        Map<String, ThanhPhan> deduped = new LinkedHashMap<>();
        Map<String, Integer> effectiveRank = new HashMap<>();
        for (Map.Entry<String, ThanhPhan> entry : selected.entrySet()) {
            String id = entry.getKey();
            ThanhPhan tp = entry.getValue();
            String parentId = cayThanhPhanCache.getParentId(id);
            if (parentId != null && selected.containsKey(parentId)) {
                int childRank = rankOf.get(id);
                effectiveRank.merge(parentId, childRank, Math::min);
                continue;
            }
            deduped.put(id, tp);
            effectiveRank.merge(id, rankOf.get(id), Math::min);
        }

        List<ThanhPhan> ordered = new ArrayList<>(deduped.values());
        ordered.sort((a, b) -> Integer.compare(
                effectiveRank.getOrDefault(a.getId(), Integer.MAX_VALUE),
                effectiveRank.getOrDefault(b.getId(), Integer.MAX_VALUE)));

        Map<String, List<ThanhPhan>> siblingsByParent = new LinkedHashMap<>();
        for (ThanhPhan tp : ordered) {
            String parentId = cayThanhPhanCache.getParentId(tp.getId());
            if (parentId == null) {
                continue;
            }
            ThanhPhan parent = cayThanhPhanCache.getThanhPhan(parentId);
            if (parent == null || isBroadContainer(parent)) {
                continue;
            }
            siblingsByParent.computeIfAbsent(parentId, k -> new ArrayList<>()).add(tp);
        }

        List<GroupedResult> results = new ArrayList<>();
        Set<String> emittedParents = new HashSet<>();
        for (ThanhPhan tp : ordered) {
            String parentId = cayThanhPhanCache.getParentId(tp.getId());
            List<ThanhPhan> siblings = parentId != null ? siblingsByParent.get(parentId) : null;
            if (siblings != null && siblings.size() > 1) {
                if (!emittedParents.add(parentId)) {
                    continue;
                }
                ThanhPhan parent = cayThanhPhanCache.getThanhPhan(parentId);
                List<ThanhPhan> sortedSiblings = new ArrayList<>(siblings);
                sortedSiblings.sort((a, b) -> Integer.compare(a.getStt(), b.getStt()));
                List<ThanhPhan> mergedChildren = new ArrayList<>();
                for (ThanhPhan sib : sortedSiblings) {
                    mergedChildren.add(sib);
                    List<String> grandChildIds = childrenMap != null ? childrenMap.get(sib.getId()) : null;
                    if (grandChildIds != null && !grandChildIds.isEmpty()) {
                        mergedChildren.addAll(cayThanhPhanCache.getThanhPhanByIds(grandChildIds));
                    }
                }
                results.add(new GroupedResult(parent, mergedChildren));
            } else {
                List<String> childIds = childrenMap != null ? childrenMap.get(tp.getId()) : null;
                List<ThanhPhan> children = (childIds == null || childIds.isEmpty())
                        ? List.of()
                        : cayThanhPhanCache.getThanhPhanByIds(childIds);
                results.add(new GroupedResult(tp, children));
            }
        }
        return results;
    }
}
