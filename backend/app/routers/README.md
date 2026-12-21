# Routers

FastAPI routers grouped by domain. Routers handle HTTP concerns and delegate business logic to `services/`.

| Module | Planned responsibility |
| --- | --- |
| `products.py` | Product browsing (`/api/products`) and admin management (`/api/admin/products`) |
| `categories.py` | Category browsing (`/api/categories`) and admin management (`/api/admin/categories`) |
| `settings.py` | Public store settings (`/api/settings/public`) |
| `deps.py` | Dependencies that build repositories and services (tests override them), and the public `Cache-Control` dependency |
| `orders.py` | Cash on Delivery checkout, order history, and statuses |
| `reviews.py` | Customer reviews and moderation |
| `analytics.py` | Sales and store performance metrics |
| `admin.py` | Administrative operations and protected settings |
| `auth.py` | Sign-in, session, and role verification |
