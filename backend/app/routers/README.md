# Routers

FastAPI routers grouped by domain. Routers handle HTTP concerns and delegate business logic to `services/`.

| Module | Planned responsibility |
| --- | --- |
| `products.py` | Catalog browsing and product management |
| `orders.py` | Cash on Delivery checkout, order history, and statuses |
| `reviews.py` | Customer reviews and moderation |
| `analytics.py` | Sales and store performance metrics |
| `admin.py` | Administrative operations and protected settings |
| `auth.py` | Sign-in, session, and role verification |
