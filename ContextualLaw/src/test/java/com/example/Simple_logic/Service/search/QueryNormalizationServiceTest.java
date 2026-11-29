package com.example.Simple_logic.Service.search;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class QueryNormalizationServiceTest {

    @Test
    void detectsUnaccentedAndTelexQueries() {
        assertTrue(QueryNormalizationService.needsFactotum("vuot den do o to phat bao nhieu"));
        assertTrue(QueryNormalizationService.needsFactotum("vuowtj ddenf ddo o to"));
        assertFalse(QueryNormalizationService.needsFactotum("Vượt đèn đỏ ô tô phạt bao nhiêu?"));
        assertFalse(QueryNormalizationService.needsFactotum("   "));
    }

    @Test
    void returnsOriginalWhenDisabledOrAlreadyAccented() {
        QueryNormalizationService disabled = new QueryNormalizationService(false, "http://127.0.0.1:8000/normalize-query");
        assertEquals("vuot den do", disabled.normalizeForSearch("vuot den do"));

        QueryNormalizationService unreachable = new QueryNormalizationService(true, "http://127.0.0.1:19999/normalize-query");
        String accented = "Lái xe ô tô vượt đèn đỏ bị phạt bao nhiêu?";
        assertEquals(accented, unreachable.normalizeForSearch(accented));
    }
}
