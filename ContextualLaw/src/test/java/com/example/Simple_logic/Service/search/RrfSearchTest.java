package com.example.Simple_logic.Service.search;

import java.util.List;
import com.example.Simple_logic.Entity.ThanhPhan;
import com.example.Simple_logic.Service.thanhphan.CayThanhPhanCache;
import static org.mockito.Mockito.*;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RrfSearchTest {
    @Test
    void promotesSharedHitsAndRetainsBothSources() {
        var ids = ThanhPhanCandidateSearchService.fuse(
                List.of("semantic", "shared"), List.of("keyword", "shared"));
        assertEquals(List.of("shared", "semantic", "keyword"), ids);
        assertEquals(List.of("keyword"), ThanhPhanCandidateSearchService.fuse(List.of(), List.of("keyword")));
    }

    @Test
    void foldsVietnameseAndKeepsPhrasesOnlyWhenEnabled() {
        var bm25 = new Bm25Service(null);
        assertEquals(List.of("đèn", "đỏ"), bm25.tokenize("Đèn đỏ"));
        ReflectionTestUtils.setField(bm25, "useRrf", true);
        assertEquals(bm25.tokenize("den do"), bm25.tokenize("Đèn đỏ"));
        assertTrue(bm25.tokenize("Vượt đèn đỏ").containsAll(List.of("vuot_den", "den_do")));
    }

    @Test void parentScopeBreaksTiesBetweenIdenticalPassages() {
        var cache = mock(CayThanhPhanCache.class);
        var a = node("a", "Điều", "Hợp đồng thuê nhà");
        var b = node("b", "Điều", "Hợp đồng dịch vụ");
        var first = node("first", "Khoản", "Thời hạn thanh toán");
        var second = node("second", "Khoản", "Thời hạn thanh toán");
        when(cache.getAllThanhPhan()).thenReturn(List.of(a,b,first,second));
        when(cache.getParentId("first")).thenReturn("a");
        when(cache.getParentId("second")).thenReturn("b");
        when(cache.getThanhPhan("a")).thenReturn(a);
        when(cache.getThanhPhan("b")).thenReturn(b);
        var bm = new Bm25Service(cache);
        ReflectionTestUtils.setField(bm, "useRrf", true);
        bm.rebuild();
        assertEquals("first", bm.topK(bm.tokenize("thanh toan thue nha"), 1).get(0).getKey());
        assertEquals("second", bm.topK(bm.tokenize("thanh toan dich vu"), 1).get(0).getKey());
    }

    private static ThanhPhan node(String id, String type, String content) {
        var n = new ThanhPhan() {};
        n.setId(id);
        n.setLoaithanhphan(type);
        n.setNoiDung(content);
        return n;
    }
}
