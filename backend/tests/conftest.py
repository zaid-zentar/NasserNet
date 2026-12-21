from __future__ import annotations

from collections.abc import Iterator

import pytest

from app.core.rate_limit import limiter


@pytest.fixture(autouse=True)
def reset_rate_limits() -> Iterator[None]:
    """Give every test fresh rate-limit counters (the limiter is process-wide)."""
    limiter.reset()
    yield
    limiter.reset()
