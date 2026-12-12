"""CRF token taggers for multilingual BERT and multilingual DeBERTa-v3."""

import torch
from torchcrf import CRF
from transformers import BertForTokenClassification, DebertaV2ForTokenClassification

from .base import NerOutput


class _WordLevelCrf:
    """Align the encoder's subwords to dataset words before CRF decoding."""

    def _tag_words(self, hidden, labels, valid_ids, label_masks):
        if valid_ids is None or label_masks is None:
            raise ValueError("valid_ids and label_masks are required for CRF tagging")
        batch = torch.arange(hidden.size(0), device=hidden.device).unsqueeze(1)
        words = hidden[batch, valid_ids]
        emissions = self.classifier(self.dropout(words))
        mask = label_masks.bool()
        tags = self.crf.decode(emissions, mask=mask)
        if labels is None:
            return NerOutput(tags=tags)
        loss = -self.crf(emissions, labels, mask=mask)
        return NerOutput(loss=loss, tags=tags)


class MBertCrf(_WordLevelCrf, BertForTokenClassification):
    def __init__(self, config):
        super().__init__(config)
        self.crf = CRF(config.num_labels, batch_first=True)

    def forward(self, input_ids, token_type_ids=None, attention_mask=None,
                labels=None, valid_ids=None, label_masks=None):
        hidden = self.bert(input_ids=input_ids, token_type_ids=token_type_ids,
                           attention_mask=attention_mask)[0]
        return self._tag_words(hidden, labels, valid_ids, label_masks)


class MDebertaCrf(_WordLevelCrf, DebertaV2ForTokenClassification):
    def __init__(self, config):
        super().__init__(config)
        self.crf = CRF(config.num_labels, batch_first=True)

    def forward(self, input_ids, token_type_ids=None, attention_mask=None,
                labels=None, valid_ids=None, label_masks=None):
        hidden = self.deberta(input_ids=input_ids, token_type_ids=token_type_ids,
                              attention_mask=attention_mask)[0]
        return self._tag_words(hidden, labels, valid_ids, label_masks)
