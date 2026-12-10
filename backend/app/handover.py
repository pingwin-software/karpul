"""Moving a signed-in browser from www.karpul.dev to its firm's own address.

A browser keeps its session per address, so a colleague who opens the old
`www.karpul.dev` would meet the door again on `se.karpul.dev`. Instead www
asks for a handover code (`POST /api/auth/handover`, with the session it
has), and opens `<firm>/handover#<code>`, where the firm's page trades the
code for a fresh session of its own (`/api/auth/handover/redeem`).

A code is good once, for `TTL_SECONDS`, only on the firm that made it, and
lives in memory only (one worker; a restart just means signing in again). It
travels in the URL's fragment, which browsers never send to a server, so it
never lands in a log.
"""

from __future__ import annotations

import secrets
import threading
import time
from dataclasses import dataclass

TTL_SECONDS = 60.0


@dataclass(frozen=True)
class Pass:
    tenant: str
    user_id: int
    expires: float


_codes: dict[str, Pass] = {}
_lock = threading.Lock()


def _sweep(now: float) -> None:
    for code in [c for c, p in _codes.items() if p.expires <= now]:
        del _codes[code]


def issue(tenant: str, user_id: int) -> str:
    code = secrets.token_urlsafe(24)
    now = time.monotonic()
    with _lock:
        _sweep(now)
        _codes[code] = Pass(tenant, user_id, now + TTL_SECONDS)
    return code


def redeem(tenant: str, code: str) -> int | None:
    """The account the code was made for, spending it; None when it is
    unknown, spent, stale or another firm's."""
    now = time.monotonic()
    with _lock:
        found = _codes.pop(code, None)
        _sweep(now)
    if found is None or found.expires <= now or found.tenant != tenant:
        return None
    return found.user_id


def clear() -> None:
    with _lock:
        _codes.clear()
