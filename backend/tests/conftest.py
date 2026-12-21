from __future__ import annotations

from collections.abc import Iterator

import pytest

from app.core.rate_limit import limiter
from app.services.dashboard import dashboard_cache


@pytest.fixture(autouse=True)
def reset_process_state() -> Iterator[None]:
    """Fresh rate-limit counters and dashboard cache for every test (both are
    process-wide)."""
    limiter.reset()
    dashboard_cache.clear()
    yield
    limiter.reset()
    dashboard_cache.clear()
