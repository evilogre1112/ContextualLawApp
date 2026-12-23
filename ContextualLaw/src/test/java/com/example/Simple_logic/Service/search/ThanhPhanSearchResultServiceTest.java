package com.example.Simple_logic.Service.search;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.data.neo4j.core.Neo4jClient;

import com.example.Simple_logic.DTO.ArticleBriefResponse;
import com.example.Simple_logic.DTO.Point;
import com.example.Simple_logic.DTO.ThanhPhanFullResponse;
import com.example.Simple_logic.DTO.ThanhPhanResponse;
import com.example.Simple_logic.Entity.ThanhPhan;
import com.example.Simple_logic.Mapper.ThanhPhanMapper;
import com.example.Simple_logic.Service.thanhphan.CayThanhPhanCache;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class ThanhPhanSearchResultServiceTest {

    private static final class StubThanhPhan extends ThanhPhan {
        StubThanhPhan(String id, String loai, int stt, String noiDung) {
            setId(id);
            setLoaithanhphan(loai);
            setStt(stt);
            setNoiDung(noiDung);
        }
    }

    private static ThanhPhanSearchResultService createService(
            Map<String, ThanhPhan> byId,
            Map<String, String> parentOf) {
        CayThanhPhanCache cache = mock(CayThanhPhanCache.class);
        when(cache.getThanhPhan(anyString())).thenAnswer(inv -> byId.get(inv.getArgument(0)));
        when(cache.getParentId(anyString())).thenAnswer(inv -> parentOf.get(inv.getArgument(0)));
        when(cache.getThanhPhanByIds(anyCollection())).thenAnswer(inv -> {
            Collection<String> ids = inv.getArgument(0);
            return ids.stream().map(byId::get).filter(x -> x != null).toList();
        });

        Neo4jClient neo4j = mock(Neo4jClient.class, RETURNS_DEEP_STUBS);
        when(neo4j.query(anyString()).bind(any()).to(anyString())
                .fetchAs(ArticleBriefResponse.class).mappedBy(any()).all())
                .thenReturn(List.of(new ArticleBriefResponse("vb1", "Nghị định 168", "https://example.com")));

        ThanhPhanMapper mapper = mock(ThanhPhanMapper.class);
        when(mapper.toResponse(any(ThanhPhan.class))).thenAnswer(inv -> {
            ThanhPhan tp = inv.getArgument(0);
            ThanhPhanResponse r = new ThanhPhanResponse();
            r.setId(tp.getId());
            r.setLoai_thanh_phan(tp.getLoaithanhphan());
            r.setStt(tp.getStt());
            r.setNoi_dung(tp.getNoiDung());
            return r;
        });
        when(mapper.toResponses(any())).thenAnswer(inv -> {
            List<ThanhPhan> list = inv.getArgument(0);
            return list == null ? List.of() : list.stream().map(mapper::toResponse).toList();
        });
        when(mapper.toFullResponse(any(), any(), any())).thenAnswer(inv -> {
            var p = (com.example.Simple_logic.DTO.EntityParentsResponse) inv.getArgument(0);
            var cur = (ThanhPhanResponse) inv.getArgument(1);
            @SuppressWarnings("unchecked")
            var ch = (List<ThanhPhanResponse>) inv.getArgument(2);
            return new ThanhPhanFullResponse(p.vanBan(), p.thanhPhanCha(), cur, ch);
        });

        return new ThanhPhanSearchResultService(cache, mapper, neo4j);
    }

    @Test
    void excludesNodeWithMoreThanOneChildLevel() {
        // Điều 7 -> Khoản 2 -> Điểm a (2 cấp con => loại Điều 7, giữ Khoản 2)
        ThanhPhan d7 = new StubThanhPhan("vb1/C2/D7", "Điều", 7, "Điều 7. Xử phạt xe máy");
        ThanhPhan k2 = new StubThanhPhan("vb1/C2/D7/K2", "Khoản", 2, "2. Phạt 400k-600k");
        ThanhPhan dm1 = new StubThanhPhan("vb1/C2/D7/K2/dm1", "Điểm", 1, "a) Không đội mũ bảo hiểm");

        Map<String, ThanhPhan> byId = Map.of(d7.getId(), d7, k2.getId(), k2, dm1.getId(), dm1);
        Map<String, String> parentOf = Map.of(k2.getId(), d7.getId(), dm1.getId(), k2.getId());
        Map<String, List<String>> children = Map.of(
                d7.getId(), List.of(k2.getId()),
                k2.getId(), List.of(dm1.getId()));

        ThanhPhanSearchResultService service = createService(byId, parentOf);
        var ctx = new ThanhPhanCandidateSearchService.SearchContext(List.of(d7, k2), children, Map.of());
        var scoring = new ThanhPhanSearchScoringService.ScoringResult(
                List.of(new Point(0.1, 0.9, 0.2), new Point(0.1, 0.85, 0.2)),
                Map.of(k2.getId(), d7));

        List<ThanhPhanFullResponse> res = service.buildResults(5, ctx, scoring, List.of(0, 1));
        assertEquals(1, res.size());
        assertEquals("vb1/C2/D7/K2", res.get(0).thanhPhan().getId());
        assertEquals(List.of("vb1/C2/D7/K2/dm1"),
                res.get(0).thanhPhanCon().stream().map(ThanhPhanResponse::getId).toList());
    }

    @Test
    void mergesParentWithSingleChildLevelAndItsReturnedChild() {
        // Điều 11 -> Khoản 1, Khoản 2 (chỉ 1 cấp con) + cả Điều 11 và Khoản 1 cùng được trả về => gộp lại thành 1 (Điều 11)
        ThanhPhan d11 = new StubThanhPhan("vb1/C2/D11", "Điều", 11, "Điều 11. Lễ đăng ký kết hôn");
        ThanhPhan k1 = new StubThanhPhan("vb1/C2/D11/K1", "Khoản", 1, "1. Thời hạn 05 ngày làm việc");
        ThanhPhan k2 = new StubThanhPhan("vb1/C2/D11/K2", "Khoản", 2, "2. Tổ chức trang trọng");

        Map<String, ThanhPhan> byId = Map.of(d11.getId(), d11, k1.getId(), k1, k2.getId(), k2);
        Map<String, String> parentOf = Map.of(k1.getId(), d11.getId(), k2.getId(), d11.getId());
        Map<String, List<String>> children = Map.of(d11.getId(), List.of(k1.getId(), k2.getId()));

        ThanhPhanSearchResultService service = createService(byId, parentOf);
        var ctx = new ThanhPhanCandidateSearchService.SearchContext(List.of(k1, d11), children, Map.of());
        var scoring = new ThanhPhanSearchScoringService.ScoringResult(
                List.of(new Point(0.1, 0.9, 0.0), new Point(0.1, 0.8, 0.2)),
                Map.of(k1.getId(), d11));

        List<ThanhPhanFullResponse> res = service.buildResults(5, ctx, scoring, List.of(0, 1));
        assertEquals(1, res.size());
        assertEquals("vb1/C2/D11", res.get(0).thanhPhan().getId());
        assertEquals(List.of("vb1/C2/D11/K1", "vb1/C2/D11/K2"),
                res.get(0).thanhPhanCon().stream().map(ThanhPhanResponse::getId).toList());
    }

    @Test
    void mergesSiblingsSharingSameArticleParent() {
        // Khoản 8 và Khoản 2 cùng thuộc Điều 7 (có >1 cấp con) => ghép chung dưới Điều 7 với đúng các khoản & điểm khớp
        ThanhPhan c2 = new StubThanhPhan("vb1/C2", "Chương", 2, "Chương II");
        ThanhPhan d7 = new StubThanhPhan("vb1/C2/D7", "Điều", 7, "Điều 7. Xử phạt xe máy");
        ThanhPhan k2 = new StubThanhPhan("vb1/C2/D7/K2", "Khoản", 2, "2. Phạt 400k-600k");
        ThanhPhan dm2 = new StubThanhPhan("vb1/C2/D7/K2/dm1", "Điểm", 1, "a) Không đội mũ bảo hiểm");
        ThanhPhan k8 = new StubThanhPhan("vb1/C2/D7/K8", "Khoản", 8, "8. Phạt 6tr-8tr");
        ThanhPhan dm8 = new StubThanhPhan("vb1/C2/D7/K8/dm1", "Điểm", 1, "a) Nồng độ cồn");
        ThanhPhan k9 = new StubThanhPhan("vb1/C2/D7/K9", "Khoản", 9, "9. Khoản không liên quan");

        Map<String, ThanhPhan> byId = new HashMap<>();
        for (ThanhPhan tp : List.of(c2, d7, k2, dm2, k8, dm8, k9)) byId.put(tp.getId(), tp);
        Map<String, String> parentOf = Map.of(
                d7.getId(), c2.getId(),
                k2.getId(), d7.getId(),
                dm2.getId(), k2.getId(),
                k8.getId(), d7.getId(),
                dm8.getId(), k8.getId(),
                k9.getId(), d7.getId());
        Map<String, List<String>> children = Map.of(
                c2.getId(), List.of(d7.getId()),
                d7.getId(), List.of(k2.getId(), k8.getId(), k9.getId()),
                k2.getId(), List.of(dm2.getId()),
                k8.getId(), List.of(dm8.getId()));

        ThanhPhanSearchResultService service = createService(byId, parentOf);
        var ctx = new ThanhPhanCandidateSearchService.SearchContext(List.of(k8, k2), children, Map.of());
        var scoring = new ThanhPhanSearchScoringService.ScoringResult(
                List.of(new Point(0.1, 0.9, 0.2), new Point(0.1, 0.8, 0.2)),
                Map.of(k8.getId(), d7, k2.getId(), d7));

        List<ThanhPhanFullResponse> res = service.buildResults(5, ctx, scoring, List.of(0, 1));
        assertEquals(1, res.size());
        assertEquals("vb1/C2/D7", res.get(0).thanhPhan().getId());
        assertEquals(List.of("vb1/C2/D7/K2", "vb1/C2/D7/K2/dm1", "vb1/C2/D7/K8", "vb1/C2/D7/K8/dm1"),
                res.get(0).thanhPhanCon().stream().map(ThanhPhanResponse::getId).toList());
    }

    @Test
    void doesNotMergeDistinctArticlesUnderSameChapter() {
        ThanhPhan c2 = new StubThanhPhan("vb1/C2", "Chương", 2, "Chương II");
        ThanhPhan d1 = new StubThanhPhan("vb1/C2/D1", "Điều", 1, "Điều 1");
        ThanhPhan d2 = new StubThanhPhan("vb1/C2/D2", "Điều", 2, "Điều 2");

        Map<String, ThanhPhan> byId = Map.of(c2.getId(), c2, d1.getId(), d1, d2.getId(), d2);
        Map<String, String> parentOf = Map.of(d1.getId(), c2.getId(), d2.getId(), c2.getId());
        Map<String, List<String>> children = Map.of(c2.getId(), List.of(d1.getId(), d2.getId()));

        ThanhPhanSearchResultService service = createService(byId, parentOf);
        var ctx = new ThanhPhanCandidateSearchService.SearchContext(List.of(d1, d2), children, Map.of());
        var scoring = new ThanhPhanSearchScoringService.ScoringResult(
                List.of(new Point(0.1, 0.9, 0.0), new Point(0.1, 0.8, 0.0)),
                Map.of(d1.getId(), c2, d2.getId(), c2));

        List<ThanhPhanFullResponse> res = service.buildResults(5, ctx, scoring, List.of(0, 1));
        assertEquals(2, res.size());
        assertEquals("vb1/C2/D1", res.get(0).thanhPhan().getId());
        assertEquals("vb1/C2/D2", res.get(1).thanhPhan().getId());
    }
}
