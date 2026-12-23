package com.example.Simple_logic.Service.search;

import java.util.List;
import java.util.Map;

import com.example.Simple_logic.DTO.ThanhPhanFullResponse;
import com.example.Simple_logic.DTO.ThanhPhanResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class RelevanceFilterServiceTest {
    private final RestClient.Builder builder = RestClient.builder();
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
    private final RelevanceFilterService filter = new RelevanceFilterService("fake", "test", builder);
    private final List<ThanhPhanFullResponse> items = List.of(item("Quy định A"), item("Quy định B"));

    private static ThanhPhanFullResponse item(String text) {
        var part = new ThanhPhanResponse();
        part.setNoi_dung(text);
        return new ThanhPhanFullResponse(null, List.of(), part, List.of());
    }

    private void respond(String ids) throws Exception {
        respond(ids, "");
    }

    private void respond(String ids, String terms) throws Exception {
        var part = Map.of("text", "{\"ids\":" + ids + ",\"terms\":\"" + terms + "\"}");
        var message = Map.of("finishReason", "STOP", "content", Map.of("parts", List.of(part)));
        var response = Map.of("candidates", List.of(message));
        server.expect(requestTo("https://generativelanguage.googleapis.com/v1beta/models/test:generateContent"))
                .andExpect(header("x-goog-api-key", "fake"))
                .andExpect(jsonPath("$.generationConfig.responseMimeType").value("application/json"))
                .andExpect(jsonPath("$.contents[0].parts[0].text").isString())
                .andRespond(withSuccess(new ObjectMapper().writeValueAsString(response), MediaType.APPLICATION_JSON));
    }

    @Test
    void returnsOriginalRecordsInRankedOrder() throws Exception {
        respond("[1,1,0]");
        assertEquals(List.of(items.get(1), items.get(0)), filter.filter("tra cứu", items, 2));
        server.verify();
    }

    @Test
    void acceptsNoMatches() throws Exception {
        respond("[]");
        assertTrue(filter.filter("có bị tử hình không?", items, 1).isEmpty());
    }

    @Test
    void rejectsUnknownIds() throws Exception {
        respond("[9]");
        assertThrows(ResponseStatusException.class, () -> filter.filter("tra cứu", items, 2));
    }

    @Test
    void rejectsBlockedResponsesInsteadOfReturningNoMatches() {
        server.expect(anything()).andRespond(withSuccess(
                "{\"candidates\":[{\"finishReason\":\"SAFETY\"}]}", MediaType.APPLICATION_JSON));
        assertThrows(ResponseStatusException.class, () -> filter.filter("tra cứu", items, 2));
    }

    @Test
    void distinguishesFailureFromEmptyResults() {
        server.expect(anything()).andRespond(withServerError());
        var error = assertThrows(ResponseStatusException.class, () -> filter.filter("tra cứu", items, 2));
        assertEquals(503, error.getStatusCode().value());
    }

    @Test
    void skipsNetworkWithoutKeyOrCandidates() {
        var disabled = new RelevanceFilterService("", "test", RestClient.builder());
        assertSame(items, disabled.filter("tra cứu", items, 2));
        assertTrue(filter.filter("tra cứu", List.of(), 2).isEmpty());
        server.verify();
    }

    @Test void expandsOnlyAnEmptyFirstPass() throws Exception {
        respond("[]", "thời hạn giao hàng");
        respond("[]", "thời hạn giao hàng");
        respond("[1]", "không dùng lại");
        assertEquals("thời hạn giao hàng", filter.rank("giao trễ", items, 5, true).terms());
        assertTrue(filter.rank("giao trễ", items, 5, false).terms().isEmpty());
        var selected = filter.rank("giao trễ", items, 5, true);
        assertEquals(List.of(items.get(1)), selected.hits());
        assertTrue(selected.terms().isEmpty());
        server.verify();
    }

    @Test void broadSearchKeepsMultipleOriginalPassagesWithinLimit() throws Exception {
        respond("[1,0]");
        var selected = filter.rank("chi phí", items, 2, true);
        assertEquals(List.of(items.get(1), items.get(0)), selected.hits());
    }

    @Test void retriesTransientServerErrorsUntilSuccess() throws Exception {
        var retrying = new RelevanceFilterService("fake", "test", builder, 4, 0L);
        server.expect(anything()).andRespond(withServiceUnavailable());
        server.expect(anything()).andRespond(withServerError());
        respond("[0]");
        assertEquals(List.of(items.get(0)), retrying.filter("tra cứu", items, 2));
        server.verify();
    }
}
