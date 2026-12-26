import hashlib
import hmac
import os
import uuid

from database.db import get_user_for_auth, insert_user
from exceptions import InvalidCredentialsError

SCRYPT_N = 2**14
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32
SALT_BYTES = 16


def hash_password(password: str) -> str:
    salt = os.urandom(SALT_BYTES)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
    )
    return f"scrypt${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    parts = stored_hash.split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    try:
        salt = bytes.fromhex(parts[1])
        expected = bytes.fromhex(parts[2])
    except ValueError:
        return False

    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=len(expected),
    )
    return hmac.compare_digest(derived, expected)


def _validate_credentials(username: str, password: str) -> tuple[str, str]:
    clean_username = username.strip() if isinstance(username, str) else ""
    if not clean_username:
        raise InvalidCredentialsError("Username cannot be empty or whitespace.")
    if not isinstance(password, str) or not password.strip():
        raise InvalidCredentialsError("Password cannot be empty or whitespace.")
    return clean_username, password


async def register(username: str, password: str) -> str:
    clean_username, clean_password = _validate_credentials(username, password)
    user_id = str(uuid.uuid4())
    password_hash = hash_password(clean_password)
    await insert_user(user_id=user_id, username=clean_username, password=password_hash)
    return user_id


async def login(username: str, password: str) -> tuple[str, str]:
    clean_username, clean_password = _validate_credentials(username, password)
    user_id, db_username, stored_hash = await get_user_for_auth(username=clean_username)
    if not verify_password(clean_password, stored_hash):
        raise InvalidCredentialsError()
    return user_id, db_username
