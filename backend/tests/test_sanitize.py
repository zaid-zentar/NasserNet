from __future__ import annotations

from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from app.schemas import Customer, Review
from app.utils.sanitize import sanitize_text, strip_html


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("  Youssef  ", "Youssef"),
        ("<b>Youssef</b> Alami", "Youssef Alami"),
        ("<script>alert(1)</script>Rabat", "Rabat"),
        ("<img src=x onerror=alert(1)>Casa", "Casa"),
        ("&lt;script&gt;alert(1)&lt;/script&gt;Fès", "Fès"),
        ("&amp;lt;b&amp;gt;bold&amp;lt;/b&amp;gt;", "bold"),
        ("<!-- hidden -->Tanger", "Tanger"),
        ("Rue 5 & 6", "Rue 5 & 6"),
        ("price < 5 and > 2", "price < 5 and > 2"),
        ("حي <b>الرياض</b>  ", "حي الرياض"),
        ("Hay\tRiad\nBloc 3", "Hay Riad Bloc 3"),
        ("06\x0012\x07 34", "0612 34"),
        ("06\u202e43 21", "0643 21"),
        ("<p></p>   ", ""),
    ],
)
def test_sanitize_single_line(raw: str, expected: str) -> None:
    assert sanitize_text(raw) == expected


def test_sanitize_multiline_keeps_line_breaks() -> None:
    raw = "  Call before   delivery \r\n\r\n\r\n\r\n<i>2nd floor</i><br>door  left  "

    assert sanitize_text(raw, multiline=True) == "Call before delivery\n\n2nd floor\ndoor left"


def test_sanitize_is_idempotent() -> None:
    once = sanitize_text("<b>a</b> &amp;lt;i&amp;gt; b", multiline=True)

    assert sanitize_text(once, multiline=True) == once


def test_strip_html_drops_style_content() -> None:
    assert strip_html("<style>body{display:none}</style>ok") == "ok"


def _customer(**overrides: object) -> dict[str, object]:
    data: dict[str, object] = {
        "fullName": "Youssef Alami",
        "phone": "0612345678",
        "city": "Rabat",
        "address": "12 Rue Fès",
        "notes": "",
    }
    data.update(overrides)
    return data


def test_customer_fields_are_sanitized() -> None:
    customer = Customer.model_validate(
        _customer(
            fullName="  <b>Youssef</b>  Alami ",
            phone=" 06 12 34 56 78 ",
            city="<script>x()</script>Rabat",
            address="12 <a href='//evil'>Rue</a> Fès",
            notes="Ring twice\n<script>steal()</script>Thanks",
        )
    )

    assert customer.full_name == "Youssef Alami"
    assert customer.phone == "06 12 34 56 78"
    assert customer.city == "Rabat"
    assert customer.address == "12 Rue Fès"
    assert customer.notes == "Ring twice\nThanks"


@pytest.mark.parametrize("field", ["fullName", "phone", "city", "address"])
def test_customer_field_that_is_only_markup_is_rejected(field: str) -> None:
    with pytest.raises(ValidationError):
        Customer.model_validate(_customer(**{field: "  <b></b> "}))


def test_non_string_is_still_a_type_error() -> None:
    with pytest.raises(ValidationError, match="string"):
        Customer.model_validate(_customer(fullName=123))


def test_review_fields_are_sanitized() -> None:
    review = Review.model_validate(
        {
            "id": "r1",
            "productId": "p1",
            "authorName": " <i>Salma</i> ",
            "rating": 5,
            "comment": "  Great <b>quality</b>!<script>x</script>  ",
            "createdAt": datetime(2026, 12, 1, tzinfo=UTC),
        }
    )

    assert review.author_name == "Salma"
    assert review.comment == "Great quality!"
