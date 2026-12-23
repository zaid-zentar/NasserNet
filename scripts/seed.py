#!/usr/bin/env python3
r"""Fill an empty Firestore database with the first data the store needs.

Existing documents are never changed: only missing ones are created, so the script
can be run again safely.

Local emulators (needs FIRESTORE_EMULATOR_HOST, see docs/deploy.md):

    backend\.venv\Scripts\python.exe scripts\seed.py --demo-products --emulator-users

A real Firebase project (settings and categories; the project ID must be typed):

    backend\.venv\Scripts\python.exe scripts\seed.py --project your-project-id

Demo products can be added to a real project with --demo-products, but only while it
has no order. They start with no rating and no sale: nothing is invented.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from firebase_admin import auth  # noqa: E402
from google.api_core.exceptions import AlreadyExists, GoogleAPIError  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.firebase import get_app, get_db, using_emulators  # noqa: E402
from app.schemas import Category, Product, Settings  # noqa: E402
from app.services.products import compute_discount_percent  # noqa: E402

DATA_FILE = Path(__file__).with_name("seed_data.json")
USERS_FILE = Path(__file__).with_name("emulator_users.json")


class SeedError(Exception):
    """The seed was refused. Nothing was written."""


def load_data() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    return data


def settings_document(data: dict[str, Any]) -> dict[str, Any]:
    return Settings.model_validate(data["settings"]).model_dump(mode="python")


def category_documents(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    documents = {}
    for raw in data["categories"]:
        document = Category.model_validate(raw).model_dump(mode="python")
        documents[document.pop("id")] = document
    return documents


def product_documents(data: dict[str, Any], now: datetime) -> dict[str, dict[str, Any]]:
    documents = {}
    for position, raw in enumerate(data["products"]):
        created_at = now - timedelta(minutes=position)  # keeps the file's order in "newest"
        product = Product.model_validate(
            {
                **raw,
                "discountPercent": compute_discount_percent(raw["priceBefore"], raw["priceAfter"]),
                "isActive": True,
                "views": 0,
                "clicks": 0,
                "soldCount": 0,
                "ratingAvg": 0.0,
                "ratingCount": 0,
                "createdAt": created_at,
                "updatedAt": created_at,
            }
        )
        document = product.model_dump(mode="python")
        documents[document.pop("id")] = document
    return documents


def create_missing(db: Any, collection: str, documents: dict[str, dict[str, Any]]) -> int:
    created = 0
    for document_id, document in documents.items():
        try:
            db.collection(collection).document(document_id).create(document)
            created += 1
        except AlreadyExists:
            continue
    print(f"{collection}: {created} created, {len(documents) - created} already there")
    return created


def check_target(args: argparse.Namespace, *, emulators: bool, configured: str | None) -> None:
    """Refuse to touch a real project that was not named on the command line."""
    if emulators:
        return
    if args.emulator_users:
        raise SeedError("--emulator-users only works with the Firebase emulators.")
    if not args.project:
        raise SeedError(
            "No emulator is selected. To write to a real project, pass --project <project ID>."
        )
    if args.project != configured:
        raise SeedError("--project does not match the project configured in backend/.env.")


def create_emulator_users(app: Any) -> None:
    for role, user in json.loads(USERS_FILE.read_text(encoding="utf-8")).items():
        if role.startswith("_"):
            continue
        try:
            record = auth.create_user(email=user["email"], password=user["password"], app=app)
        except auth.EmailAlreadyExistsError:
            record = auth.get_user_by_email(user["email"], app=app)
        auth.set_custom_user_claims(record.uid, {"admin": True} if role == "admin" else {}, app=app)
        print(f"auth emulator: {role} account ready (see {USERS_FILE.name})")


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Create the store's first documents.")
    parser.add_argument("--project", help="ID of the real Firebase project to write to.")
    parser.add_argument("--demo-products", action="store_true", help="Also add demo products.")
    parser.add_argument(
        "--emulator-users", action="store_true", help="Add test accounts to the Auth emulator."
    )
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        settings = get_settings()
        emulators = using_emulators(settings)
        app = get_app(settings)
        configured = None if emulators else app.project_id
        check_target(args, emulators=emulators, configured=configured)

        db = get_db()
        if args.demo_products and not emulators and any(db.collection("orders").limit(1).stream()):
            raise SeedError("This project already has orders: demo products are refused.")

        data = load_data()
        create_missing(db, "settings", {"store": settings_document(data)})
        create_missing(db, "categories", category_documents(data))
        if args.demo_products:
            create_missing(db, "products", product_documents(data, datetime.now(UTC)))
        if args.emulator_users:
            create_emulator_users(app)
    except (SeedError, RuntimeError, GoogleAPIError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
