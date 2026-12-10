"""What this address is, the firm finder, and the certificate check.

All open without a session:

* `GET /api/public/site`: whether the page was opened on a firm
  (`<slug>.karpul.dev`) or on the finder (`www.karpul.dev`), the firm's name,
  and how people join it. The app reads it before anything else.
* `POST /api/public/find`: the finder's one question. It answers an exact
  firm name or address with that firm's address, and anything else with 404,
  so it can never be used to list the firms. Throttled per address.
* `GET /api/public/tls-ask?domain=`: Caddy's question before it fetches a
  certificate for a new name (on-demand TLS): yes (200) only for the finder
  and an active firm, so nobody can make the server ask Let's Encrypt for
  certificates of made-up names.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlmodel import Session

from .. import ratelimit, signup, tenancy
from ..database import get_session

router = APIRouter(prefix="/api/public", tags=["site"])

SessionDep = Annotated[Session, Depends(get_session)]


class SiteOut(BaseModel):
    kind: str  # "firm" or "finder"
    slug: str
    name: str
    signup: str
    # Where the firm lives (`https://se.karpul.dev`), "" when firms have no
    # addresses of their own (no base domain: development, the tests).
    firm_url: str


class FindIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class FindOut(BaseModel):
    name: str
    url: str


@router.get("/site", response_model=SiteOut)
def site(request: Request, session: SessionDep):
    kind, tenant_id = tenancy.site(request.headers.get("host"))
    info = tenancy.tenant_info(tenant_id) if tenant_id else None
    slug = info["slug"] if info else (tenant_id or "")
    return SiteOut(
        kind=kind,
        slug=slug,
        name=info["name"] if info else slug.upper(),
        signup=signup.mode(session),
        firm_url=tenancy.firm_url(slug),
    )


@router.post("/find", response_model=FindOut)
def find(payload: FindIn, request: Request):
    ip = f"ip:{ratelimit.client_ip(request)}"
    ratelimit.finder_lookups.check(ip)
    ratelimit.finder_lookups.hit(ip)
    firm = tenancy.firm_by_name(payload.name)
    url = tenancy.firm_url(firm["slug"]) if firm else ""
    if not firm or not url:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No Karpul goes by that name")
    return FindOut(name=firm["name"], url=url)


@router.get("/tls-ask", status_code=status.HTTP_200_OK)
def tls_ask(domain: Annotated[str, Query(max_length=253)] = ""):
    base = tenancy.base_domain()
    name = tenancy.host_name(domain)
    if not base or not (name == base or name.endswith("." + base)):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not ours")
    kind, _ = tenancy.site(name)
    if kind == "none":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not ours")
    return {"ok": True}
