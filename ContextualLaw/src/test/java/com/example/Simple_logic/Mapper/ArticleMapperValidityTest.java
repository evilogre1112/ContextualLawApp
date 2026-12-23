package com.example.Simple_logic.Mapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;

class ArticleMapperValidityTest {

    @Test
    void returnsExpiredOnAndAfterExpiryDate() {
        LocalDate effective = LocalDate.of(2016, 1, 1);
        LocalDate expiry = LocalDate.of(2027, 3, 1);

        assertEquals("Hết hiệu lực",
                ArticleMapper.resolveTinhTrangHieuLuc("Còn hiệu lực", effective, expiry, LocalDate.of(2027, 3, 1)));
        assertEquals("Hết hiệu lực",
                ArticleMapper.resolveTinhTrangHieuLuc("Hết hiệu lực một phần", effective, expiry, LocalDate.of(2027, 3, 2)));
    }

    @Test
    void returnsNotYetEffectiveBeforeEffectiveDate() {
        LocalDate effective = LocalDate.of(2027, 1, 1);
        assertEquals("Chưa có hiệu lực",
                ArticleMapper.resolveTinhTrangHieuLuc("Còn hiệu lực", effective, null, LocalDate.of(2026, 12, 31)));
    }

    @Test
    void keepsStoredStatusWithinValidWindow() {
        LocalDate effective = LocalDate.of(2016, 1, 1);
        LocalDate expiry = LocalDate.of(2027, 3, 1);

        assertEquals("Còn hiệu lực",
                ArticleMapper.resolveTinhTrangHieuLuc("Còn hiệu lực", effective, expiry, LocalDate.of(2026, 12, 22)));
        assertEquals("Hết hiệu lực một phần",
                ArticleMapper.resolveTinhTrangHieuLuc("Hết hiệu lực một phần", effective, expiry, LocalDate.of(2026, 12, 22)));
    }

    @Test
    void fallsBackToEffectiveWhenStoredStatusBlankAndAlreadyEffective() {
        assertEquals("Còn hiệu lực",
                ArticleMapper.resolveTinhTrangHieuLuc("  ", LocalDate.of(2025, 1, 1), null, LocalDate.of(2026, 12, 22)));
        assertNull(ArticleMapper.resolveTinhTrangHieuLuc(null, null, null, LocalDate.of(2026, 12, 22)));
    }
}
