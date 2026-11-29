package com.example.Simple_logic.Service.search;

import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import com.example.Simple_logic.Extension.Ttime;

@Service
public class QueryNormalizationService {

    private static final String VI_ACCENTS =
            "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
            + "ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ";

    private final RestClient client;
    private final boolean enabled;
    private final String normalizeUrl;

    public QueryNormalizationService(
            @Value("${factotum.enabled:true}") boolean enabled,
            @Value("${factotum.url:http://127.0.0.1:8000/normalize-query}") String normalizeUrl) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(1500);
        factory.setReadTimeout(2000);
        this.client = RestClient.builder().requestFactory(factory).build();
        this.enabled = enabled;
        this.normalizeUrl = normalizeUrl;
    }

    /** Chỉ kích hoạt Factotum khi câu thiếu dấu (<8% chữ cái có dấu) hoặc có dấu hiệu gõ Telex thô. */
    public static boolean needsFactotum(String query) {
        if (query == null || query.isBlank()) {
            return false;
        }
        int letters = 0;
        int accented = 0;
        for (int i = 0; i < query.length(); i++) {
            char c = query.charAt(i);
            if (Character.isLetter(c)) {
                letters++;
                if (VI_ACCENTS.indexOf(c) >= 0) {
                    accented++;
                }
            }
        }
        if (letters == 0) {
            return false;
        }
        if (((double) accented / letters) < 0.08) {
            return true;
        }
        return false;
    }

    /** Chuẩn hóa ngầm câu truy vấn qua Python Factotum (Smart+); fallback về câu gốc nếu lỗi hoặc tắt. */
    public String normalizeForSearch(String query) {
        if (!enabled || query == null || query.isBlank()) {
            return query;
        }
        long start = System.nanoTime();
        try {
            NormalizeResponse response = client.post()
                    .uri(normalizeUrl)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("text", query))
                    .retrieve()
                    .body(NormalizeResponse.class);
            Ttime.logTime("Factotum chuẩn hóa truy vấn", start);
            if (response != null && response.normalized() != null && !response.normalized().isBlank()) {
                return response.normalized();
            }
        } catch (Exception e) {
            System.err.println("Bỏ qua chuẩn hóa Factotum: " + e.getMessage());
        }
        return query;
    }

    public record NormalizeResponse(String original, String normalized, boolean applied) {
    }
}
