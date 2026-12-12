"""Train PhoBERT-CRF with a resumable Colab checkpoint.

The repository's old best_model.pt contains model weights only. Use
--init_checkpoint once to warm-start from it; subsequent runs use --resume_from.
"""

import argparse
import math
import os
import random
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader
from tqdm import tqdm
from transformers import AutoConfig, AutoTokenizer, get_linear_schedule_with_warmup

from vphoberttagger.constant import LABEL_MAPPING, MODEL_MAPPING
from vphoberttagger.dataset import build_dataset
from vphoberttagger.processor import NerFeatures
from vphoberttagger.trainer import validate


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data_dir', default='./Dataset')
    parser.add_argument('--output_dir', default='./outputs/resume')
    parser.add_argument(
        '--model_name_or_path',
        default='vinai/phobert-base'
    )
    parser.add_argument(
        '--model_arch',
        choices=['crf', 'softmax'],
        default='crf'
    )
    parser.add_argument('--init_checkpoint', help='Old model-only best_model.pt; warm start, not exact resume')
    parser.add_argument('--resume_from', help='Full last_state.pt created by this script')
    parser.add_argument('--epochs', type=int, default=2, help='Epochs in this run; fixed when resuming')
    parser.add_argument('--train_batch_size', type=int, default=16)
    parser.add_argument('--eval_batch_size', type=int, default=16)
    parser.add_argument('--max_seq_length', type=int, default=256)
    parser.add_argument('--learning_rate', type=float, default=2e-5)
    parser.add_argument('--classifier_learning_rate', type=float, default=1e-3)
    parser.add_argument('--warmup_proportion', type=float, default=0.1)
    parser.add_argument('--weight_decay', type=float, default=0.01)
    parser.add_argument('--adam_epsilon', type=float, default=1e-6)
    parser.add_argument('--max_grad_norm', type=float, default=1.0)
    parser.add_argument('--early_stop', type=int, default=3)
    parser.add_argument('--save_every_steps', type=int, default=2000)
    parser.add_argument('--seed', type=int, default=42)
    parser.add_argument('--overwrite_data', action='store_true')
    parser.add_argument('--run_test', action='store_true')
    args = parser.parse_args()
    if args.init_checkpoint and args.resume_from:
        parser.error('Choose either --init_checkpoint or --resume_from.')
    if args.epochs < 1 or args.save_every_steps < 1:
        parser.error('--epochs and --save_every_steps must be positive.')
    if args.model_name_or_path not in MODEL_MAPPING or args.model_arch not in MODEL_MAPPING[args.model_name_or_path]:
        parser.error(f'Unsupported model/architecture: {args.model_name_or_path} / {args.model_arch}')
    return args


def save_atomic(data, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.tmp')
    torch.save(data, temporary)
    os.replace(temporary, path)


def rng_state():
    return {
        'python': random.getstate(),
        'numpy': np.random.get_state(),
        'torch': torch.get_rng_state(),
        'cuda': torch.cuda.get_rng_state_all() if torch.cuda.is_available() else None,
    }


def restore_rng(state):
    random.setstate(state['python'])
    np.random.set_state(state['numpy'])
    torch.set_rng_state(state['torch'])
    if state['cuda'] is not None and torch.cuda.is_available():
        torch.cuda.set_rng_state_all(state['cuda'])


def epoch_batches(size, batch_size, seed, epoch, start_batch=0):
    generator = torch.Generator().manual_seed(seed + epoch)
    order = torch.randperm(size, generator=generator).tolist()
    batches = [order[pos:pos + batch_size] for pos in range(0, size, batch_size)]
    return batches[start_batch:]


def make_loader(dataset, batch_size, seed, batches=None):
    options = {'num_workers': 0, 'generator': torch.Generator().manual_seed(seed)}
    collate = getattr(dataset, 'collate', None)
    if collate is not None:
        options['collate_fn'] = collate
    if batches is None:
        return DataLoader(dataset, batch_size=batch_size, **options)
    return DataLoader(dataset, batch_sampler=batches, **options)


def main():
    args = arguments()
    state = None
    if args.resume_from:
        state = torch.load(args.resume_from, map_location='cpu', weights_only=False)
        if state.get('format') != 'legal-ner-resume-v1':
            raise ValueError('This is not a full resume checkpoint. Use --init_checkpoint for old best_model.pt.')
        stored = state['run_args']
        current = vars(args)
        for name, value in stored.items():
            if name != 'resume_from':
                current[name] = value
        args = argparse.Namespace(**current)
        print(f"Resuming epoch {state['epoch']} at batch {state['next_batch']} (global step {state['global_step']}).", flush=True)

    print(f'Run arguments: {args}', flush=True)

    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)
    device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    print(f'Device: {device}; training output: {args.output_dir}', flush=True)

    labels = LABEL_MAPPING['pap_ner']['label2id']
    # Old repository caches contain NerFeatures objects. Only load caches made by
    # this trusted project; PyTorch >=2.6 otherwise rejects this class by default.
    torch.serialization.add_safe_globals([NerFeatures])
    tokenizer = AutoTokenizer.from_pretrained(
        args.model_name_or_path,
        use_fast=True,
    )
    dataset_options = dict(data_dir=args.data_dir, tokenizer=tokenizer,
                           label2id=labels, header=LABEL_MAPPING['pap_ner']['header'],
                           max_seq_len=args.max_seq_length, device=device,
                           use_crf=True, overwrite_data=args.overwrite_data)
    train_data = build_dataset(dtype='train', **dataset_options)
    dev_data = build_dataset(dtype='dev', **dataset_options)
    steps_per_epoch = math.ceil(len(train_data) / args.train_batch_size)
    total_steps = steps_per_epoch * args.epochs

    config = AutoConfig.from_pretrained(args.model_name_or_path,
                                        num_labels=len(labels), finetuning_task='pap_ner')
    model_class = MODEL_MAPPING[args.model_name_or_path][args.model_arch]
    model = model_class.from_pretrained(args.model_name_or_path, config=config)
    if args.model_arch == "crf":
        model.crf.reset_parameters()  # The new CRF head starts from fresh transition weights.
    model.resize_token_embeddings(len(tokenizer))
    model.to(device)

    if args.init_checkpoint:
        old = torch.load(args.init_checkpoint, map_location='cpu', weights_only=False)
        if old.get('classes', labels) != labels:
            raise ValueError('Label mapping differs from the old checkpoint.')
        model.load_state_dict(old['model'])
        print('Loaded old model weights. Optimizer and scheduler start anew because the old file does not contain them.', flush=True)
        del old

    no_decay = ('bias', 'LayerNorm.weight', 'LayerNorm.bias')
    encoder = list(model.base_model.named_parameters())
    ##
    head = list(model.classifier.parameters())
    if args.model_arch == "crf":
        head += list(model.crf.parameters())
    ##
    optimizer = torch.optim.AdamW([
        {'params': [p for n, p in encoder if not any(key in n for key in no_decay)],
         'weight_decay': args.weight_decay},
        {'params': [p for n, p in encoder if any(key in n for key in no_decay)],
         'weight_decay': 0.0},
        {'params': head, 'lr': args.classifier_learning_rate,
         'weight_decay': args.weight_decay},
    ], lr=args.learning_rate, eps=args.adam_epsilon)
    scheduler = get_linear_schedule_with_warmup(
        optimizer, num_warmup_steps=int(args.warmup_proportion * total_steps),
        num_training_steps=total_steps)

    epoch = next_batch = global_step = stale_epochs = 0
    best_f1 = -1.0
    if state is not None:
        model.load_state_dict(state['model'])
        optimizer.load_state_dict(state['optimizer'])
        scheduler.load_state_dict(state['scheduler'])
        epoch, next_batch = state['epoch'], state['next_batch']
        global_step, stale_epochs, best_f1 = (state['global_step'],
                                              state['stale_epochs'], state['best_f1'])
        restore_rng(state['rng'])
        del state

    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    run_args = vars(args).copy()

    def save_progress(at_epoch, at_batch):
        save_atomic({
            'format': 'legal-ner-resume-v1', 'run_args': run_args,
            'model': model.state_dict(), 'optimizer': optimizer.state_dict(),
            'scheduler': scheduler.state_dict(), 'rng': rng_state(),
            'epoch': at_epoch, 'next_batch': at_batch,
            'global_step': global_step, 'stale_epochs': stale_epochs,
            'best_f1': best_f1,
        }, output_dir / 'last_state.pt')
        print(f'Saved resume state: epoch {at_epoch}, next batch {at_batch}, step {global_step}', flush=True)

    dev_loader = make_loader(dev_data, args.eval_batch_size, args.seed + 900000)
    for epoch in range(epoch, args.epochs):
        if stale_epochs >= args.early_stop:
            print('Early stopping reached.', flush=True)
            break
        first_batch = next_batch
        remaining = epoch_batches(len(train_data), args.train_batch_size,
                                  args.seed, epoch, first_batch)
        train_loader = make_loader(train_data, args.train_batch_size,
                                   args.seed + epoch + 100000, remaining)
        model.train()
        try:
            for batch_index, batch in enumerate(tqdm(train_loader, desc=f'TRAIN epoch {epoch}'),
                                                 start=first_batch):
                optimizer.zero_grad(set_to_none=True)
                loss = model(**batch).loss
                loss.backward()
                torch.nn.utils.clip_grad_norm_(model.parameters(), args.max_grad_norm)
                optimizer.step()
                scheduler.step()
                global_step += 1
                next_batch = batch_index + 1
                if global_step % args.save_every_steps == 0:
                    save_progress(epoch, next_batch)
        except KeyboardInterrupt:
            save_progress(epoch, next_batch)
            print('Stopped cleanly. Run again with --resume_from to continue.', flush=True)
            return

        metrics = validate(model=model, task='pap_ner', iterator=dev_loader,
                           cur_epoch=epoch, is_test=False, output_dir=output_dir)
        if metrics is None:
            raise RuntimeError('Validation returned no metrics.')
        _, accuracy, f1 = metrics
        print(f'Finished epoch {epoch + 1}/{args.epochs}: dev accuracy={accuracy:.4f}, dev macro F1={f1:.4f}', flush=True)
        if f1 > best_f1:
            best_f1 = f1
            stale_epochs = 0
            checkpoint_args = argparse.Namespace(
                task='pap_ner',
                model_name_or_path=args.model_name_or_path,
                model_arch=args.model_arch,
                max_seq_length=args.max_seq_length,
                label2id=labels
            )
            save_atomic({'model': model.state_dict(), 'classes': labels,
                         'args': checkpoint_args}, output_dir / 'best_model.pt')
        else:
            stale_epochs += 1
        next_batch = 0
        save_progress(epoch + 1, 0)

    if args.run_test and (output_dir / 'best_model.pt').exists():
        best = torch.load(output_dir / 'best_model.pt', map_location='cpu', weights_only=False)
        model.load_state_dict(best['model'])
        test_data = build_dataset(dtype='test', **dataset_options)
        test_loader = make_loader(test_data, args.eval_batch_size, args.seed + 1000000)
        validate(model=model, task='pap_ner', iterator=test_loader,
                 cur_epoch=0, is_test=True, output_dir=output_dir)


if __name__ == '__main__':
    main()
