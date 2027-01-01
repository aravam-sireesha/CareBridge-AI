"""Admin-only upload and retrieval for manually supplied donor and volunteer photos."""
from __future__ import annotations

import base64
import binascii
import logging
import os

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..services import audit, profile_photos, storage
from .administration import active_admin

router = APIRouter(prefix="/admin", tags=["administration"])
logger = logging.getLogger(__name__)


class ProfilePhotoUpload(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    content_type: str = Field(min_length=1, max_length=80)
    data_base64: str = Field(min_length=1, max_length=7_000_000)


def _profile(db: Session, owner_type: str, profile_id: int):
    model = models.Donor if owner_type == "donors" else models.Volunteer
    profile = db.get(model, profile_id)
    if profile is None:
        raise HTTPException(status_code=404, detail=f"{owner_type[:-1].capitalize()} not found.")
    return profile


def _upload(owner_type: str, profile_id: int, body: ProfilePhotoUpload, admin: dict, db: Session) -> dict:
    profile = _profile(db, owner_type, profile_id)
    try:
        data = base64.b64decode(body.data_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=422, detail="The image file could not be read.") from None
    try:
        new_key, content_type = profile_photos.save_profile_photo(
            owner_type, profile_id, body.filename, body.content_type, data, os.environ
        )
    except storage.UploadError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except profile_photos.ProfilePhotoStorageError as exc:
        logger.exception("Profile photo upload failed for %s %s", owner_type, profile_id)
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    old_key = profile.profile_photo_path
    profile.profile_photo_path = new_key
    audit.record(db, admin, f"{owner_type[:-1]}.photo_uploaded", owner_type[:-1], profile_id,
                 {"content_type": content_type, "size": len(data)})
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        try:
            profile_photos.delete_profile_photo(new_key, os.environ)
        except profile_photos.ProfilePhotoStorageError:
            logger.exception("Could not remove an unreferenced profile photo after a database failure")
        logger.exception("Profile photo record update failed for %s %s", owner_type, profile_id)
        raise HTTPException(status_code=500, detail="The profile photo could not be saved.") from exc

    cleanup_pending = False
    if old_key:
        try:
            profile_photos.delete_profile_photo(old_key, os.environ)
        except profile_photos.ProfilePhotoStorageError:
            cleanup_pending = True
            logger.exception("Replaced profile photo cleanup failed for %s %s", owner_type, profile_id)
    return {"profile_photo_url": f"/admin/{owner_type}/{profile_id}/photo", "cleanup_pending": cleanup_pending}


def _remove(owner_type: str, profile_id: int, admin: dict, db: Session) -> dict:
    profile = _profile(db, owner_type, profile_id)
    old_key = profile.profile_photo_path
    if not old_key:
        raise HTTPException(status_code=404, detail="No profile photo has been uploaded.")
    profile.profile_photo_path = None
    audit.record(db, admin, f"{owner_type[:-1]}.photo_removed", owner_type[:-1], profile_id, {})
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Profile photo removal record update failed for %s %s", owner_type, profile_id)
        raise HTTPException(status_code=500, detail="The profile photo could not be removed.") from exc
    try:
        profile_photos.delete_profile_photo(old_key, os.environ)
    except profile_photos.ProfilePhotoStorageError:
        logger.exception("Removed profile photo cleanup failed for %s %s", owner_type, profile_id)
        return {"removed": True, "cleanup_pending": True}
    return {"removed": True, "cleanup_pending": False}


def _read(owner_type: str, profile_id: int, db: Session) -> Response:
    profile = _profile(db, owner_type, profile_id)
    if not profile.profile_photo_path:
        raise HTTPException(status_code=404, detail="No profile photo has been uploaded.")
    try:
        image = profile_photos.load_profile_photo(profile.profile_photo_path, os.environ)
    except (OSError, ValueError):
        logger.exception("Profile photo could not be read for %s %s", owner_type, profile_id)
        raise HTTPException(status_code=500, detail="The profile photo could not be loaded.") from None
    if image is None:
        raise HTTPException(status_code=404, detail="The uploaded profile photo is no longer available.")
    data, content_type = image
    return Response(content=data, media_type=content_type, headers={
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'inline; filename="profile-photo"',
    })


@router.post("/donors/{profile_id}/photo")
def upload_donor_photo(profile_id: int, body: ProfilePhotoUpload, admin: dict = Depends(active_admin),
                       db: Session = Depends(get_db)):
    return _upload("donors", profile_id, body, admin, db)


@router.get("/donors/{profile_id}/photo")
def get_donor_photo(profile_id: int, admin: dict = Depends(active_admin), db: Session = Depends(get_db)):
    return _read("donors", profile_id, db)


@router.delete("/donors/{profile_id}/photo")
def remove_donor_photo(profile_id: int, admin: dict = Depends(active_admin), db: Session = Depends(get_db)):
    return _remove("donors", profile_id, admin, db)


@router.post("/volunteers/{profile_id}/photo")
def upload_volunteer_photo(profile_id: int, body: ProfilePhotoUpload, admin: dict = Depends(active_admin),
                           db: Session = Depends(get_db)):
    return _upload("volunteers", profile_id, body, admin, db)


@router.get("/volunteers/{profile_id}/photo")
def get_volunteer_photo(profile_id: int, admin: dict = Depends(active_admin), db: Session = Depends(get_db)):
    return _read("volunteers", profile_id, db)


@router.delete("/volunteers/{profile_id}/photo")
def remove_volunteer_photo(profile_id: int, admin: dict = Depends(active_admin), db: Session = Depends(get_db)):
    return _remove("volunteers", profile_id, admin, db)
