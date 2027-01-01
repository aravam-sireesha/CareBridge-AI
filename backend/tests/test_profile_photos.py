import zlib

import pytest

from app.services import profile_photos, storage


def _png_pixel(red: int) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        payload = kind + data
        crc = zlib.crc32(payload) & 0xFFFFFFFF
        return len(data).to_bytes(4, "big") + payload + crc.to_bytes(4, "big")

    header = (1).to_bytes(4, "big") + (1).to_bytes(4, "big") + bytes((8, 6, 0, 0, 0))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes((0, red, 20, 40, 255)))) + chunk(b"IEND", b"")


def test_profile_photos_are_private_files_that_survive_a_new_storage_handle(tmp_path):
    env = {"PROFILE_PHOTO_UPLOAD_DIR": str(tmp_path)}
    image = _png_pixel(60)

    key, content_type = profile_photos.save_profile_photo("donors", 14, "manual.png", "image/png", image, env)

    assert content_type == "image/png"
    assert (tmp_path / key).read_bytes() == image
    assert profile_photos.load_profile_photo(key, env) == (image, "image/png")
    profile_photos.delete_profile_photo(key, env)
    assert profile_photos.load_profile_photo(key, env) is None


def test_profile_photo_validation_rejects_wrong_extensions_and_oversized_images():
    image = _png_pixel(60)
    with pytest.raises(storage.UploadError, match="JPG, JPEG, PNG, or WebP"):
        profile_photos.validate_profile_photo("profile.txt", "image/png", image)
    with pytest.raises(storage.UploadError, match="do not match"):
        profile_photos.validate_profile_photo("profile.png", "image/jpeg", image)
    oversized = b"\x89PNG\r\n\x1a\n" + b"x" * profile_photos.MAX_PROFILE_PHOTO_BYTES
    with pytest.raises(storage.UploadError, match="too large"):
        profile_photos.validate_profile_photo("profile.png", "image/png", oversized)


def test_profile_photo_storage_rejects_paths_outside_the_managed_directory(tmp_path):
    with pytest.raises(ValueError, match="Invalid profile photo storage path"):
        profile_photos.load_profile_photo("../outside.png", {"PROFILE_PHOTO_UPLOAD_DIR": str(tmp_path)})
