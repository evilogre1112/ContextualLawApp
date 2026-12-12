import json 
import random 
from pathlib import Path

root = Path(__file__).resolve().parent
dataset_dir = root/"Dataset_silver"
source = dataset_dir/"silver_dataset.jsonl"

def normalize_tag(tag):
    if tag.lower() == "o":
        return "O"
    prefix, entity_type = tag.split("-",1)
    return f"{prefix.upper()}-{entity_type}"

# Đọc từng bảng ghi trong file json 
rows = []
with source.open(encoding = "utf-8-sig") as file:
    for line in file:
        if line.strip(): 
            rows.append(json.loads(line))
if not rows:
    raise ValueError("file không có dữ liệu")

groups = {}
for row in rows :
    words = row["words"]
    tag = row["ner_tags"]
    if not words or len(words) != len(tag):
        raise ValueError(f"Bản ghi {row['id']} bị lỗi độ dài")
    if any(not word or any(c.isspace()for c in word) for word in words):
        raise ValueError(f"Bản ghi {row['id']} có từ rỗng hoặc chứa khoảng trắng")

    groups.setdefault(tuple(words),[]).append(row)
groups = list(groups.values())
random.Random(42).shuffle(groups)

train_end = int(len(groups) * 0.8)
dev_end = int(len(groups) * 0.9)

splits = {
    "train": groups[:train_end],
    "dev": groups[train_end:dev_end],
    "test": groups[dev_end:]
}

for split, selected_groups in splits.items():
    output = dataset_dir/f"{split}_data.txt"
    count = 0 
    with output.open("w", encoding = "utf-8") as file:
        for group in selected_groups:
            for row in group:
                for word, tag in zip(row["words"], row["ner_tags"]):
                    file.write(f"{word}\tX\tX\t{normalize_tag(tag)}\tX\n")
                file.write("\n")
                count += 1
    print(f"{output.name}: {count} bản ghi")
print("Chuyển dữ liệu hoàn tất")


