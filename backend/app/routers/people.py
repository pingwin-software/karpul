"""`GET /api/people`: everyone with an account, for picking a colleague.

Putting someone else in a car is picking them from this list, never typing a
name (`join_ride` refuses a name nobody answers to). It carries only what the
board already shows of a person, the id and the name, so it is open to anyone
signed in; the admins' `GET /api/admin/users` keeps the rest. `is_admin` is
there because whoever takes a shared car mails the admins about it; the app
writes their addresses from their names (`lib/carMail.ts`), so no email
leaves the server.

With `q` it is a search, which is how the app's picker asks (it loads nobody
until a couple of letters are typed): every word of `q` has to be somewhere in
the name, accents and case aside, in any order. Under `MIN_QUERY` letters the
answer is nobody rather than everybody."""

import unicodedata
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlmodel import Session, select

from ..admin import is_admin
from ..auth import CredsDep, require_user
from ..database import get_session
from ..models import User

router = APIRouter(prefix="/api/people", tags=["people"])

SessionDep = Annotated[Session, Depends(get_session)]


# A search starts at this many letters, and answers at most this many names.
MIN_QUERY = 2
MAX_FOUND = 50


def _plain(text: str) -> str:
    """Lower case without the accents, "đ" as "d": how a typed name is matched."""
    flat = unicodedata.normalize("NFKD", text.casefold().replace("đ", "d"))
    return "".join(c for c in flat if not unicodedata.combining(c))


def matches(name: str, query: str) -> bool:
    """Every word of `query` is in `name`; "dj" typed for "đ" counts too."""
    words = _plain(query).split()
    plain = _plain(name)
    spelled = _plain(name.casefold().replace("đ", "dj"))
    return all(w in plain for w in words) or all(w in spelled for w in words)


def _rank(name: str, query: str) -> tuple[int, str]:
    """A name with a word that starts the way the query does comes first."""
    first = (_plain(query).split() or [""])[0]
    starts = any(w.startswith(first) for w in _plain(name).split())
    return (0 if starts else 1, name.casefold())


class Person(BaseModel):
    id: int
    display_name: str
    is_admin: bool = False


@router.get("", response_model=list[Person])
def list_people(session: SessionDep, creds: CredsDep, q: Annotated[str | None, Query(max_length=80)] = None):
    require_user(session, creds)
    if q is not None and len("".join(q.split())) < MIN_QUERY:
        return []
    people = session.exec(select(User)).all()
    out = []
    for p in people:
        if p.id is None or p.disabled:
            continue
        if q is not None and not matches(p.display_name, q):
            continue
        out.append(Person(id=p.id, display_name=p.display_name, is_admin=is_admin(p)))
    if q is not None:
        return sorted(out, key=lambda p: _rank(p.display_name, q))[:MAX_FOUND]
    return sorted(out, key=lambda p: p.display_name.casefold())
