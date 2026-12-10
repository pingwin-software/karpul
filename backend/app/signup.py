"""Who may make an account on a firm's Karpul (the firm admin's choice).

Three ways in, kept as settings in the firm's own file (`Setting`):

* ``open``: anyone who opens the firm's address can register, as Karpul
  always worked. The first firm keeps this, so nothing changes for it.
* ``link``: registering needs the firm's join link,
  `<firm>.karpul.dev/join/<code>`; a new link stops the old one.
* ``closed``: nobody registers; an admin adds each person (*People*) and
  passes on the one-time link that sets their password.

A new firm starts closed. The code is compared in constant time and never
leaves the admin's own routes.
"""

from __future__ import annotations

import hmac
import secrets

from fastapi import HTTPException, status
from sqlmodel import Session

from . import tenancy
from .models import Setting

MODES = ("open", "link", "closed")
MODE_KEY = "signup.mode"
CODE_KEY = "signup.code"


def _get(session: Session, key: str) -> str | None:
    row = session.get(Setting, key)
    return row.value if row is not None else None


def _put(session: Session, key: str, value: str) -> None:
    row = session.get(Setting, key)
    if row is None:
        session.add(Setting(key=key, value=value))
    else:
        row.value = value
        session.add(row)


def default_mode() -> str:
    """Open for the first firm (as before firms), closed for every new one."""
    return "open" if tenancy.current() == tenancy.default_tenant() else "closed"


def mode(session: Session) -> str:
    value = _get(session, MODE_KEY)
    return value if value in MODES else default_mode()


def join_code(session: Session) -> str | None:
    return _get(session, CODE_KEY)


def new_code(session: Session) -> str:
    """A fresh join code; the old link stops working. The caller commits."""
    code = secrets.token_urlsafe(12)
    _put(session, CODE_KEY, code)
    return code


def set_mode(session: Session, value: str) -> None:
    """Switch the way in; a join link is made the first time it is needed."""
    if value not in MODES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Sign-up is open, link or closed")
    _put(session, MODE_KEY, value)
    if value == "link" and not join_code(session):
        new_code(session)


def code_ok(session: Session, code: str | None) -> bool:
    stored = join_code(session)
    return bool(code and stored) and hmac.compare_digest(code.encode(), stored.encode())  # type: ignore[union-attr]


def check(session: Session, code: str | None) -> None:
    """Refuse a registration the firm's way in does not allow."""
    current = mode(session)
    if current == "open":
        return
    if current == "link" and code_ok(session, code):
        return
    if current == "link":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Joining needs the link from your admin")
    raise HTTPException(status.HTTP_403_FORBIDDEN, "Sign-up is closed here. Ask an admin to add you")
