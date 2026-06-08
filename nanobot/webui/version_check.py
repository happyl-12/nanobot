"""Background version checker for nanobot-ai releases.

Periodically polls PyPI for newer versions and notifies connected
WebSocket clients via the ``update.available`` event.
"""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from typing import Any

import httpx

from nanobot import __version__

logger = logging.getLogger(__name__)

_PYPI_URL = "https://pypi.org/pypi/nanobot-ai/json"
_CHECK_INTERVAL_S = 3600  # 1 hour
_CACHE_TTL_S = 300  # 5 minutes for cache freshness

_lock = threading.Lock()
_latest_cache: tuple[float, str | None] = (0.0, None)
_update_info: dict[str, Any] | None = None
_broadcast_callback: Any = None  # set by the WebSocket channel


def _fetch_latest() -> str | None:
    """Fetch latest version from PyPI (blocking)."""
    global _latest_cache
    now = time.monotonic()
    cached_at, cached_val = _latest_cache
    if now - cached_at < _CACHE_TTL_S:
        return cached_val
    try:
        resp = httpx.get(_PYPI_URL, timeout=5.0, follow_redirects=True)
        resp.raise_for_status()
        version = resp.json().get("info", {}).get("version")
    except Exception:
        version = None
    _latest_cache = (now, version)
    return version


def get_update_info() -> dict[str, Any] | None:
    """Return current update info, or None if up-to-date."""
    return _update_info


def _build_update_info(latest: str | None) -> dict[str, Any] | None:
    """Build update info dict if a newer version exists."""
    if not latest or latest == __version__:
        return None
    return {
        "currentVersion": __version__,
        "latestVersion": latest,
        "pypiUrl": "https://pypi.org/project/nanobot-ai/",
    }


def set_broadcast_callback(callback: Any) -> None:
    """Register the callback used to broadcast update events."""
    global _broadcast_callback
    _broadcast_callback = callback


def _notify_clients(info: dict[str, Any] | None) -> None:
    """Push update info to all connected WebSocket clients."""
    global _update_info
    _update_info = info
    if _broadcast_callback is not None:
        try:
            _broadcast_callback(info)
        except Exception as exc:
            logger.warning("failed to broadcast update.available: %s", exc)


def _check_once() -> None:
    """Run a single check cycle (blocking)."""
    latest = _fetch_latest()
    info = _build_update_info(latest)
    _notify_clients(info)


async def _check_loop() -> None:
    """Background loop that checks for updates periodically."""
    while True:
        try:
            await asyncio.to_thread(_check_once)
        except Exception as exc:
            logger.warning("version check failed: %s", exc)
        await asyncio.sleep(_CHECK_INTERVAL_S)


_check_task: asyncio.Task | None = None


def start_background_check() -> None:
    """Start the background version checker (call once at startup)."""
    global _check_task
    if _check_task is not None and not _check_task.done():
        return
    try:
        loop = asyncio.get_running_loop()
        _check_task = loop.create_task(_check_loop())
        # Run an immediate check in a thread so startup isn't blocked.
        threading.Thread(target=_check_once, daemon=True).start()
    except RuntimeError:
        # No running loop — fall back to thread-only mode.
        threading.Thread(target=_check_once, daemon=True).start()
