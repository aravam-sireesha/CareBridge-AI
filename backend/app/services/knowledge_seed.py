"""Load (or refresh) the default CareBridge knowledge base. Safe to run repeatedly."""
from sqlalchemy.orm import Session

from ..knowledge.default_kb import ENTRIES, with_keywords
from ..models import KnowledgeBase
from . import embeddings

LEGACY_TITLES = {
    "How retrieval GraphRAG and corrective RAG work": "How retrieval and grounded answers work",
}


def load_defaults(db: Session, embed: bool = True) -> dict:
    existing = {e.title: e for e in db.query(KnowledgeBase).filter(KnowledgeBase.organization_id.is_(None)).all()}
    added = updated = 0
    for old_title, title in LEGACY_TITLES.items():
        old = existing.pop(old_title, None)
        if old is not None:
            row = existing.get(title, old)
            row.title = title
            row.source = "CareBridge guide"
            row.content = with_keywords(title, next(content for name, _, content in ENTRIES if name == title))
            row.embedding = None
            row.embedding_model = None
            existing[title] = row
            if old is not row:
                db.delete(old)
            updated += 1
    for title, source, content in ENTRIES:
        stored = with_keywords(title, content)
        row = existing.get(title)
        if row is None:
            db.add(KnowledgeBase(title=title, content=stored, source=source, organization_id=None))
            added += 1
        elif row.source == source and row.content != stored:
            row.content, row.source, row.embedding, row.embedding_model = stored, source, None, None
            updated += 1
    db.commit()
    embedded, dense_error = 0, None
    if embed:
        try:
            embedded = embeddings.embed_missing_entries(db)
        except Exception as exc:  # no sentence-transformers / no model files: keyword + n-gram retrieval still works
            db.rollback()
            dense_error = str(exc)[:200]
    current_model = embeddings.model_id()
    total_embedded = (
        db.query(KnowledgeBase).filter(
            KnowledgeBase.embedding.isnot(None), KnowledgeBase.embedding_model == current_model
        ).count() if current_model else 0
    )
    return {"added": added, "updated": updated, "total": len(ENTRIES), "embedded_now": embedded,
            "embedded_total": total_embedded, "dense_available": total_embedded > 0, "dense_error": dense_error}
