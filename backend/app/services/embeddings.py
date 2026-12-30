"""Configurable embeddings with a local SentenceTransformer default."""
from __future__ import annotations

import json
import hashlib
import math
import os
from urllib.request import Request, urlopen

from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..models import KnowledgeBase

MODEL_NAME = "all-MiniLM-L6-v2"
_model = None
_loaded_model_name: str | None = None


class EmbeddingProviderError(RuntimeError):
    """Raised when the configured embedding provider cannot return a usable vector."""


def provider_name() -> str:
    return os.getenv("EMBEDDING_PROVIDER", "local").strip().lower() or "local"


def model_name() -> str:
    provider = provider_name()
    if provider == "local":
        return os.getenv("EMBEDDING_MODEL", MODEL_NAME).strip() or MODEL_NAME
    if provider == "openai-compatible":
        return os.getenv("EMBEDDING_MODEL", "text-embedding-3-small").strip() or "text-embedding-3-small"
    return ""


def model_id() -> str | None:
    model = model_name()
    if not model:
        return None
    if provider_name() == "local":
        return model
    return f"{provider_name()}:{model}:{hashlib.sha256(_remote_base_url().encode()).hexdigest()[:10]}"


def _remote_base_url() -> str:
    return (
        os.getenv("EMBEDDING_BASE_URL")
        or os.getenv("LLM_BASE_URL")
        or os.getenv("OPENAI_BASE_URL")
        or "https://api.openai.com/v1"
    ).rstrip("/")


def get_model():
    global _model, _loaded_model_name
    current_name = model_name()
    if _model is None or _loaded_model_name != current_name:
        try:
            from sentence_transformers import SentenceTransformer
            _model = SentenceTransformer(current_name)
        except Exception as exc:
            _model = None
            _loaded_model_name = None
            raise EmbeddingProviderError("The configured local embedding model is unavailable.") from exc
        _loaded_model_name = current_name
    return _model


def _remote_embedding(text: str) -> list[float]:
    base_url = _remote_base_url()
    api_key = os.getenv("EMBEDDING_API_KEY") or os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY")
    if not api_key:
        host = base_url.split("://", 1)[-1].split("/", 1)[0].split(":", 1)[0].lower()
        if host not in {"localhost", "127.0.0.1", "::1"}:
            raise EmbeddingProviderError(
                "Set EMBEDDING_API_KEY (or LLM_API_KEY) to use a remote openai-compatible embedding provider."
            )
        api_key = "local"
    try:
        timeout = max(1.0, min(float(os.getenv("EMBEDDING_TIMEOUT_SECONDS", "15")), 120.0))
    except ValueError as exc:
        raise EmbeddingProviderError("EMBEDDING_TIMEOUT_SECONDS must be a number.") from exc
    request = Request(
        f"{base_url}/embeddings",
        data=json.dumps({"model": model_name(), "input": text}).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            payload = json.loads(response.read())
        vector = payload["data"][0]["embedding"]
        if not isinstance(vector, list) or not vector:
            raise ValueError("Empty embedding vector")
        result = [float(value) for value in vector]
        if not all(math.isfinite(value) for value in result):
            raise ValueError("Embedding vector contains a non-finite value")
        return result
    except Exception as exc:
        raise EmbeddingProviderError("The configured remote embedding provider failed.") from exc


def embed_text(text: str) -> list[float]:
    provider = provider_name()
    if provider == "openai-compatible":
        return _remote_embedding(text)
    if provider != "local":
        raise EmbeddingProviderError(
            "Embeddings are disabled. Set EMBEDDING_PROVIDER to 'local' or 'openai-compatible'."
        )
    try:
        vector = get_model().encode(text)
        return vector.tolist() if hasattr(vector, "tolist") else list(vector)
    except EmbeddingProviderError:
        raise
    except Exception as exc:
        raise EmbeddingProviderError("The configured local embedding model failed.") from exc


def embed_missing_entries(db: Session) -> int:
    """Embed entries missing a vector or indexed with a different provider/model."""
    current_id = model_id()
    if current_id is None:
        raise EmbeddingProviderError("Embeddings are disabled.")
    rows = (
        db.query(KnowledgeBase)
        .filter(
            or_(
                KnowledgeBase.embedding.is_(None),
                KnowledgeBase.embedding_model.is_(None),
                KnowledgeBase.embedding_model != current_id,
            )
        )
        .all()
    )
    for row in rows:
        row.embedding = embed_text(f"{row.title or ''}\n{row.content or ''}")
        row.embedding_model = current_id
    db.commit()
    return len(rows)


def warm_up():
    if provider_name() == "local":
        get_model()
