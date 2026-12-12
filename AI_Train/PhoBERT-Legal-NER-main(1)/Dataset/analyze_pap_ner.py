#!/usr/bin/env python3
"""Thống kê PAP_NER theo mẫu ngăn bởi dòng trống (5 cột/token).

Chạy: python analyze_pap_ner.py 'train_data(1).txt'
Chỉ dùng thư viện chuẩn Python. Ghi ra pap_ner_summary.csv và pap_ner_summary.json.
"""
import argparse
import collections
import csv
import json
from pathlib import Path

LABELS = ('ĐT', 'CQ', 'NG', 'VBPL', 'SL')


def iter_samples(path):
    """Mỗi dòng trống kết thúc một mẫu; cột: token, POS, chunk, NER1, NER2."""
    sample = []
    with open(path, 'r', encoding='utf-8-sig') as f:
        for no, line in enumerate(f, 1):
            line = line.strip()
            if not line:
                if sample:
                    yield sample
                    sample = []
                continue
            parts = line.split()
            if len(parts) != 5:
                raise ValueError(f'Dòng {no}: cần 5 cột, thấy {len(parts)}: {line[:100]}')
            sample.append(tuple(parts))
    if sample:
        yield sample


def entities(sample, column_index):
    """Tạo các (nhãn, chuỗi thực thể) từ 1 cột BIO.

    Tính mỗi B-X là một lượt thực thể, ghép các I-X liên tiếp.
    """
    category = None
    words = []
    for row in sample:
        token, tag = row[0], row[column_index]
        if tag.startswith('I-') and tag[2:] == category:
            words.append(token)
            continue
        if category is not None:
            yield category, ' '.join(words)
            category, words = None, []
        if tag.startswith('B-') or tag.startswith('I-'):
            # Nếu I xuất hiện sai cấu trúc, ghi nhận như bắt đầu chuỗi mới.
            category, words = tag[2:], [token]
    if category is not None:
        yield category, ' '.join(words)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('input', nargs='?', default='train_data(1).txt')
    p.add_argument('--output-prefix', default='pap_ner_summary')
    args = p.parse_args()
    original = collections.Counter()
    text_dedup = collections.Counter()
    annotated_dedup = collections.Counter()
    unique_mentions = set()
    num_samples = total_tokens = 0
    unique_texts, unique_annotations = set(), set()

    for sample in iter_samples(args.input):
        num_samples += 1
        total_tokens += len(sample)
        # Key nội dung KHÔNG có POS/chunk/NER; giữ nguyên chữ hoa và dấu gạch dưới.
        content_key = tuple(row[0] for row in sample)
        # Key toàn bộ token + POS + chunk + hai tầng BIO.
        annotation_key = tuple(sample)
        is_new_text = content_key not in unique_texts
        is_new_annotated = annotation_key not in unique_annotations
        if is_new_text:
            unique_texts.add(content_key)
        if is_new_annotated:
            unique_annotations.add(annotation_key)

        # Đếm riêng cột thứ 4, thứ 5 để tránh lẫn lộn.
        for col in (3, 4):
            layer = 'chinh' if col == 3 else 'bo_sung'
            for label, mention in entities(sample, col):
                key = (layer, label)
                original[key] += 1
                unique_mentions.add((label, mention))
                if is_new_text:
                    text_dedup[key] += 1
                if is_new_annotated:
                    annotated_dedup[key] += 1

    rows = []
    for label in LABELS:
        main_key, extra_key = ('chinh', label), ('bo_sung', label)
        rows.append({
            'Nhan': label,
            'Ban_dau_cot_4': original[main_key],
            'Sau_bo_trung_mau_cot_4': text_dedup[main_key],
            'Ban_dau_cot_5': original[extra_key],
            'Sau_bo_trung_mau_cot_5': text_dedup[extra_key],
            'Ban_dau_ca_hai_cot': original[main_key] + original[extra_key],
            'Sau_bo_trung_mau_ca_hai_cot': text_dedup[main_key] + text_dedup[extra_key],
        })
    sums = {key: sum(row[key] for row in rows) for key in rows[0] if key != 'Nhan'}
    rows.append({'Nhan': 'TONG', **sums})
    summary = {
        'file': Path(args.input).name,
        'total_samples': num_samples,
        'total_tokens': total_tokens,
        'unique_text_samples': len(unique_texts),
        'unique_full_annotated_samples': len(unique_annotations),
        'unique_label_and_entity_text_both_columns': len(unique_mentions),
        'rows': rows,
        'note': 'Loại trùng ở cấp MẪU; không loại các thực thể lặp trong những mẫu khác nhau.'
    }
    out = Path(args.output_prefix)
    with out.with_suffix('.csv').open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    out.with_suffix('.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
