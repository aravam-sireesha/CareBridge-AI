import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user, require_admin
from app import models, schemas
from app.services import audit, embeddings, live_facts, llm
from app.services.embeddings import embed_text
from app.services import kb_ingest, knowledge_seed, live_assistant, live_retrieval, rag, rag_hybrid

router = APIRouter(prefix="/assistant", tags=["assistant"])
logger = logging.getLogger(__name__)


MIN_KB_SCORE_WITH_LIVE = 0.3
LOW_CONFIDENCE_MESSAGE = (
    "I am not confident that the knowledge base answers this question, so I will not guess. The closest passages are "
    "listed below. Try rephrasing with specific words from the topic, or ask an administrator to add guidance on it."
)


def _retrieve_safely(db: Session, question: str, user: dict, organization_id, has_live: bool):
    """Knowledge-base retrieval. If the embedding model is down but live data can answer, carry on."""
    try:
        return rag.retrieve(
            db,
            question,
            top_k=3,
            organization_id=organization_id,
            global_only=user["role"] != "admin" and (
                user["role"] != "organization" or organization_id is None
            ),
        ), None
    except Exception as exc:  # embedding model missing / cannot load
        logger.exception("Assistant retrieval failed")
        if has_live:
            return [], "Policy search is unavailable right now; this answer uses live database data only."
        raise HTTPException(
            status_code=503,
            detail="The configured knowledge-search service is unavailable. Check the backend configuration and logs.",
        ) from exc


def _embed_entry(entry: models.KnowledgeBase) -> None:
    try:
        entry.embedding = embed_text(f"{entry.title or ''}. {entry.content or ''}")
        entry.embedding_model = embeddings.model_id()
    except embeddings.EmbeddingProviderError as exc:
        entry.embedding = None
        entry.embedding_model = None
        logger.warning("Knowledge entry saved for lexical search; vector indexing unavailable: %s", exc)


@router.post("/ask")
def ask(
    body: schemas.AssistantAsk,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not body.question or not body.question.strip():
        raise HTTPException(422, "question cannot be empty")

    question = body.question.strip()
    organization_id = user.get("organization_id")
    live_allowed = user["role"] != "volunteer"

    # 1) understand the question: intents, organizations / donors / categories it names, follow-ups
    effective = question
    follow_up_of = None
    entities = live_retrieval.detect_entities(db, user, question) if live_allowed else {"organizations": [], "donors": [], "categories": []}
    intents = live_assistant.classify(question) if live_allowed else []
    if live_allowed and not intents:
        previous = live_retrieval.resolve_follow_up(db, user, question)
        if previous:
            follow_up_of, effective = previous, f"{previous} {question}"
            entities = live_retrieval.detect_entities(db, user, effective)
            intents = live_assistant.classify(effective)
    if live_retrieval.has_entities(entities) and not intents:
        intents = ["health", "selection"]
        if entities["donors"] and not entities["organizations"] and not entities["categories"]:
            intents = ["selection"]
    if entities["donors"]:
        intents = sorted(set(intents) | {"selection"})

    # 2) live analysis + live record retrieval (both scoped to the asker's role)
    analysis = live_assistant.build_analysis(db, user, intents, focus=entities) if intents else None
    has_analysis = bool(analysis and live_assistant.has_content(analysis))
    records = live_retrieval.retrieve_records(db, user, effective) if live_allowed else []
    if not has_analysis:
        records = [r for r in records if r["score"] >= 0.3]  # stand-alone record answers need a clear match
    facts = live_facts.build(db, user, effective)
    has_live = has_analysis or bool(records) or bool(facts)

    # 3) policy knowledge base
    results, notice = _retrieve_safely(db, effective, user, organization_id, has_live)
    if has_live:
        results = [r for r in results if r["score"] >= MIN_KB_SCORE_WITH_LIVE]

    # 4) answer
    live_parts = []
    if has_analysis:
        live_parts.append(live_assistant.live_context_text(analysis))
    if facts:
        live_parts.append(facts["text"])
    if records:
        live_parts.append("LIVE RECORDS: " + " | ".join(r["content"] for r in records[:4]))
    live_context = "\n\n".join(live_parts) or None
    kb_answerable = bool(results and results[0].get("answerable", True))
    if live_context:
        answer, answer_mode = rag.generate_grounded_answer(question, results, live_context)
    elif results and not kb_answerable:
        # abstain instead of guessing: show the closest passages and say the match is weak
        answer, answer_mode = LOW_CONFIDENCE_MESSAGE, "low_confidence"
    else:  # unchanged call for policy-only questions
        answer, answer_mode = rag.generate_grounded_answer(question, results)
    if notice:
        answer = f"{answer}\n\n{notice}"

    live_sources = (analysis["sources"] if has_analysis else []) + (facts["sources"] if facts else [])
    history = models.AssistantMessage(
        user_id=user["id"],
        organization_id=organization_id,
        question=question,
        answer=answer,
        sources=results + [{**s, "id": None, "score": 1.0, "live": True} for s in live_sources] + records,
    )
    db.add(history)
    db.commit()
    db.refresh(history)

    return {
        "conversation_id": history.id,
        "question": body.question,
        "answer": answer,
        "matches": results,
        "confidence": ({"value": results[0].get("confidence", results[0]["score"]), "label": results[0].get("label"),
                        "answerable": kb_answerable, "threshold": rag_hybrid.threshold()} if results else None),
        "records": records,
        "live_sources": live_sources,
        "analysis": analysis if has_analysis else None,
        "follow_ups": live_assistant.follow_ups(analysis) if has_analysis else [],
        "focus": live_retrieval.focus_names(entities),
        "follow_up_of": follow_up_of,
        "answer_mode": answer_mode,
        "note": "Suggestions only. Review the cited source material and use administrator judgment.",
    }


@router.get("/insights")
def insights(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    """Real-time, role-scoped analysis for the assistant's live panel. Recomputed on every call."""
    if user["role"] == "volunteer":
        raise HTTPException(status_code=403, detail="Live insights are not available for volunteer accounts")
    return live_assistant.build_analysis(db, user, ["health", "selection", "snapshot"])


@router.get("/status")
def assistant_status(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    total = db.query(func.count(models.KnowledgeBase.id)).scalar() or 0
    embedded = (
        db.query(func.count(models.KnowledgeBase.id)).filter(models.KnowledgeBase.embedding.isnot(None)).scalar() or 0
    )
    current_model = embeddings.model_id()
    current_embeddings = (
        db.query(func.count(models.KnowledgeBase.id))
        .filter(models.KnowledgeBase.embedding.isnot(None), models.KnowledgeBase.embedding_model == current_model)
        .scalar() or 0
    ) if current_model else 0
    return {
        "knowledge_entries": total,
        "embedded_entries": embedded,
        "current_embeddings": current_embeddings,
        "needs_indexing": max(total - current_embeddings, 0) if current_model else 0,
        "embedding_provider": embeddings.provider_name(),
        "embedding_model": current_model,
        "guide_entries_available": len(knowledge_seed.ENTRIES),
        "guide_entries_loaded": db.query(func.count(models.KnowledgeBase.id)).filter(
            models.KnowledgeBase.organization_id.is_(None), models.KnowledgeBase.title.in_([e[0] for e in knowledge_seed.ENTRIES])).scalar() or 0,
        "dense_vectors": current_embeddings > 0,
        "mode": "grounded_generation" if llm.config() else "retrieval_only",
    }


@router.post("/reindex")
def reindex(admin: dict = Depends(require_admin), db: Session = Depends(get_db)):
    """Index entries that are missing vectors or were embedded with a different provider/model."""
    try:
        count = embeddings.embed_missing_entries(db)
    except embeddings.EmbeddingProviderError as exc:
        db.rollback()
        logger.warning("Knowledge reindex unavailable: %s", exc)
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"embedded": count}


@router.get("/history")
def history(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(models.AssistantMessage)
    if user["role"] == "admin":
        pass
    elif user.get("organization_id") is not None:
        query = query.filter(models.AssistantMessage.organization_id == user["organization_id"])
    else:
        query = query.filter(models.AssistantMessage.user_id == user["id"])
    rows = query.order_by(models.AssistantMessage.created_at.desc()).limit(50).all()
    return [
        {
            "id": row.id,
            "question": row.question,
            "answer": row.answer,
            "matches": row.sources,
            "created_at": row.created_at,
        }
        for row in rows
    ]


@router.get("/knowledge", response_model=List[schemas.KnowledgeEntryOut])
def list_knowledge(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(models.KnowledgeBase)
    if user["role"] != "admin":
        organization_id = user.get("organization_id")
        if organization_id is None:
            raise HTTPException(status_code=403, detail="Knowledge base access requires an organization")
        query = query.filter(
            (models.KnowledgeBase.organization_id.is_(None))
            | (models.KnowledgeBase.organization_id == organization_id)
        )
    out = []
    for e in query.order_by(models.KnowledgeBase.updated_at.desc()).all():
        item = schemas.KnowledgeEntryOut.model_validate(e)
        item.content = rag_hybrid.split_hidden(e.content)[0]   # retrieval-only phrasings stay hidden
        out.append(item)
    return out


@router.post("/knowledge/seed-defaults")
def seed_default_knowledge(admin: dict = Depends(require_admin), db: Session = Depends(get_db)):
    """Load or refresh the built-in CareBridge guide (idempotent). Builds dense vectors too when the model is available."""
    result = knowledge_seed.load_defaults(db)
    audit.record_now(db, admin, "knowledge.defaults_loaded", detail={k: v for k, v in result.items() if k != "dense_error"})
    return result


@router.get("/gaps")
def knowledge_gaps(limit: int = Query(default=30, ge=1, le=100), admin: dict = Depends(require_admin), db: Session = Depends(get_db)):
    """Questions the assistant could not answer confidently: the to-do list for improving the knowledge base."""
    gaps: dict[str, dict] = {}
    for row in db.query(models.AssistantMessage).order_by(models.AssistantMessage.id.desc()).limit(500).all():
        sources = row.sources or []
        if any(s.get("live") for s in sources):
            continue  # answered from live data
        best = max((s.get("score") or 0 for s in sources), default=0.0)
        if best >= rag_hybrid.threshold():
            continue
        key = " ".join((row.question or "").lower().split())
        g = gaps.setdefault(key, {"question": row.question, "times": 0, "best_confidence": 0.0, "last_asked": row.created_at})
        g["times"] += 1
        g["best_confidence"] = round(max(g["best_confidence"], float(best)), 3)
    return sorted(gaps.values(), key=lambda g: (-g["times"], g["best_confidence"]))[:limit]


@router.post("/knowledge", response_model=schemas.KnowledgeEntryOut, status_code=status.HTTP_201_CREATED)
def create_knowledge(
    body: schemas.KnowledgeEntryCreate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] not in ("admin", "organization"):
        raise HTTPException(status_code=403, detail="Only organizations and administrators can add knowledge")
    if user["role"] == "organization" and not user.get("organization_id"):
        raise HTTPException(status_code=403, detail="Your account is not linked to an organization")
    title, content = body.title.strip(), body.content.strip()
    if not title or not content:
        raise HTTPException(status_code=422, detail="Title and content cannot be blank")
    if kb_ingest.screen_chunk(content):
        raise HTTPException(status_code=422, detail="Remove instruction-like text before saving trusted knowledge")
    entry = models.KnowledgeBase(
        title=title,
        content=content,
        source=body.source.strip() or None if body.source else None,
        organization_id=user.get("organization_id"),
    )
    _embed_entry(entry)
    db.add(entry)
    db.flush()
    audit.record(db, user, "knowledge.create", "knowledge_base", entry.id,
                 {"title": entry.title, "organization_id": entry.organization_id})
    db.commit()
    db.refresh(entry)
    return schemas.KnowledgeEntryOut.model_validate(entry)


@router.patch("/knowledge/{entry_id}", response_model=schemas.KnowledgeEntryOut)
def update_knowledge(
    entry_id: int,
    body: schemas.KnowledgeEntryUpdate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] not in ("admin", "organization"):
        raise HTTPException(status_code=403, detail="Only organizations and administrators can update knowledge")
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="At least one field must be provided")
    if any(key in changes and changes[key] is None for key in ("title", "content")):
        raise HTTPException(status_code=422, detail="Title and content cannot be cleared")
    entry = db.get(models.KnowledgeBase, entry_id)
    if entry is None or (
        user["role"] == "organization"
        and (not user.get("organization_id") or entry.organization_id != user["organization_id"])
    ):
        raise HTTPException(status_code=404, detail="Knowledge entry not found")
    if (entry.source or "").startswith("upload:"):
        raise HTTPException(status_code=409, detail="Update uploaded entries by re-uploading the source document")

    original_source = entry.source
    content_changed = "content" in changes
    title_changed = "title" in changes
    if content_changed:
        visible, hidden = rag_hybrid.split_hidden(entry.content or "")
        content = changes["content"].strip()
        if not content:
            raise HTTPException(status_code=422, detail="Content cannot be blank")
        if kb_ingest.screen_chunk(content):
            raise HTTPException(status_code=422, detail="Remove instruction-like text before saving trusted knowledge")
        entry.content = content + (f"\n\n{hidden}" if hidden else "")
    if title_changed:
        title = changes["title"].strip()
        if not title:
            raise HTTPException(status_code=422, detail="Title cannot be blank")
        entry.title = title
    if "source" in changes:
        source = changes["source"]
        if source is not None and source.strip().startswith("upload:"):
            raise HTTPException(status_code=422, detail="The upload: source prefix is reserved for document ingestion")
        entry.source = source.strip() or None if source else None
    if (content_changed or title_changed) and original_source == "CareBridge guide" and entry.source == "CareBridge guide":
        entry.source = "CareBridge guide (edited)"

    if content_changed or title_changed:
        _embed_entry(entry)
    audit.record(db, user, "knowledge.update", "knowledge_base", entry.id,
                 {"title": entry.title, "organization_id": entry.organization_id})
    db.commit()
    db.refresh(entry)
    result = schemas.KnowledgeEntryOut.model_validate(entry)
    result.content = rag_hybrid.split_hidden(entry.content or "")[0]
    return result


from typing import Optional as _Optional  # noqa: E402
from pydantic import BaseModel as _BaseModel, Field as _Field  # noqa: E402


class KnowledgeUpload(_BaseModel):
    filename: str = _Field(min_length=1, max_length=200)
    content: _Optional[str] = _Field(default=None, max_length=kb_ingest.MAX_CHARS)            # .txt / .md as text
    content_base64: _Optional[str] = _Field(default=None, max_length=14_000_000)             # .docx / .pdf as base64 (JSON cannot carry raw bytes)
    organization_id: _Optional[int] = None      # administrators only: which organization the document belongs to (empty = whole platform)


@router.post("/knowledge/upload")
def upload_knowledge(body: KnowledgeUpload, user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    """Ingest an approved .txt or .md document as searchable chunks. Safe to repeat: re-uploading the same file changes
    nothing, and an edited file replaces only the chunks that changed. Chunks that look like instructions aimed at the
    assistant are not stored and are reported back."""
    if user["role"] not in ("admin", "organization"):
        raise HTTPException(status_code=403, detail="Only organizations and administrators can add knowledge")
    if user["role"] == "organization":
        scope = user.get("organization_id")
        if scope is None or (body.organization_id is not None and body.organization_id != scope):
            raise HTTPException(status_code=403, detail="You can only add knowledge for your own organization")
    else:
        scope = body.organization_id
        if scope is not None and db.get(models.Organization, scope) is None:
            raise HTTPException(status_code=404, detail="Organization not found")
    if (body.content is None) == (body.content_base64 is None):
        raise HTTPException(status_code=422, detail="Send the file either as text or as base64, not both and not neither.")
    name, problem = kb_ingest.validate_upload(body.filename, "x")                              # the NAME first, before reading anything
    if problem:
        raise HTTPException(status_code=422, detail=problem)
    try:
        raw = body.content.encode("utf-8") if body.content is not None else __import__("base64").b64decode(body.content_base64, validate=True)
    except (ValueError, __import__("binascii").Error):
        raise HTTPException(status_code=422, detail="The file data is not valid.")
    try:
        text = kb_ingest.extract_text(name, raw)
    except kb_ingest.ExtractError as e:
        raise HTTPException(status_code=422, detail=e.args[0])
    name, problem = kb_ingest.validate_upload(name, text)                                      # then the extracted TEXT
    if problem:
        raise HTTPException(status_code=422, detail=problem)
    chunks = kb_ingest.chunk_document(text)
    if not chunks:
        raise HTTPException(status_code=422, detail="No readable text was found in this file.")
    flagged = [{"part": c.index + 1, "heading": c.heading, "patterns": hits} for c in chunks if (hits := kb_ingest.screen_chunk(c.text))]
    safe = [c for c in chunks if not kb_ingest.screen_chunk(c.text)]

    prefix = kb_ingest.source_prefix(name)
    q = db.query(models.KnowledgeBase).filter(models.KnowledgeBase.source.startswith(prefix, autoescape=True))
    q = q.filter(models.KnowledgeBase.organization_id.is_(None)) if scope is None else q.filter(models.KnowledgeBase.organization_id == scope)
    existing = q.all()
    plan = kb_ingest.plan([r.source for r in existing], safe, name)
    stale = set(plan.remove)
    for row in existing:
        if row.source in stale:
            db.delete(row)
    title = name.rsplit(".", 1)[0]
    for chunk in plan.add:
        entry = models.KnowledgeBase(title=f"{title}: {chunk.heading}" if chunk.heading else title, content=chunk.text,
                                     source=kb_ingest.source_for(name, chunk), organization_id=scope)
        _embed_entry(entry)
        db.add(entry)
    audit.record(db, user, "knowledge.upload", "knowledge_base", None,
                 {"file": name, "added": len(plan.add), "kept": len(plan.keep), "removed": len(plan.remove), "flagged": len(flagged), "scope": scope})
    db.commit()
    return {"file": name, "chunks": len(chunks), "added": len(plan.add), "unchanged": len(plan.keep), "removed": len(plan.remove),
            "flagged": flagged, "scope": "platform" if scope is None else f"organization {scope}",
            "message": "Nothing changed: this file was already up to date." if not (plan.add or plan.remove) else "Knowledge updated."}
