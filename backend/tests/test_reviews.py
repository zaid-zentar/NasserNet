"""Reviews: submission rules, public visibility, moderation and rating recomputation."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core import security
from app.core.config import Settings
from app.routers.deps import get_notifier, get_review_service
from app.schemas import Order, Review
from app.services import ReviewService
from app.services.notifications import (
    DisabledNotifier,
    TelegramNotifier,
    build_notifier,
    format_new_review_message,
    telegram_is_configured,
)
from app.services.reviews import rating_fields
from tests.fakes import BASE_TIME, FakeProductRepository, FakeReviewRepository, product_data
from tests.test_main import _build_app

ADMIN = {"Authorization": "Bearer admin-token"}
CUSTOMER = {"Authorization": "Bearer customer-token"}
URL = "/api/v1/products/prod_1/reviews"


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 12, 21, 10, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        self.now += timedelta(seconds=1)  # every review gets a distinct time
        return self.now


class RecordingNotifier:
    def __init__(self) -> None:
        self.reviews: list[tuple[Review, str]] = []

    def notify_new_order(self, order: Order) -> None:
        raise AssertionError("no orders here")

    def notify_new_review(self, review: Review, product_title: str) -> None:
        self.reviews.append((review, product_title))


@pytest.fixture
def products() -> FakeProductRepository:
    repo = FakeProductRepository()
    repo.docs["prod_1"] = product_data(
        slug="earbuds",
        ratingAvg=0.0,
        ratingCount=0,
        title={"ar": "س", "fr": "Écouteurs", "en": "E"},
    )
    repo.docs["prod_hidden"] = product_data(slug="hidden", isActive=False)
    return repo


@pytest.fixture
def reviews(products: FakeProductRepository) -> FakeReviewRepository:
    return FakeReviewRepository(products)


@pytest.fixture
def notifier() -> RecordingNotifier:
    return RecordingNotifier()


@pytest.fixture
def client(
    products: FakeProductRepository,
    reviews: FakeReviewRepository,
    notifier: RecordingNotifier,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[TestClient]:
    def fake_verify(token: str) -> dict[str, Any]:
        if token == "admin-token":
            return {"uid": "admin-1", "admin": True}
        return {"uid": "customer-1"}

    monkeypatch.setattr(security, "verify_id_token", fake_verify)
    app: FastAPI = _build_app()
    clock = Clock()
    app.dependency_overrides[get_review_service] = lambda: ReviewService(
        reviews, products, clock=clock
    )
    app.dependency_overrides[get_notifier] = lambda: notifier
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def _review(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {"authorName": "Salma B.", "rating": 5, "comment": "Très bon son."}
    body.update(overrides)
    return body


def _submit(client: TestClient, **overrides: Any) -> Any:
    return client.post(URL, json=_review(**overrides))


def _approve(client: TestClient, review_id: str, status: str = "approved") -> Any:
    return client.patch(
        f"/api/v1/admin/reviews/{review_id}", json={"status": status}, headers=ADMIN
    )


# --- Submission -------------------------------------------------------------------


def test_submit_saves_a_pending_review_and_returns_a_message_key(
    client: TestClient, reviews: FakeReviewRepository, notifier: RecordingNotifier
) -> None:
    response = _submit(client, comment="  Très <b>bon</b> son.<script>x()</script> ")

    assert response.status_code == 201
    assert response.json() == {"status": "pending", "messageKey": "reviews.submitted.pending"}
    (stored,) = reviews.docs.values()
    assert stored["status"] == "pending"
    assert stored["comment"] == "Très bon son."  # HTML stripped, trimmed
    assert stored["productId"] == "prod_1"
    ((sent, title),) = notifier.reviews
    assert (sent.rating, title) == (5, "Écouteurs")


@pytest.mark.parametrize(
    "overrides",
    [
        {"rating": 0},
        {"rating": 6},
        {"rating": 4.5},
        {"rating": "5"},  # strict: a number, not text
        {"rating": None},
        {"authorName": "A"},
        {"authorName": "<b> </b>"},  # empty once cleaned
        {"authorName": "x" * 61},
        {"comment": "x" * 1001},
    ],
)
def test_submit_validation(
    client: TestClient, reviews: FakeReviewRepository, overrides: dict[str, Any]
) -> None:
    response = _submit(client, **overrides)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert reviews.docs == {}


def test_rating_without_comment_is_accepted(client: TestClient) -> None:
    body = {"authorName": "Ali", "rating": 4}

    assert client.post(URL, json=body).status_code == 201


def test_unknown_fields_are_ignored(client: TestClient, reviews: FakeReviewRepository) -> None:
    response = _submit(client, status="approved", phone="0612345678", photos=["x"])

    assert response.status_code == 201
    (stored,) = reviews.docs.values()
    assert stored["status"] == "pending"
    assert "phone" not in stored


def test_honeypot_rejects_the_review(
    client: TestClient, reviews: FakeReviewRepository, notifier: RecordingNotifier
) -> None:
    response = _submit(client, website="http://spam.example")

    assert response.status_code == 400
    assert reviews.docs == {}
    assert notifier.reviews == []


@pytest.mark.parametrize("product_id", ["prod_hidden", "prod_missing"])
def test_review_of_unknown_or_hidden_product_is_404(client: TestClient, product_id: str) -> None:
    response = client.post(f"/api/v1/products/{product_id}/reviews", json=_review())

    assert response.status_code == 404


def test_submissions_are_rate_limited_to_three_per_hour(client: TestClient) -> None:
    for _ in range(3):
        assert _submit(client).status_code == 201

    response = _submit(client)

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "too_many_requests"
    assert 1 <= int(response.headers["retry-after"]) <= 3600


# --- Public listing ----------------------------------------------------------------


def test_pending_and_rejected_reviews_are_hidden_from_the_public(
    client: TestClient, reviews: FakeReviewRepository
) -> None:
    for rating in (5, 4, 2):
        _submit(client, rating=rating)
    ids = sorted(reviews.docs)
    _approve(client, ids[0])
    _approve(client, ids[2], "rejected")

    response = client.get(URL)

    assert response.status_code == 200
    assert response.headers["cache-control"].startswith("public")
    body = response.json()
    assert [r["id"] for r in body["items"]] == [ids[0]]
    assert set(body["items"][0]) == {"id", "authorName", "rating", "comment", "createdAt"}
    assert body["summary"] == {
        "average": 5.0,
        "count": 1,
        "distribution": {"1": 0, "2": 0, "3": 0, "4": 0, "5": 1},
    }


def test_public_reviews_are_paginated_newest_first(
    client: TestClient, reviews: FakeReviewRepository
) -> None:
    for i in range(5):
        reviews.docs[f"r{i}"] = {
            "productId": "prod_1",
            "authorName": f"A{i}",
            "rating": 4,
            "comment": "",
            "status": "approved",
            "createdAt": BASE_TIME + timedelta(days=i),
        }

    first = client.get(URL, params={"limit": 2}).json()
    second = client.get(URL, params={"limit": 2, "cursor": first["nextCursor"]}).json()
    third = client.get(URL, params={"limit": 2, "cursor": second["nextCursor"]}).json()

    assert [r["id"] for r in first["items"] + second["items"] + third["items"]] == [
        "r4",
        "r3",
        "r2",
        "r1",
        "r0",
    ]
    assert third["nextCursor"] is None
    assert client.get(URL, params={"cursor": "ghost"}).status_code == 400
    assert client.get(URL, params={"limit": 51}).status_code == 422


def test_reviews_of_a_hidden_product_are_404(client: TestClient) -> None:
    assert client.get("/api/v1/products/prod_hidden/reviews").status_code == 404


# --- Moderation and rating recomputation ----------------------------------------------


def _rating(products: FakeProductRepository) -> tuple[float, int, dict[str, int]]:
    doc = products.docs["prod_1"]
    return doc["ratingAvg"], doc["ratingCount"], doc.get("ratingCounts", {})


def test_approving_recomputes_the_product_rating(
    client: TestClient, reviews: FakeReviewRepository, products: FakeProductRepository
) -> None:
    for rating in (5, 4, 4):
        _submit(client, rating=rating)
    ids = sorted(reviews.docs)
    assert _rating(products)[:2] == (0.0, 0)  # pending reviews do not count

    for review_id in ids:
        assert _approve(client, review_id).status_code == 200

    avg, count, counts = _rating(products)
    assert (avg, count) == (4.33, 3)
    assert counts == {"1": 0, "2": 0, "3": 0, "4": 2, "5": 1}


def test_rejecting_an_approved_review_takes_it_out(
    client: TestClient, reviews: FakeReviewRepository, products: FakeProductRepository
) -> None:
    _submit(client, rating=5)
    _submit(client, rating=1)
    first, second = sorted(reviews.docs)
    _approve(client, first)
    _approve(client, second)
    assert _rating(products)[:2] == (3.0, 2)

    response = _approve(client, second, "rejected")

    assert response.json()["status"] == "rejected"
    assert _rating(products)[:2] == (5.0, 1)


def test_repeating_a_decision_does_not_count_twice(
    client: TestClient, reviews: FakeReviewRepository, products: FakeProductRepository
) -> None:
    _submit(client, rating=4)
    (review_id,) = reviews.docs
    _approve(client, review_id)
    _approve(client, review_id)

    assert _rating(products)[:2] == (4.0, 1)


def test_rejecting_a_pending_review_leaves_the_rating(
    client: TestClient, reviews: FakeReviewRepository, products: FakeProductRepository
) -> None:
    _submit(client, rating=1)
    (review_id,) = reviews.docs

    _approve(client, review_id, "rejected")

    assert _rating(products)[:2] == (0.0, 0)


def test_deleting_an_approved_review_recomputes_the_rating(
    client: TestClient, reviews: FakeReviewRepository, products: FakeProductRepository
) -> None:
    _submit(client, rating=5)
    _submit(client, rating=3)
    first, second = sorted(reviews.docs)
    _approve(client, first)
    _approve(client, second)

    assert client.delete(f"/api/v1/admin/reviews/{first}", headers=ADMIN).status_code == 204

    assert _rating(products)[:2] == (3.0, 1)
    assert first not in reviews.docs
    assert client.delete(f"/api/v1/admin/reviews/{first}", headers=ADMIN).status_code == 404


def test_deleting_the_last_approved_review_resets_to_zero(
    client: TestClient, reviews: FakeReviewRepository, products: FakeProductRepository
) -> None:
    _submit(client, rating=2)
    (review_id,) = reviews.docs
    _approve(client, review_id)
    client.delete(f"/api/v1/admin/reviews/{review_id}", headers=ADMIN)

    assert _rating(products) == (0.0, 0, {"1": 0, "2": 0, "3": 0, "4": 0, "5": 0})


def test_moderating_a_review_of_a_deleted_product_still_works(
    client: TestClient, reviews: FakeReviewRepository, products: FakeProductRepository
) -> None:
    _submit(client)
    (review_id,) = reviews.docs
    del products.docs["prod_1"]

    assert _approve(client, review_id).status_code == 200


@pytest.mark.parametrize(
    ("counts", "expected"),
    [
        ({}, (0.0, 0)),
        ({"5": 1, "4": 1}, (4.5, 2)),
        ({"1": 1, "2": 1, "5": 1}, (2.67, 3)),
        ({"3": -2, "5": 2}, (5.0, 2)),  # negative counts are clamped
    ],
)
def test_rating_fields(counts: dict[str, int], expected: tuple[float, int]) -> None:
    fields = rating_fields(counts)

    assert (fields["ratingAvg"], fields["ratingCount"]) == expected
    assert set(fields["ratingCounts"]) == {"1", "2", "3", "4", "5"}


# --- Admin listing and access -------------------------------------------------------------


def test_admin_lists_reviews_by_status(client: TestClient, reviews: FakeReviewRepository) -> None:
    for _ in range(3):
        _submit(client)
    ids = sorted(reviews.docs)
    _approve(client, ids[0])

    def listed(**params: Any) -> list[str]:
        response = client.get("/api/v1/admin/reviews", params=params, headers=ADMIN)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        return [r["id"] for r in response.json()["items"]]

    assert listed(status="pending") == [ids[2], ids[1]]
    assert listed(status="approved") == [ids[0]]
    assert listed(status="rejected") == []
    assert listed() == [ids[2], ids[1], ids[0]]
    first = client.get("/api/v1/admin/reviews", params={"limit": 2}, headers=ADMIN).json()
    rest = client.get(
        "/api/v1/admin/reviews", params={"limit": 2, "cursor": first["nextCursor"]}, headers=ADMIN
    ).json()
    assert [r["id"] for r in rest["items"]] == [ids[0]]
    assert (
        client.get("/api/v1/admin/reviews", params={"status": "spam"}, headers=ADMIN).status_code
        == 422
    )


@pytest.mark.parametrize("status", ["pending", "deleted", ""])
def test_moderation_accepts_only_approve_or_reject(
    client: TestClient, reviews: FakeReviewRepository, status: str
) -> None:
    _submit(client)
    (review_id,) = reviews.docs

    assert _approve(client, review_id, status).status_code == 422


def test_moderating_an_unknown_review_is_404(client: TestClient) -> None:
    assert _approve(client, "ghost").status_code == 404


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("get", "/api/v1/admin/reviews", None),
        ("patch", "/api/v1/admin/reviews/r1", {"status": "approved"}),
        ("delete", "/api/v1/admin/reviews/r1", None),
    ],
)
def test_admin_routes_are_admin_only(
    client: TestClient, reviews: FakeReviewRepository, method: str, path: str, body: Any
) -> None:
    reviews.docs["r1"] = {
        "productId": "prod_1",
        "authorName": "A",
        "rating": 5,
        "comment": "",
        "status": "pending",
        "createdAt": BASE_TIME,
    }
    kwargs: dict[str, Any] = {"json": body} if body is not None else {}

    assert getattr(client, method)(path, **kwargs).status_code == 401
    assert getattr(client, method)(path, headers=CUSTOMER, **kwargs).status_code == 403
    assert reviews.docs["r1"]["status"] == "pending"


# --- Optional Telegram notification -------------------------------------------------------


@pytest.mark.parametrize(
    ("token", "chat_id", "configured"),
    [
        (None, None, False),
        ("", "", False),
        ("your-bot-token", "your-chat-id", False),
        ("replace-me", "-1001234567890", False),
        ("123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw", "your-chat-id", False),
        ("123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw", "-1001234567890", True),
        (" 123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw ", "@nassernet_admin", True),
    ],
)
def test_telegram_is_configured_only_with_real_looking_values(
    token: str | None, chat_id: str | None, configured: bool
) -> None:
    assert telegram_is_configured(token, chat_id) is configured
    settings = Settings(_env_file=None, telegram_bot_token=token, telegram_chat_id=chat_id)
    notifier = build_notifier(settings)
    assert isinstance(notifier, TelegramNotifier if configured else DisabledNotifier)


def test_disabled_notifier_logs_one_info_line_per_process(
    caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(DisabledNotifier, "_logged", False)

    with caplog.at_level("INFO", logger="app.services.notifications"):
        for _ in range(3):
            notifier = DisabledNotifier()
            notifier.notify_new_review(_stored_review(), "x")

    records = [r for r in caplog.records if r.name == "app.services.notifications"]
    assert len(records) == 1
    assert records[0].levelname == "INFO"


def _stored_review() -> Review:
    return Review.model_validate(
        {
            "id": "rev_1",
            "productId": "prod_1",
            "authorName": "Salma B.",
            "rating": 4,
            "comment": "Bon produit",
            "status": "pending",
            "createdAt": BASE_TIME,
        }
    )


def test_review_message_and_telegram_send() -> None:
    sent: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(200, json={"ok": True})

    text = format_new_review_message(_stored_review(), "Écouteurs")
    TelegramNotifier("1:t", "-100", transport=httpx.MockTransport(handler)).notify_new_review(
        _stored_review(), "Écouteurs"
    )

    assert "★★★★☆ (4/5)" in text
    assert "Écouteurs" in text
    assert "Salma B." in text
    assert len(sent) == 1


def test_disabled_telegram_never_changes_the_response(
    products: FakeProductRepository, reviews: FakeReviewRepository
) -> None:
    app = _build_app()  # real get_notifier: tests run without Telegram variables
    app.dependency_overrides[get_review_service] = lambda: ReviewService(reviews, products)

    with TestClient(app) as test_client:
        response = test_client.post(URL, json=_review())

    assert response.status_code == 201
