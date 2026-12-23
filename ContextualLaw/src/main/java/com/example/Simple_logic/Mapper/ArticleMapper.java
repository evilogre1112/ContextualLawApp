package com.example.Simple_logic.Mapper;

import java.time.LocalDate;
import java.time.ZoneId;

import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

import com.example.Simple_logic.DTO.CreateArticleRequest;
import com.example.Simple_logic.DTO.ArticleBriefResponse;
import com.example.Simple_logic.DTO.ArticleResponse;
import com.example.Simple_logic.Entity.VanBan;

@Mapper(componentModel = "spring")
public interface ArticleMapper {
    ZoneId VIETNAM_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    @Mapping(target = "tinhTrangHieuLuc", expression = "java(resolveTinhTrangHieuLuc(vanBan))")
    ArticleResponse toResponse(VanBan vanBan);

    @Mapping(target = "ten", source = "tenVanBan")
    ArticleBriefResponse toBriefResponse (VanBan vanBan);

    @Mapping(target = "vanBan_VanBans", defaultExpression = "java(java.util.List.of())")
    @Mapping(target = "vanBan_ThanPhans", defaultExpression = "java(java.util.List.of())")
    VanBan toEntity(CreateArticleRequest request);

    default String resolveTinhTrangHieuLuc(VanBan vanBan) {
        if (vanBan == null) {
            return null;
        }
        return resolveTinhTrangHieuLuc(
            vanBan.getTinhTrangHieuLuc(),
            vanBan.getNgayCoHieuLuc(),
            vanBan.getNgayHetHieuLuc(),
            LocalDate.now(VIETNAM_ZONE)
        );
    }

    static String resolveTinhTrangHieuLuc(
            String storedStatus,
            LocalDate ngayCoHieuLuc,
            LocalDate ngayHetHieuLuc,
            LocalDate today) {
        if (ngayHetHieuLuc != null && !today.isBefore(ngayHetHieuLuc)) {
            return "Hết hiệu lực";
        }
        if (ngayCoHieuLuc != null && today.isBefore(ngayCoHieuLuc)) {
            return "Chưa có hiệu lực";
        }
        if (storedStatus != null && !storedStatus.isBlank()) {
            return storedStatus.trim();
        }
        return ngayCoHieuLuc != null ? "Còn hiệu lực" : null;
    }
}
