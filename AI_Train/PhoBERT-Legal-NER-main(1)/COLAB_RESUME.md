# Phân công huấn luyện trên Google Colab

Bốn người dùng chung mã nguồn và Dataset, mỗi người train một mô hình vào thư mục output riêng. XLM-R đã huấn luyện và được giữ nguyên trong `outputs/xlmr_original_b16`.

## Chuẩn bị ở mỗi phiên Colab

Thêm lối tắt thư mục Drive được chia sẻ `PhoBERT-Legal-NER-main` vào My Drive; bật GPU trong Runtime. Nếu lối tắt có tên khác, sửa dòng `%cd`.

```python
from google.colab import drive
drive.mount(''/content/drive'')
%cd /content/drive/MyDrive/PhoBERT-Legal-NER-main
!test -f resume_train.py && test -f Dataset/train_data.txt && echo "Đã thấy code và dữ liệu"
!pip install -r requirements.txt
!mkdir -p /content/legal_ner_dataset
!cp Dataset/*_data.txt /content/legal_ner_dataset/
!nvidia-smi
```

Chép Dataset vào ổ tạm Colab giúp cache xử lý không chiếm dung lượng Drive. Khi có runtime mới, **chạy lại phần chuẩn bị trước khi resume**. Các checkpoint vẫn lưu trực tiếp trên Drive. Không để hai phiên cùng ghi một thư mục output. Cả bốn dùng seed 42, độ dài 256, tối đa 5 epoch để so sánh. Đây là các lần train mới: không dùng `--init_checkpoint`.

## Người 1 — PhoBERT + CRF

Train mới:

```python
!python resume_train.py --model_name_or_path vinai/phobert-base --model_arch crf --data_dir /content/legal_ner_dataset --output_dir ./outputs/phobert_crf --epochs 5 --train_batch_size 16 --eval_batch_size 16 --max_seq_length 256 --early_stop 3 --save_every_steps 2000 --seed 42
```

Resume nếu ngắt phiên (sau khi chạy lại phần chuẩn bị):

```python
!python resume_train.py --resume_from ./outputs/phobert_crf/last_state.pt
```

Test checkpoint tốt nhất:

```python
!python main.py test --data_dir /content/legal_ner_dataset --model_path ./outputs/phobert_crf/best_model.pt --batch_size 16 --num_worker 0
```

## Người 2 — mBERT + CRF

Train mới:

```python
!python resume_train.py --model_name_or_path google-bert/bert-base-multilingual-cased --model_arch crf --data_dir /content/legal_ner_dataset --output_dir ./outputs/mbert_crf --epochs 5 --train_batch_size 16 --eval_batch_size 16 --max_seq_length 256 --early_stop 3 --save_every_steps 2000 --seed 42
```

Resume:

```python
!python resume_train.py --resume_from ./outputs/mbert_crf/last_state.pt
```

Test:

```python
!python main.py test --data_dir /content/legal_ner_dataset --model_path ./outputs/mbert_crf/best_model.pt --batch_size 16 --num_worker 0
```

## Người 3 — mDeBERTa-v3 + CRF

Train mới:

```python
!python resume_train.py --model_name_or_path microsoft/mdeberta-v3-base --model_arch crf --data_dir /content/legal_ner_dataset --output_dir ./outputs/mdeberta_crf --epochs 5 --train_batch_size 8 --eval_batch_size 8 --max_seq_length 256 --early_stop 3 --save_every_steps 2000 --seed 42
```

Resume:

```python
!python resume_train.py --resume_from ./outputs/mdeberta_crf/last_state.pt
```

Test:

```python
!python main.py test --data_dir /content/legal_ner_dataset --model_path ./outputs/mdeberta_crf/best_model.pt --batch_size 8 --num_worker 0
```

Nếu mDeBERTa thiếu VRAM ngay lúc khởi đầu, dùng batch 4 và thư mục output mới, ví dụ `outputs/mdeberta_crf_b4`. Không thay batch size khi resume checkpoint cũ.

## Người 4 — PhoBERT + Softmax (không CRF)

Train mới:

```python
!python resume_train.py --model_name_or_path vinai/phobert-base --model_arch softmax --data_dir /content/legal_ner_dataset --output_dir ./outputs/phobert_softmax --epochs 5 --train_batch_size 16 --eval_batch_size 16 --max_seq_length 256 --early_stop 3 --save_every_steps 2000 --seed 42
```

Resume:

```python
!python resume_train.py --resume_from ./outputs/phobert_softmax/last_state.pt
```

Test:

```python
!python main.py test --data_dir /content/legal_ner_dataset --model_path ./outputs/phobert_softmax/best_model.pt --batch_size 16 --num_worker 0
```

## Lưu ý

`last_state.pt` chứa model, optimizer, scheduler và vị trí đang train; `best_model.pt` là checkpoint có dev F1 tốt nhất và dùng cho test. Chỉ chạy test một lần sau khi chọn xong checkpoint theo dev. Ghi lại F1 dev/test, batch size, số epoch và phiên bản code. Khi runtime bị ngắt, các batch sau lần lưu `last_state.pt` gần nhất có thể phải chạy lại. Không chạy lệnh train mới vào thư mục đã có checkpoint vì sẽ ghi đè.

Predict dùng VnCoreNLP đã có trong thư mục dự án. Các lệnh sau dành cho terminal tương tác trên máy cá nhân hoặc terminal Colab:

```bash
python main.py predict --model_path ./outputs/phobert_crf/best_model.pt
python main.py predict --model_path ./outputs/mbert_crf/best_model.pt
python main.py predict --model_path ./outputs/mdeberta_crf/best_model.pt
python main.py predict --model_path ./outputs/phobert_softmax/best_model.pt
```

Notebook Colab có thể không hỗ trợ nhập `Enter text` từ tiến trình con `!python`; nếu vậy hãy dùng terminal tương tác. Các lệnh train và test trong notebook vẫn chạy bình thường.

