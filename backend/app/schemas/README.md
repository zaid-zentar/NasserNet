# Schemas

Pydantic models for API request bodies, responses, and shared domain types. Schemas define the public contract and validation rules.

They must not contain Firestore access or business logic.

- `common.py` — `ApiModel` camelCase base, `Language`, `LocalizedText`, `ProductVariant`
- `product.py` — `Product` and computed `discountPercent` contract
- `category.py` — `Category`
- `order.py` — `Order`, `OrderItem`, `Customer`, status/payment enums
- `review.py` — `Review` and moderation status enum
- `event.py` — `Event` and event-type enum
- `settings.py` — `Settings` (`settings/store` document) and `SocialLinks`
- `__init__.py` — re-exports all schemas

See `docs/data-model.md` for the complete collection contract and `firestore.indexes.json` for composite indexes. Frontend types live in `frontend/src/lib/types.ts` and must stay identical to these schemas.
