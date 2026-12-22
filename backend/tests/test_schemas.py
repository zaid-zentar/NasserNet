from __future__ import annotations

from typing import Any

import pytest
from pydantic import ValidationError

from app.schemas import (
    Category,
    Customer,
    Event,
    LocalizedText,
    Order,
    OrderItem,
    Product,
    ProductVariant,
    Review,
    Settings,
    SocialLinks,
)

LOCALIZED = {"ar": "عربي", "fr": "Français", "en": "English"}
NOW = "2026-12-17T10:00:00Z"


def _product_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "id": "prod_1",
        "slug": "wireless-earbuds-pro",
        "title": LOCALIZED,
        "description": LOCALIZED,
        "categoryId": "cat_electronics",
        "images": ["https://res.cloudinary.com/demo/image/upload/earbuds.jpg"],
        "priceBefore": 299,
        "priceAfter": 199,
        "discountPercent": 33,
        "stock": 24,
        "variants": [{"size": None, "color": "Black"}],
        "isActive": True,
        "isFeatured": True,
        "views": 10,
        "clicks": 2,
        "soldCount": 1,
        "ratingAvg": 4.6,
        "ratingCount": 9,
        "createdAt": NOW,
        "updatedAt": NOW,
    }
    payload.update(overrides)
    return payload


def _order_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "id": "ord_1",
        "publicCode": "NN-2026-000123",
        "items": [
            {
                "productId": "prod_1",
                "title": LOCALIZED,
                "price": 199,
                "qty": 2,
                "variant": {"size": None, "color": "Black"},
            }
        ],
        "customer": {
            "fullName": "Youssef El Amrani",
            "phone": "+212612345678",
            "city": "Casablanca",
            "address": "12 Rue Hassan II",
            "notes": "",
        },
        "subtotal": 398,
        "deliveryFee": 30,
        "total": 428,
        "paymentMethod": "cod",
        "status": "new",
        "adminNotes": "",
        "lang": "fr",
        "createdAt": NOW,
        "updatedAt": NOW,
    }
    payload.update(overrides)
    return payload


def test_product_round_trips_camel_case_and_defaults_variants() -> None:
    payload = _product_payload()
    del payload["variants"]

    product = Product.model_validate(payload)

    assert product.category_id == "cat_electronics"
    assert product.variants == []
    dumped = product.model_dump()
    # deletedAt and ratingCounts are internal and default to null / {}; the offers
    # and pairs default to [] for products stored before they existed.
    assert set(dumped) == set(_product_payload()) | {
        "deletedAt",
        "ratingCounts",
        "quantityOffers",
        "boughtTogether",
    }
    assert dumped["quantityOffers"] == dumped["boughtTogether"] == []
    assert dumped["deletedAt"] is None
    assert dumped["categoryId"] == "cat_electronics"
    assert dumped["priceBefore"] == 299
    assert dumped["variants"] == []
    assert '"categoryId":"cat_electronics"' in product.model_dump_json()


def test_product_accepts_snake_case_field_names() -> None:
    payload = _product_payload()
    product = Product.model_validate(
        {
            **{key: value for key, value in payload.items() if key == "id"},
            "slug": payload["slug"],
            "title": LOCALIZED,
            "description": LOCALIZED,
            "category_id": "cat_electronics",
            "images": payload["images"],
            "price_before": 299,
            "price_after": 199,
            "discount_percent": 33,
            "stock": 24,
            "variants": [],
            "is_active": True,
            "is_featured": False,
            "views": 0,
            "clicks": 0,
            "sold_count": 0,
            "rating_avg": 0,
            "rating_count": 0,
            "created_at": NOW,
            "updated_at": NOW,
        }
    )

    assert product.category_id == "cat_electronics"
    assert product.is_active is True


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"priceAfter": 300}, "priceAfter must be less than or equal to priceBefore"),
        ({"stock": -1}, "greater than or equal to 0"),
        ({"ratingAvg": 5.1}, "less than or equal to 5"),
        ({"discountPercent": 101}, "less than or equal to 100"),
        ({"slug": "Not A Slug"}, "String should match pattern"),
        ({"unexpected": True}, "Extra inputs are not permitted"),
    ],
)
def test_product_validation_constraints(overrides: dict[str, Any], message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        Product.model_validate(_product_payload(**overrides))


def test_category_round_trip() -> None:
    category = Category.model_validate(
        {
            "id": "cat_electronics",
            "slug": "electronics",
            "name": LOCALIZED,
            "image": "https://res.cloudinary.com/demo/image/upload/category.jpg",
            "order": 1,
        }
    )

    assert category.model_dump() == {
        "id": "cat_electronics",
        "slug": "electronics",
        "name": LOCALIZED,
        "image": "https://res.cloudinary.com/demo/image/upload/category.jpg",
        "order": 1,
    }
    with pytest.raises(ValidationError):
        Category.model_validate({**category.model_dump(), "order": -1})


def test_order_round_trip_and_nested_shapes() -> None:
    order = Order.model_validate(_order_payload())

    assert isinstance(order.customer, Customer)
    assert isinstance(order.items[0], OrderItem)
    assert isinstance(order.items[0].variant, ProductVariant)
    dumped = order.model_dump()
    # Fields added later have defaults, so older orders still load.
    assert set(dumped) == set(_order_payload()) | {
        "productIds",
        "callAttempts",
        "lastCallAt",
        "nextCallAt",
        "attribution",
    }
    assert (dumped["callAttempts"], dumped["nextCallAt"]) == (0, None)
    assert order.items[0].amount == order.items[0].price * order.items[0].qty
    assert dumped["publicCode"] == "NN-2026-000123"
    assert dumped["paymentMethod"] == "cod"
    assert dumped["adminNotes"] == ""
    assert dumped["items"][0]["variant"] == {"size": None, "color": "Black"}
    assert order.created_at.year == 2026


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"total": 400}, "total must equal subtotal \\+ deliveryFee"),
        ({"publicCode": "NN-26-1"}, "String should match pattern"),
        ({"status": "refunded"}, "Input should be"),
        ({"paymentMethod": "card"}, "Input should be"),
        ({"items": []}, "at least 1 item"),
        ({"lang": "es"}, "Input should be"),
    ],
)
def test_order_validation_constraints(overrides: dict[str, Any], message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        Order.model_validate(_order_payload(**overrides))


def test_order_customer_notes_default_to_empty_string() -> None:
    payload = _order_payload()
    del payload["customer"]["notes"]
    payload["customer"] = dict(payload["customer"])

    order = Order.model_validate(payload)

    assert order.customer.notes == ""


def test_review_and_event_round_trip() -> None:
    review = Review.model_validate(
        {
            "id": "rev_1",
            "productId": "prod_1",
            "authorName": "Salma B.",
            "rating": 5,
            "comment": "Great",
            "status": "approved",
            "createdAt": NOW,
        }
    )
    event = Event.model_validate(
        {
            "id": "evt_1",
            "type": "checkout_start",
            "productId": None,
            "sessionId": "sess_123",
            "lang": "ar",
            "createdAt": NOW,
            "expiresAt": NOW,
        }
    )

    assert review.model_dump()["productId"] == "prod_1"
    assert event.model_dump()["productId"] is None
    assert event.model_dump()["type"] == "checkout_start"


@pytest.mark.parametrize("rating", [0, 6])
def test_review_rating_must_be_between_1_and_5(rating: int) -> None:
    with pytest.raises(ValidationError):
        Review.model_validate(
            {
                "id": "rev_1",
                "productId": "prod_1",
                "authorName": "Salma B.",
                "rating": rating,
                "comment": "",
                "status": "pending",
                "createdAt": NOW,
            }
        )


def test_review_and_event_reject_invalid_literals() -> None:
    with pytest.raises(ValidationError):
        Review.model_validate(
            {
                "id": "rev_1",
                "productId": "prod_1",
                "authorName": "Salma B.",
                "rating": 4,
                "comment": "",
                "status": "hidden",
                "createdAt": NOW,
            }
        )
    with pytest.raises(ValidationError):
        Event.model_validate(
            {
                "id": "evt_1",
                "type": "page_view",
                "productId": None,
                "sessionId": "sess_123",
                "lang": "en",
                "createdAt": NOW,
            }
        )


def test_settings_round_trip_and_social_defaults() -> None:
    settings = Settings.model_validate(
        {
            "storeName": "NasserNet",
            "whatsappNumber": "+212612345678",
            "deliveryFee": 30,
            "freeDeliveryThreshold": 500,
            "announcementBanner": LOCALIZED,
            "socialLinks": {"facebook": "https://facebook.com/nassernet", "instagram": None},
        }
    )

    dumped = settings.model_dump()
    assert isinstance(settings.announcement_banner, LocalizedText)
    assert isinstance(settings.social_links, SocialLinks)
    assert dumped["socialLinks"] == {
        "facebook": "https://facebook.com/nassernet",
        "instagram": None,
        "tiktok": None,
        "youtube": None,
    }
    assert "id" not in dumped
    with pytest.raises(ValidationError):
        Settings.model_validate({**dumped, "deliveryFee": -5})
