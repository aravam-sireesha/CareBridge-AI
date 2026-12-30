import logging
import os
from datetime import date, datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..dependencies import get_current_user
from ..services import audit, storage
from ..services.paging import age_group

router = APIRouter()
logger = logging.getLogger(__name__)


def _can_view_children(user: dict) -> bool:
    return user["role"] in ("admin", "organization")


def _age_from_birth_date(birth_date: Optional[date]) -> Optional[int]:
    if birth_date is None:
        return None
    today = date.today()
    return today.year - birth_date.year - ((today.month, today.day) < (birth_date.month, birth_date.day))


def _response(child: models.Child, organization_name: Optional[str] = None) -> schemas.ChildOut:
    result = schemas.ChildOut.model_validate(child)
    result.organization_name = organization_name
    if child.date_of_birth is not None:
        result.age = _age_from_birth_date(child.date_of_birth)
    return result


def _list_response(child: models.Child) -> schemas.ChildListOut:
    result = schemas.ChildListOut.model_validate(child)
    if child.date_of_birth is not None:
        result.age = _age_from_birth_date(child.date_of_birth)
    return result


def _owned_child(db: Session, child_id: int, user: dict) -> models.Child:
    child = db.get(models.Child, child_id)
    if child is None or (user["role"] == "organization" and child.org_id != user.get("organization_id")):
        raise HTTPException(status_code=404, detail="Child not found")
    return child


def _years_ago(years: int) -> date:
    today = date.today()
    try:
        return today.replace(year=today.year - years)
    except ValueError:
        return today.replace(year=today.year - years, day=28)


@router.post("/", response_model=schemas.ChildOut, status_code=201)
def create_child(
    child: schemas.ChildCreate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not _can_view_children(user):
        raise HTTPException(status_code=403, detail="Only organization and admin accounts can manage child records")
    organization_id = child.org_id if user["role"] == "admin" else user.get("organization_id")
    if organization_id is None:
        raise HTTPException(status_code=422, detail="org_id is required")
    if user["role"] == "organization" and child.org_id not in (None, organization_id):
        raise HTTPException(status_code=404, detail="Organization not found")
    if db.get(models.Organization, organization_id) is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    data = child.model_dump(exclude={"org_id"})
    data["org_id"] = organization_id
    data["age"] = _age_from_birth_date(child.date_of_birth) if child.date_of_birth else child.age
    db_child = models.Child(**data)
    db.add(db_child)
    db.flush()
    audit.record(db, user, "child.created", "child", db_child.id, {"org_id": organization_id})
    db.commit()
    db.refresh(db_child)
    return _response(db_child, db.get(models.Organization, organization_id).name)


@router.get("/", response_model=None)
def list_children(
    view: Literal["full", "summary"] = "full",
    q: Optional[str] = Query(default=None, max_length=200),
    min_age: Optional[int] = Query(default=None, ge=0, le=25),
    max_age: Optional[int] = Query(default=None, ge=0, le=25),
    education_level: Optional[str] = Query(default=None, max_length=100),
    support_category: Optional[Literal[
        "food_nutrition", "education", "medical_assistance", "clothing", "books_stationery",
        "laptop_digital_learning", "transportation", "career_guidance", "other_support",
    ]] = None,
    status: Optional[Literal["active", "inactive", "reunited", "transferred"]] = None,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """The summary view is privacy-minimized; full lists still omit guardian contacts and health details."""
    if not _can_view_children(user):
        raise HTTPException(status_code=403, detail="Only organization and admin accounts can view child records")
    if min_age is not None and max_age is not None and min_age > max_age:
        raise HTTPException(status_code=422, detail="min_age cannot be greater than max_age")
    query = db.query(models.Child)
    if user["role"] == "organization":
        query = query.filter(models.Child.org_id == user.get("organization_id"))
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(or_(
            models.Child.full_name.ilike(term),
            models.Child.preferred_name.ilike(term),
            models.Child.interests.ilike(term),
            models.Child.skills.ilike(term),
            models.Child.academic_performance.ilike(term),
        ))
    if education_level:
        query = query.filter(models.Child.education_level.ilike(f"%{education_level.strip()}%"))
    if status:
        query = query.filter(models.Child.status == status)
    if min_age is not None:
        query = query.filter(or_(
            models.Child.date_of_birth <= _years_ago(min_age),
            and_(models.Child.date_of_birth.is_(None), models.Child.age >= min_age),
        ))
    if max_age is not None:
        query = query.filter(or_(
            models.Child.date_of_birth > _years_ago(max_age + 1),
            and_(models.Child.date_of_birth.is_(None), models.Child.age <= max_age),
        ))

    rows = query.order_by(models.Child.id.desc()).all()
    if support_category:
        rows = [c for c in rows if support_category in (c.support_categories or [])]
    if view == "summary":
        return [{"id": c.id, "org_id": c.org_id, "age_group": age_group(_age_from_birth_date(c.date_of_birth) if c.date_of_birth else c.age)} for c in rows]
    return [_list_response(c) for c in rows]


@router.get("/{child_id}", response_model=schemas.ChildOut)
def get_child(child_id: int, user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    if not _can_view_children(user):
        raise HTTPException(status_code=403, detail="Only organization and admin accounts can view child records")
    child = _owned_child(db, child_id, user)
    organization = db.get(models.Organization, child.org_id) if child.org_id is not None else None
    return _response(child, organization.name if organization else None)


@router.put("/{child_id}", response_model=schemas.ChildOut)
@router.patch("/{child_id}", response_model=schemas.ChildOut)
def update_child(
    child_id: int,
    payload: schemas.ChildUpdate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not _can_view_children(user):
        raise HTTPException(status_code=403, detail="Only organization and admin accounts can manage child records")
    child = _owned_child(db, child_id, user)
    if "org_id" in payload.model_fields_set:
        raise HTTPException(status_code=422, detail="Organization ownership cannot be changed through profile updates")
    changes = payload.model_dump(exclude_unset=True, exclude={"org_id"})
    if "age" in changes and child.date_of_birth is not None and "date_of_birth" not in changes:
        raise HTTPException(status_code=422, detail="Age is calculated from date of birth")
    if "status" in changes and changes["status"] is None:
        raise HTTPException(status_code=422, detail="Status cannot be empty")
    if "priority" in changes and changes["priority"] is None:
        raise HTTPException(status_code=422, detail="Priority cannot be empty")
    child_date = changes.get("date_of_birth", child.date_of_birth)
    if "date_of_birth" in changes:
        if child_date:
            changes["age"] = _age_from_birth_date(child_date)
        else:
            changes.pop("age", None)
    for field, value in changes.items():
        setattr(child, field, value)
    audit.record(db, user, "child.updated", "child", child.id, {"fields": sorted(changes)})
    db.commit()
    db.refresh(child)
    organization = db.get(models.Organization, child.org_id) if child.org_id is not None else None
    return _response(child, organization.name if organization else None)


@router.delete("/{child_id}", status_code=204)
def delete_child(child_id: int, user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    if not _can_view_children(user):
        raise HTTPException(status_code=403, detail="Only organization and admin accounts can manage child records")
    child = _owned_child(db, child_id, user)
    photos = db.query(models.StoredDocument).filter(
        models.StoredDocument.owner_type == "child",
        models.StoredDocument.owner_id == child_id,
        models.StoredDocument.deleted_at.is_(None),
    ).all()
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    for photo in photos:
        photo.deleted_at = now
    db.delete(child)
    try:
        audit.record(db, user, "child.deleted", "child", child_id, {"org_id": child.org_id})
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="This child has related records and cannot be deleted. Update the profile status instead.") from None
    if photos:
        try:
            store = storage.get_storage(os.environ)
            if store is not None:
                for photo in photos:
                    try:
                        store.delete(photo.object_key)
                    except storage.StorageUnavailable:
                        logger.warning("Could not remove private child photo object for child %s", child_id)
        except storage.StorageUnavailable:
            logger.warning("Could not access private storage while deleting child %s photos", child_id)
