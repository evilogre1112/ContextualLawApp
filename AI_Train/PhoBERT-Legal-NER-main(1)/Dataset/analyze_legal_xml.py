#!/usr/bin/env python3
"""Thống kê bộ XML văn bản pháp quy 5.031 file.

Chạy: python analyze_legal_xml.py 'xml_data(1).zip'
Không yêu cầu thư viện ngoài chuẩn Python.

Chú ý: cố ý đếm thẻ bằng regex để thống kê cả XML không well-formed;
không phải parser XML chuẩn và có thể đếm khác quy tắc của tác giả.
"""
import argparse
from collections import Counter, defaultdict
import csv
import hashlib
import html
import json
from pathlib import Path
import re
import zipfile

ENTITY_LABELS = ('HP', 'BL', 'L', 'NĐ', 'TT', 'TTLT', 'QĐ', 'PL', 'NQ')
PAT_OPEN = re.compile(r'<(HP|BL|L|NĐ|TT|TTLT|QĐ|PL|NQ)\b([^>]*)>', re.I)
PAT_ENTITY_TAG = re.compile(r'</?(HP|BL|L|NĐ|TT|TTLT|QĐ|PL|NQ)\b[^>]*>', re.I)
PAT_REL = re.compile(r'\brel\s*=\s*["\']([^"\']+)["\']', re.I)
PAT_ANY_TAG = re.compile(r'<[^>]+>')


def plain_text(source):
    # Đúng tiêu chí dùng trong thống kê trước: loại mọi thẻ, unescape, gộp khoảng trắng.
    return ' '.join(html.unescape(PAT_ANY_TAG.sub(' ', source)).split())


def extract_entities(source):
    """Lấy (loại, quan hệ, nội dung span) gồm cả thẻ lồng nhau.

    Regex lấy thẻ mở để không bỏ qua 142 XML bị lỗi cú pháp nghiêm ngặt.
    """
    opened = []
    for m in PAT_ENTITY_TAG.finditer(source):
        label = m.group(1).upper()
        if m.group().startswith('</'):
            for i in range(len(opened)-1, -1, -1):
                if opened[i][0] == label:
                    lab, relation, start = opened[i]
                    del opened[i:]
                    mention = plain_text(source[start:m.start()])
                    yield lab, relation, mention
                    break
        else:
            found = PAT_REL.search(m.group())
            relation = found.group(1) if found else '<missing>'
            opened.append((label, relation, m.end()))


def main():
    p = argparse.ArgumentParser()
    p.add_argument('input', nargs='?', default='xml_data(1).zip')
    p.add_argument('--output-prefix', default='legal_xml_summary')
    args = p.parse_args()

    by_type = Counter(); by_rel = Counter()
    by_type_dedup = Counter(); by_rel_dedup = Counter()
    unique_strings = defaultdict(set)
    distinct_pairs = set()
    seen_documents = {}
    dupe_pairs = []
    n_files = 0
    nested_total = 0

    with zipfile.ZipFile(args.input) as archive:
        files = sorted(p for p in archive.namelist() if p.lower().endswith('.xml') and not p.endswith('/'))
        for filename in files:
            n_files += 1
            source = archive.read(filename).decode('utf-8-sig', errors='replace')
            doc = plain_text(source)
            digest = hashlib.sha256(doc.encode('utf-8')).hexdigest()
            first_occurrence = seen_documents.get(digest)
            new_document = first_occurrence is None
            if new_document:
                seen_documents[digest] = filename
            else:
                dupe_pairs.append((first_occurrence, filename))

            # Đếm từ THẺ MỞ (thay vì số thực thể khép kín), giống cách thống kê đã sử dụng.
            for tag in PAT_OPEN.finditer(source):
                entity_type = tag.group(1).upper()
                match = PAT_REL.search(tag.group(2))
                relation = match.group(1) if match else '<missing>'
                by_type[entity_type] += 1
                by_rel[relation] += 1
                if new_document:
                    by_type_dedup[entity_type] += 1
                    by_rel_dedup[relation] += 1

            # Đếm nội dung thực thể phân biệt (không quan tâm mỗi thực thể xuất hiện bao lần).
            # Chỉ dùng để đánh giá độ đa dạng, KHÔNG dùng để tạo train set.
            for entity_type, relation, mention in extract_entities(source):
                if mention:
                    unique_strings[entity_type].add(mention)
                    distinct_pairs.add((entity_type, mention))

            # Đếm thực thể lồng bằng thẻ mở nằm trong thẻ khác (độc lập phép đếm trên).
            depth = 0
            for tag in PAT_ENTITY_TAG.finditer(source):
                if tag.group().startswith('</'):
                    depth = max(depth-1, 0)
                else:
                    if depth > 0:
                        nested_total += 1
                    depth += 1

    entity_rows = [{'Nhan': label,
                    'Ban_dau': by_type[label],
                    'Sau_bo_trung_van_ban': by_type_dedup[label],
                    'Bi_loai': by_type[label]-by_type_dedup[label],
                    'Noi_dung_thuc_the_phan_biet': len(unique_strings[label])}
                   for label in sorted(ENTITY_LABELS, key=lambda x: -by_type[x])]
    relation_rows = [{'Quan_he': r,
                      'Ban_dau': by_rel[r],
                      'Sau_bo_trung_van_ban': by_rel_dedup[r],
                      'Bi_loai': by_rel[r]-by_rel_dedup[r]}
                     for r in sorted(by_rel, key=lambda x: -by_rel[x])]
    summary = {
        'file': Path(args.input).name,
        'n_files': n_files,
        'unique_content_documents': len(seen_documents),
        'duplicate_documents': n_files-len(seen_documents),
        'total_entities': sum(by_type.values()),
        'entities_after_document_dedup': sum(by_type_dedup.values()),
        'distinct_type_and_surface_pairs': len(distinct_pairs),
        'total_relations_or_missing': sum(by_rel.values()),
        'relations_after_document_dedup': sum(by_rel_dedup.values()),
        'nested_open_tags': nested_total,
        'entity_rows': entity_rows,
        'relation_rows': relation_rows,
        'duplicate_example_pairs': dupe_pairs,
        'notes': [
            'Tính trùng dựa trên nội dung XML sau loại mọi thẻ và chuẩn hóa khoảng trắng.',
            'Nhãn được đếm bằng thẻ mở regex, kể cả trong XML không hợp lệ.',
            'Tổng quan hệ có chứa none và <missing>, không phải toàn bộ là quan hệ có nghĩa.',
            'Nếu muốn so sánh với 61.446 trong luận án, cần xác định phương pháp đếm của tác giả.'
        ]
    }
    prefix = Path(args.output_prefix)
    for suffix, rows in [('_entities.csv',entity_rows),('_relations.csv',relation_rows)]:
        output = prefix.with_name(prefix.name+suffix)
        with output.open('w', encoding='utf-8-sig',newline='') as f:
            writer=csv.DictWriter(f,fieldnames=list(rows[0]))
            writer.writeheader(); writer.writerows(rows)
    prefix.with_suffix('.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in summary.items() if k not in ('duplicate_example_pairs','notes')},ensure_ascii=False,indent=2))


if __name__ == '__main__':
    main()
