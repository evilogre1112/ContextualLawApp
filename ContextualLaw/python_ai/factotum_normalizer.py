import logging
import os
from pathlib import Path
import re
import sys

logger = logging.getLogger(__name__)

_VI_ACCENT_CHARS = set(
    "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
    "ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ"
)
_TELEX_PATTERN = re.compile(
    r"(aw|aa|ee|oo|ow|uw|dd)[fsrxj]?|[aeiouy][fsrxj]\b",
    re.IGNORECASE,
)

_factotum_model = None
_load_attempted = False


def _resolve_model_path() -> Path | None:
    env_path = os.environ.get("FACTOTUM_MODEL_PATH")
    candidates = []
    if env_path:
        candidates.append(Path(env_path))
    here = Path(__file__).resolve().parent
    candidates.append(here / "models" / "factotum_law.ftm")
    candidates.append(Path(r"C:\Users\hello\ContextualLawApp\Factotum-main\output\factotum_law.ftm"))
    for p in candidates:
        if p.is_file():
            return p
    return None


def _ensure_factotum_import():
    try:
        from factotum import Factotum
        return Factotum
    except ImportError:
        fallback_src = Path(r"C:\Users\hello\ContextualLawApp\Factotum-main\src")
        if fallback_src.is_dir() and str(fallback_src) not in sys.path:
            sys.path.insert(0, str(fallback_src))
            from factotum import Factotum
            return Factotum
        raise


def get_factotum_model():
    global _factotum_model, _load_attempted
    if _factotum_model is not None or _load_attempted:
        return _factotum_model
    _load_attempted = True
    model_path = _resolve_model_path()
    if model_path is None:
        logger.warning("Không tìm thấy file mô hình factotum_law.ftm; bỏ qua bước chuẩn hóa Factotum.")
        return None
    try:
        Factotum = _ensure_factotum_import()
        _factotum_model = Factotum.load(model_path)
        logger.info("Đã nạp mô hình Factotum từ %s (%s)", model_path, _factotum_model.stats())
    except Exception as exc:
        logger.warning("Không thể nạp mô hình Factotum (%s): %s", model_path, exc)
        _factotum_model = None
    return _factotum_model


def is_unaccented(text: str) -> bool:
    letters = [c for c in text if c.isalpha()]
    if not letters:
        return False
    accented = sum(1 for c in letters if c in _VI_ACCENT_CHARS)
    return (accented / len(letters)) < 0.08


def has_telex(text: str) -> bool:
    if not is_unaccented(text):
        return False
    return any(_TELEX_PATTERN.search(tok) for tok in text.lower().split())


def _has_oov_token(text: str, model) -> bool:
    vocab = getattr(getattr(model, "engine", None), "real_vocab", None)
    if not vocab:
        return False
    tokens = [t for t in re.findall(r"[\w]+", text.lower()) if not t.isdigit()]
    # Chỉ coi là từ viết tắt/lỗi cần Factotum nếu từ đó không dấu và nằm ngoài từ điển
    return any(
        (not any(c in _VI_ACCENT_CHARS for c in t)) and (t not in vocab)
        for t in tokens
    )


def should_apply_factotum(text: str, model=None) -> bool:
    """Kích hoạt Factotum theo chế độ Smart+: thiếu dấu, gõ Telex thô, hoặc có từ ngoài từ điển (vd viết tắt 'stp')."""
    if not text or not text.strip():
        return False
    if is_unaccented(text) or has_telex(text):
        return True
    if model is not None and _has_oov_token(text, model):
        return True
    return False


def normalize_query_with_factotum(text: str) -> tuple[str, bool]:
    """Khôi phục dấu/viết tắt/chính tả ngầm cho truy vấn; trả về (normalized_text, applied)."""
    if not text or not text.strip():
        return text, False
    model = get_factotum_model()
    if model is None or not should_apply_factotum(text, model):
        return text, False
    restored = model.restore(text)
    if not restored or not restored.strip():
        return text, False
    return restored, True
