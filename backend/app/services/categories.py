from __future__ import annotations

from app.repositories import CategoryRepository, ProductRepository
from app.schemas import Category, CategoryCreate, CategoryUpdate
from app.services.errors import ConflictError, NotFoundError
from app.utils.slugs import slugify, unique_slug


class CategoryService:
    """Category use cases for the storefront and the admin dashboard."""

    def __init__(self, categories: CategoryRepository, products: ProductRepository) -> None:
        self._categories = categories
        self._products = products

    def list(self) -> list[Category]:
        """All categories in ascending display ``order``."""
        return self._categories.list_all()

    def get(self, category_id: str) -> Category:
        category = self._categories.get(category_id)
        if category is None:
            raise NotFoundError("Category not found.")
        return category

    def get_by_slug(self, slug: str) -> Category:
        category = self._categories.get_by_slug(slug)
        if category is None:
            raise NotFoundError("Category not found.")
        return category

    def create(self, payload: CategoryCreate) -> Category:
        """New category. Without a slug, one is made from the French name."""
        data = payload.model_dump(mode="python")
        if payload.slug is None:
            data["slug"] = unique_slug(
                slugify(payload.name.fr, fallback="categorie"),
                lambda slug: self._categories.get_by_slug(slug) is not None,
            )
        else:
            self._ensure_slug_available(payload.slug)
        return self._categories.create(data)

    def update(self, category_id: str, payload: CategoryUpdate) -> Category:
        current = self.get(category_id)
        changes = payload.sent_fields()
        if not changes:
            return current
        if "slug" in changes and changes["slug"] != current.slug:
            self._ensure_slug_available(changes["slug"], exclude_id=category_id)

        updated = Category.model_validate({**current.model_dump(mode="python"), **changes})
        self._categories.update(category_id, changes)
        return updated

    def delete(self, category_id: str) -> None:
        self.get(category_id)
        # Soft-deleted products do not count: they are hidden for good.
        if self._products.has_products_in_category(category_id):
            raise ConflictError(
                "Category still has products. Move or delete them before deleting it."
            )
        self._categories.delete(category_id)

    def _ensure_slug_available(self, slug: str, *, exclude_id: str | None = None) -> None:
        existing = self._categories.get_by_slug(slug)
        if existing is not None and existing.id != exclude_id:
            raise ConflictError(f"A category with slug {slug!r} already exists.")
