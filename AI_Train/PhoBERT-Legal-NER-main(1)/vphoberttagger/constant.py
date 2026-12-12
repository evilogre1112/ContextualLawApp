from .helper import init_logger
from vphoberttagger.models import (
    PhoBertCrf, PhoBertSoftmax, XlmRobertaCrf, MBertCrf, MDebertaCrf
)
from .processor import (
    convert_word_segment_examples_features,
    convert_fast_tokenizer_examples_features,
)
from datetime import datetime


LOGGER = init_logger(datetime.now().strftime('%d%b%Y_%H-%M-%S.log'))

# PAP_NER Label scheme (11 BIO labels for Vietnamese e-Government & Legal entities)
LABEL2ID_PAP_NER = [
    'O',
    'B-CQ', 'I-CQ',
    'B-ĐT', 'I-ĐT',
    'B-VBPL', 'I-VBPL',
    'B-NG', 'I-NG',
    'B-SL', 'I-SL'
]

PROCESSOR_MAPPING = {
    "vinai/phobert-base": convert_word_segment_examples_features,
    "vinai/phobert-large": convert_word_segment_examples_features,
    "FacebookAI/xlm-roberta-base": convert_fast_tokenizer_examples_features,
    "google-bert/bert-base-multilingual-cased": convert_fast_tokenizer_examples_features,
    "microsoft/mdeberta-v3-base": convert_fast_tokenizer_examples_features,
}

MODEL_MAPPING = {
    "vinai/phobert-base": {
        "crf": PhoBertCrf,
        "softmax": PhoBertSoftmax,
    },
    "vinai/phobert-large": {
        "crf": PhoBertCrf,
        "softmax": PhoBertSoftmax,
    },
    "FacebookAI/xlm-roberta-base": {
        "crf": XlmRobertaCrf,
    },
    "google-bert/bert-base-multilingual-cased": {
        "crf": MBertCrf,
    },
    "microsoft/mdeberta-v3-base": {
        "crf": MDebertaCrf,
    },
}

SILVER_ENTITY_TYPES = [
    "so_hieu",
    "loai_van_ban",
    "co_quan_ban_hanh",
    "van_ban_lien_quan",
    "phan",
    "chuong",
    "muc",
    "dieu",
    "khoan",
    "diem",
    "tinh_trang_hieu_luc",
    "ngay_ban_hanh",
    "ngay_co_hieu_luc",
    "nguoi_ky",
    "chuc_danh_nguoi_ky",
    "linh_vuc",
    "nganh",
]

LABEL2ID_SILVER = ["O"] + [
    f"{prefix}-{entity_type}"
    for entity_type in SILVER_ENTITY_TYPES
    for prefix in ("B", "I")
]

LABEL_MAPPING = {
    'pap_ner': {
        'label2id': LABEL2ID_PAP_NER,
        'id2label': {idx: label for idx, label in enumerate(LABEL2ID_PAP_NER)},
        'header': ['token', 'pos', 'chunk', 'ner', 'tmp']
    }
}
LABEL_MAPPING["silver_ner"] = {
    "label2id": LABEL2ID_SILVER,
    "id2label": {
        index: label
        for index, label in enumerate(LABEL2ID_SILVER)
    },
    "header": ["token", "pos", "chunk", "ner", "tmp"],
}
