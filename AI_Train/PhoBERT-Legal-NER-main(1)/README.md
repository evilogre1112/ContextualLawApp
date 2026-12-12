# <div align="center">🏛️ PhoBERT-CRF cho PAP_NER</div>

<div align="center">

[![Paper: PLOS ONE](https://img.shields.io/badge/Paper-PLOS%20ONE-blue.svg)](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0353166)
[![DOI: 10.1371/journal.pone.0353166](https://img.shields.io/badge/DOI-10.1371%2Fjournal.pone.0353166-brightgreen.svg)](https://doi.org/10.1371/journal.pone.0353166)
[![Dataset: Zenodo](https://img.shields.io/badge/Dataset-Zenodo-orange.svg)](https://doi.org/10.5281/zenodo.18044019)
[![License: CC BY 4.0](https://img.shields.io/badge/License-CC%20BY%204.0-lightgrey.svg)](https://creativecommons.org/licenses/by/4.0/)

</div>

Mô hình học sâu kết hợp **PhoBERT (Semantic Engine)** và **CRF (Structural Engine)** để nhận diện thực thể có tên (NER) chuyên sâu cho thủ tục hành chính công và văn bản pháp luật tiếng Việt. Nghiên cứu và bộ dữ liệu được công bố chính thức trên tạp chí **PLOS ONE**: 

> 📄 **Paper:** [*PAP_NER: A large-scale vietnamese administrative named entity recognition corpus and hybrid deep learning architecture*](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0353166)  
> 🔗 **DOI:** [10.1371/journal.pone.0353166](https://doi.org/10.1371/journal.pone.0353166)

---

## 🏗️ Kiến trúc mô hình (Dual-Engine Architecture)

```text
                  Input Sentence (Văn bản hành chính)
                               │
                               ▼
        Vietnamese Word Segmentation & BPE Subwords
                               │
                               ▼
               ┌───────────────────────────────┐
               │    Semantic Engine: PhoBERT   │  (vinai/phobert-base, 12 layers)
               │    Contextual Embeddings H    │  H ∈ ℝ^(n × 768)
               └───────────────┬───────────────┘
                               │
                               ▼
               ┌───────────────────────────────┐
               │    Linear / Emission Layer    │  (768 → 11 nhãn BIO)
               │    Emission Scores E          │  E ∈ ℝ^(n × 11)
               └───────────────┬───────────────┘
                               │
                               ▼
               ┌───────────────────────────────┐
               │   Structural Engine: CRF      │  (Học ma trận chuyển dịch A)
               │   Negative Log-Likelihood     │  (Forward Algorithm khi train)
               └───────────────┬───────────────┘
                               │
                               ▼
                     Viterbi Decoding (Inference)
                               │
                               ▼
                    Chuỗi nhãn BIO tối ưu
               (B-CQ, I-CQ, B-ĐT, B-VBPL, B-NG, B-SL, O)
```

---

## 📚 Bộ dữ liệu PAP_NER (`Dataset/`)

Dữ liệu được lưu trong thư mục `Dataset/` với cấu trúc:
```text
Dataset/
├── train_data.txt   (142,218 câu)
├── dev_data.txt     (10,305 câu)
├── test_data.txt    (10,278 câu)
├── docs.md          (Tài liệu mô tả chi tiết nhãn và thống kê)
└── img/             (Bảng thống kê Table 2 & Table 3)
```

### Hệ thống 11 nhãn thực thể BIO:
* **CQ (Cơ quan):** `B-CQ`, `I-CQ` (*UBND tỉnh, Sở Kế hoạch...*)
* **ĐT (Đối tượng):** `B-ĐT`, `I-ĐT` (*doanh nghiệp, công dân...*)
* **VBPL (Văn bản pháp luật):** `B-VBPL`, `I-VBPL` (*Nghị định 123/2020/NĐ-CP...*)
* **NG (Ngày giờ):** `B-NG`, `I-NG` (*15/03/2024, ngày 15 tháng 10 năm 2020...*)
* **SL (Số lượng):** `B-SL`, `I-SL` (*10 ngày, 5 triệu đồng, 100%...*)
* **O (Outside):** `O`

---

## 🚀 Cài đặt & Khởi chạy

### 1. Cài đặt thư viện:
```bash
pip install -r requirements.txt
```

### 2. Huấn luyện (Training):

Bốn mô hình nhóm đang chạy là PhoBERT + CRF, PhoBERT + Softmax (không CRF), mBERT + CRF và mDeBERTa-v3 + CRF. XLM-R đã có checkpoint nên không train lại. Xem [hướng dẫn Colab cho bốn thành viên](COLAB_RESUME.md) để chuẩn bị Drive, train mới, resume và test. Mỗi mô hình có thư mục kết quả riêng. Ví dụ PhoBERT + CRF:

```bash
python resume_train.py --model_name_or_path vinai/phobert-base --model_arch crf --data_dir ./Dataset --output_dir ./outputs/phobert_crf --epochs 5 --train_batch_size 16 --eval_batch_size 16 --max_seq_length 256 --early_stop 3 --save_every_steps 2000
```

### mBERT + CRF và mDeBERTa-v3 + CRF

Hai encoder đa ngôn ngữ này dùng cùng nhãn BIO và cùng tập `Dataset` với XLM-R. Chạy ở thư mục chứa `resume_train.py`; mỗi mô hình phải có thư mục output riêng. `mDeBERTa-v3` là phiên bản DeBERTa đa ngôn ngữ dùng ở đây. Cài dependencies trong `requirements.txt` trước khi chạy.

```bash
python resume_train.py --model_name_or_path google-bert/bert-base-multilingual-cased --model_arch crf --data_dir ./Dataset --output_dir ./outputs/mbert_crf --epochs 5 --train_batch_size 16 --eval_batch_size 16 --max_seq_length 256 --early_stop 3 --save_every_steps 2000
python resume_train.py --model_name_or_path microsoft/mdeberta-v3-base --model_arch crf --data_dir ./Dataset --output_dir ./outputs/mdeberta_crf --epochs 5 --train_batch_size 8 --eval_batch_size 8 --max_seq_length 256 --early_stop 3 --save_every_steps 2000
```

Nếu bị ngắt, dùng checkpoint đầy đủ của **đúng mô hình**:

```bash
python resume_train.py --resume_from ./outputs/mbert_crf/last_state.pt
python resume_train.py --resume_from ./outputs/mdeberta_crf/last_state.pt
```

Đánh giá và dự đoán sau khi đã train xong:

```bash
python main.py test --data_dir ./Dataset --model_path ./outputs/mbert_crf/best_model.pt --num_worker 0
python main.py predict --model_path ./outputs/mbert_crf/best_model.pt
python main.py test --data_dir ./Dataset --model_path ./outputs/mdeberta_crf/best_model.pt --num_worker 0
python main.py predict --model_path ./outputs/mdeberta_crf/best_model.pt
```

`best_model.pt` chỉ xuất hiện sau khi đánh giá xong một epoch. Cache dữ liệu được tách theo encoder, độ dài chuỗi và bộ nhãn để tránh dùng nhầm kết quả token hóa của mô hình khác.

### PhoBERT + Softmax (không CRF)

```bash
python resume_train.py --model_name_or_path vinai/phobert-base --model_arch softmax --data_dir ./Dataset --output_dir ./outputs/phobert_softmax --epochs 5 --train_batch_size 16 --eval_batch_size 16 --max_seq_length 256 --early_stop 3 --save_every_steps 2000
python resume_train.py --resume_from ./outputs/phobert_softmax/last_state.pt
python main.py test --data_dir ./Dataset --model_path ./outputs/phobert_softmax/best_model.pt --num_worker 0
python main.py predict --model_path ./outputs/phobert_softmax/best_model.pt
```

### 3. Đánh giá trên tập Test (Testing):
```bash
python main.py test --data_dir ./Dataset --model_path outputs/phobert_crf/best_model.pt
```

### 4. Dự đoán câu mới (Inference):
```bash
python main.py predict --model_path outputs/phobert_crf/best_model.pt
```

### 5. Giao diện Web Demo (Streamlit):
```bash
python main.py demo --model_path outputs/phobert_crf/best_model.pt
```

---

## 📖 Tài liệu kỹ thuật chi tiết (Documentation)

Hệ thống tài liệu chuyên sâu được lưu trữ tại thư mục [`docs/`](docs/):

| Nhóm tài liệu | File | Nội dung chính |
| :--- | :--- | :--- |
| **Kiến trúc hệ thống** | [`docs/model-architecture.md`](docs/model-architecture.md) | Phân tích chi tiết kiến trúc và nguyên lý hoạt động của mô hình |
| | [`docs/dual-engine-design.md`](docs/dual-engine-design.md) | Cơ chế phối hợp Dual-Engine: Semantic Engine + Structural Engine |
| | [`docs/architecture-overview.md`](docs/architecture-overview.md) | Sơ đồ luồng dữ liệu từ câu đầu vào đến chuỗi BIO |
| **Động cơ cốt lõi** | [`docs/semantic-engine.md`](docs/semantic-engine.md) | Cơ chế Self-Attention và trích xuất ngữ cảnh của PhoBERT |
| | [`docs/crf-mechanism.md`](docs/crf-mechanism.md) | Chi tiết tầng CRF: Transition Matrix, Forward Algorithm & Viterbi |
| **Quy trình dữ liệu** | [`docs/pipeline-workflow.md`](docs/pipeline-workflow.md) | Quy trình End-to-End từ tokenization đến inference |
| | [`docs/system-workflow.md`](docs/system-workflow.md) | Diễn giải luồng chạy toàn diện của hệ thống |
| | [`docs/input-formatting.md`](docs/input-formatting.md) | Định dạng input CoNLL, xử lý subwords và nhãn BIO |
| **Thực nghiệm & Dữ liệu** | [`docs/experiments-and-results.md`](docs/experiments-and-results.md) | Báo cáo kết quả huấn luyện, ma trận nhầm lẫn & metric F1/Accuracy |
| | [`Dataset/docs.md`](Dataset/docs.md) | Báo cáo cấu trúc và thống kê bộ ngữ liệu PAP_NER |

---

## 📑 Trích dẫn khoa học (Citation)

Nếu bạn sử dụng mã nguồn, kiến trúc mô hình hoặc bộ dữ liệu **PAP_NER** trong các công trình nghiên cứu khoa học, vui lòng trích dẫn bài báo chính thức:

```bibtex
@article{pap_ner_2026,
  title     = {PAP\_NER: A large-scale vietnamese administrative named entity recognition corpus and hybrid deep learning architecture},
  author    = {La, Dinh-Dien and Tran, Tien-Bang and Du, Ngoc-Huy and Dang, Ngoc-Hung and Phung, Trung-Nghia and Tran, Van-Khanh},
  journal   = {PLOS ONE},
  volume    = {21},
  number    = {7},
  pages     = {e0353166},
  year      = {2026},
  publisher = {Public Library of Science},
  doi       = {10.1371/journal.pone.0353166},
  url       = {https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0353166}
}
```


