"""Vercel entry point: exposes the FastAPI ASGI app as ``app``.

``vercel.json`` routes every path here. The app does no work at import beyond
reading settings: Firebase initializes lazily on the first request that needs it,
and nothing is written to the (read-only) file system, so cold starts stay safe.
"""

from __future__ import annotations

import sys
from pathlib import Path

# The project root (backend/) holds the ``app`` package.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402

__all__ = ["app"]
