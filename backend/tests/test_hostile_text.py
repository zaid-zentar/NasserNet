"""Text crafted by a stranger must never break, or act inside, the admin's tools."""

from __future__ import annotations

import csv
import io
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.schemas import Order
from app.services.order_export import orders_to_csv
from app.utils.phone import normalize_moroccan_phone
from app.utils.sanitize import sanitize_text
from tests.fakes import FakeReviewRepository
from tests.test_reviews import ADMIN, _submit, client, notifier, products, reviews

__all__ = ["client", "notifier", "products", "reviews"]  # fixtures used below


def _nested(tag: str, depth: int) -> str:
    amp = "&" + "amp;" * depth
    return f"{amp}lt;{tag}{amp}gt;"


@pytest.mark.parametrize(
    "text",
    ["<\x00b>", "<\u202eb>", "<scr\x00ipt>x</script>", "a < b", "5 > 3 & 2", _nested("b", 4)],
)
def test_cleaned_text_does_not_change_when_it_is_read_back(text: str) -> None:
    """Stored documents are cleaned again on every read."""
    once = sanitize_text(text)
    assert sanitize_text(once) == once


def test_absurdly_nested_markup_is_refused() -> None:
    with pytest.raises(ValueError, match="nested"):
        sanitize_text(_nested("b", 150))


@pytest.mark.parametrize("author", ["<\x00b>", "<\u202eb>", _nested("b", 6), _nested("b", 40)])
def test_a_hostile_review_cannot_break_moderation(
    client: TestClient, reviews: FakeReviewRepository, author: str
) -> None:
    assert _submit(client, authorName=author).status_code == 422
    assert reviews.docs == {}
    assert _submit(client).status_code == 201
    assert client.get("/api/v1/admin/reviews", headers=ADMIN).status_code == 200


def _order(**customer: Any) -> Order:
    now = datetime(2026, 12, 21, tzinfo=UTC)
    return Order.model_validate(
        {
            "id": "o1",
            "publicCode": "NN-2026-000001",
            "items": [
                {
                    "productId": "p",
                    "title": {"ar": "س", "fr": "Sac", "en": "Bag"},
                    "price": 100,
                    "qty": 1,
                }
            ],
            "customer": {
                "fullName": "Ali",
                "phone": "+212612345678",
                "city": "Rabat",
                "address": "12 Rue Atlas",
                **customer,
            },
            "subtotal": 100,
            "deliveryFee": 0,
            "total": 100,
            "lang": "fr",
            "createdAt": now,
            "updatedAt": now,
        }
    )


@pytest.mark.parametrize("separator", [",", ";", "\t"])
@pytest.mark.parametrize(
    "text",
    [
        "Rue Hassan 12;=1+1;fin",
        "Rue Hassan 12; =1+1",
        'Rue Hassan 12;"=1+1"',
        "Rue Hassan 12,@SUM(A1)",
        "＝1+1 Rue Hassan",
        "Rue Hassan\n=1+1\n;-2+3",
    ],
)
def test_no_exported_cell_is_a_formula_whatever_the_separator(text: str, separator: str) -> None:
    """Excel splits a CSV on the PC's own list separator: ";" on a French Windows."""
    exported = orders_to_csv([_order(address=text, notes=text)]).lstrip("\ufeff")
    for row in csv.reader(io.StringIO(exported), delimiter=separator):
        for cell in row:
            assert not cell.lstrip(" \"'\t\r\n" if cell[:1] != "'" else "").startswith(
                ("=", "+", "-", "@", "＝", "＋", "－", "＠")
            ), cell


def test_phone_digits_must_be_ascii() -> None:
    """Arabic-Indic digits would dodge the blacklist and the duplicate check."""
    with pytest.raises(ValueError, match="Moroccan"):
        normalize_moroccan_phone("06١٢٣٤٥٦٧٨")
