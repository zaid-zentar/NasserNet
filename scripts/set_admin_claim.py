#!/usr/bin/env python3
r"""Grant the Firebase custom claim ``admin=true`` to an existing user by email.

Usage (from the repository root, using the backend virtual environment):

    backend\.venv\Scripts\python.exe scripts\set_admin_claim.py admin@example.com
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from firebase_admin import auth  # noqa: E402
from firebase_admin.exceptions import FirebaseError  # noqa: E402

from app.core.firebase import get_app  # noqa: E402


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Grant the custom claim admin=true to a Firebase Auth user by email.",
    )
    parser.add_argument(
        "email",
        help="Email address of an existing user in Firebase Authentication > Users.",
    )
    return parser.parse_args(argv)


def set_admin_claim(email: str) -> auth.UserRecord:
    """Set ``admin=true`` on the Firebase user with ``email`` and return the user.

    Existing custom claims on the account are preserved.
    """
    normalized_email = email.strip()
    if not normalized_email:
        raise ValueError("Email address must not be empty.")

    app = get_app()
    try:
        user = auth.get_user_by_email(normalized_email, app=app)
    except auth.UserNotFoundError as exc:
        raise LookupError(
            f"No Firebase Authentication user found for {normalized_email!r}. "
            "Create the user first in Firebase Console > Authentication > Users."
        ) from exc

    claims = dict(user.custom_claims or {})
    claims["admin"] = True
    auth.set_custom_user_claims(user.uid, claims, app=app)
    return user


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        user = set_admin_claim(args.email)
    except (LookupError, ValueError, RuntimeError, FirebaseError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(f"Granted admin=true to {user.email or args.email} (uid: {user.uid}).")
    print(
        "The user must sign out and sign in again (or refresh their ID token) "
        "for the new claim to take effect."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
