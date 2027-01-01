"""Private, durable storage for manually uploaded donor and volunteer profile photos."""
from __future__ import annotations

import os
import re
import uuid
from pathlib import Path
from typing import Mapping, Optional

from . import storage

MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
EXTENSION_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}
_DEFAULT_DIR = Path(__file__).resolve().parents[2] / ".private_uploads" / "profile_photos"
_KEY_PATTERN = re.compile(r"^(donors|volunteers)/[1-9][0-9]*/[0-9a-f]{32}\.(jpg|png|webp)$")
_TYPE_BY_EXTENSION = {extension: content_type for extension, content_type in EXTENSION_TYPES.items() if extension != ".jpeg"}


class ProfilePhotoStorageError(RuntimeError):
    pass


def base_dir(env: Optional[Mapping[str, str]] = None) -> Path:
    configured = ((env or os.environ).get("PROFILE_PHOTO_UPLOAD_DIR") or "").strip()
    return Path(configured).resolve() if configured else _DEFAULT_DIR.resolve()


def _path_for(key: str, env: Optional[Mapping[str, str]] = None) -> Path:
    if not isinstance(key, str) or not _KEY_PATTERN.fullmatch(key):
        raise ValueError("Invalid profile photo storage path.")
    base = base_dir(env)
    candidate = (base / key).resolve()
    if base not in candidate.parents:
        raise ValueError("Invalid profile photo storage path.")
    return candidate


def validate_profile_photo(filename: object, declared_type: object, data: bytes) -> str:
    extension = Path(str(filename or "")).suffix.lower()
    expected_type = EXTENSION_TYPES.get(extension)
    if expected_type is None:
        raise storage.UploadError("Choose a JPG, JPEG, PNG, or WebP image.")
    if str(declared_type or "").lower().split(";")[0].strip() != expected_type:
        raise storage.UploadError("The file extension and image type do not match.")
    content_type, _ = storage.validate_upload(filename, expected_type, data, MAX_PROFILE_PHOTO_BYTES)
    if content_type not in ALLOWED_IMAGE_TYPES or content_type != expected_type:
        raise storage.UploadError("Choose a valid JPG, JPEG, PNG, or WebP image.")
    return content_type


def save_profile_photo(owner_type: str, owner_id: int, filename: object, declared_type: object, data: bytes,
                       env: Optional[Mapping[str, str]] = None) -> tuple[str, str]:
    if owner_type not in ("donors", "volunteers") or int(owner_id) < 1:
        raise ValueError("Invalid profile photo owner.")
    content_type = validate_profile_photo(filename, declared_type, data)
    key = f"{owner_type}/{int(owner_id)}/{uuid.uuid4().hex}{storage.EXT[content_type]}"
    target = _path_for(key, env)
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as uploaded:
            uploaded.write(bytes(data))
    except OSError as exc:
        raise ProfilePhotoStorageError("Profile photo storage is unavailable.") from exc
    return key, content_type


def load_profile_photo(key: str, env: Optional[Mapping[str, str]] = None) -> tuple[bytes, str] | None:
    target = _path_for(key, env)
    try:
        data = target.read_bytes()
    except FileNotFoundError:
        return None
    content_type = _TYPE_BY_EXTENSION[target.suffix.lower()]
    return data, content_type


def delete_profile_photo(key: str, env: Optional[Mapping[str, str]] = None) -> None:
    target = _path_for(key, env)
    try:
        target.unlink(missing_ok=True)
    except OSError as exc:
        raise ProfilePhotoStorageError("The profile photo could not be removed from storage.") from exc
