import json

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models import KnowledgeBase
from app.services import embeddings
from app.services import rag_hybrid


class _Response:
    def __init__(self, value):
        self.value = value

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self):
        return json.dumps(self.value).encode()


def test_openai_compatible_embedding_provider_uses_configured_model_and_timeout(monkeypatch):
    seen = {}
    monkeypatch.setenv("EMBEDDING_PROVIDER", "openai-compatible")
    monkeypatch.setenv("EMBEDDING_MODEL", "embed-test")
    monkeypatch.setenv("EMBEDDING_API_KEY", "private-test-key")
    monkeypatch.setenv("EMBEDDING_BASE_URL", "https://embeddings.example/v1")

    def fake_urlopen(request, timeout):
        seen["url"] = request.full_url
        seen["auth"] = request.get_header("Authorization")
        seen["body"] = json.loads(request.data)
        seen["timeout"] = timeout
        return _Response({"data": [{"embedding": [0.25, -0.5]}]})

    monkeypatch.setattr(embeddings, "urlopen", fake_urlopen)
    assert embeddings.embed_text("school resources") == [0.25, -0.5]
    assert seen == {
        "url": "https://embeddings.example/v1/embeddings",
        "auth": "Bearer private-test-key",
        "body": {"model": "embed-test", "input": "school resources"},
        "timeout": 15.0,
    }
    assert embeddings.model_id().startswith("openai-compatible:embed-test:")


def test_remote_embedding_errors_are_clear_and_do_not_return_invalid_vectors(monkeypatch):
    monkeypatch.setenv("EMBEDDING_PROVIDER", "openai-compatible")
    monkeypatch.setenv("EMBEDDING_BASE_URL", "https://embeddings.example/v1")
    monkeypatch.delenv("EMBEDDING_API_KEY", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    with pytest.raises(embeddings.EmbeddingProviderError, match="EMBEDDING_API_KEY"):
        embeddings.embed_text("knowledge")

    monkeypatch.setenv("EMBEDDING_API_KEY", "test")
    monkeypatch.setattr(embeddings, "urlopen", lambda *args, **kwargs: _Response({"data": [{"embedding": [float("nan")]}]}))
    with pytest.raises(embeddings.EmbeddingProviderError, match="provider failed"):
        embeddings.embed_text("knowledge")


def test_disabled_embedding_provider_has_a_clear_status_and_error(monkeypatch):
    monkeypatch.setenv("EMBEDDING_PROVIDER", "disabled")
    assert embeddings.model_id() is None
    with pytest.raises(embeddings.EmbeddingProviderError, match="Embeddings are disabled"):
        embeddings.embed_text("knowledge")


def test_stale_vectors_are_reindexed_and_not_used_for_dense_search(monkeypatch):
    engine = create_engine("sqlite://")
    KnowledgeBase.__table__.create(engine)
    with Session(engine) as db:
        entry = KnowledgeBase(title="School support", content="Education support for students.", source="Policy",
                              embedding=[1.0, 0.0], embedding_model="old-model")
        db.add(entry)
        db.commit()
        monkeypatch.setenv("EMBEDDING_PROVIDER", "local")
        monkeypatch.setenv("EMBEDDING_MODEL", "new-model")
        monkeypatch.setattr(embeddings, "embed_text", lambda text: [0.0, 1.0])
        assert embeddings.embed_missing_entries(db) == 1
        assert entry.embedding == [0.0, 1.0] and entry.embedding_model == "new-model"
    engine.dispose()

    stale = KnowledgeBase(id=1, title="School support", content="Education support for students.", source="Policy",
                          embedding=[1.0, 0.0], embedding_model="old-model")
    result = rag_hybrid.search([stale], "education support", [1.0, 0.0], embedding_model="new-model")
    assert result and result[0]["signals"]["dense"] == 0
