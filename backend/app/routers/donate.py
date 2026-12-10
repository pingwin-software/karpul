"""`GET /api/donate`: the account a donation goes to (app/donate.py), for
anyone signed in. The app builds the NBS IPS QR code from it itself."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlmodel import Session

from ..auth import CredsDep, require_user
from ..database import get_session
from ..donate import donate_config
from ..schemas import DonateRead

router = APIRouter(tags=["donate"])

SessionDep = Annotated[Session, Depends(get_session)]


@router.get("/api/donate", response_model=DonateRead)
def donate(session: SessionDep, creds: CredsDep):
    require_user(session, creds)
    return donate_config()
