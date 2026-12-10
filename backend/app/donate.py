"""Where a donation goes: a Serbian dinar account, paid by scanning an NBS IPS
QR code with any bank's app (`DonateSheet` in the frontend builds the code).

Two settings, read per call like the other knobs: `KARPUL_DONATE_ACCOUNT`, the
account as people write it (`160-5100000000000-80`, or the 18 figures), and
`KARPUL_DONATE_NAME`, whose account it is (the code's payee, at most 70
characters). With either missing, or an account that fails its check digits,
there is nothing to donate to and the app shows no way to.
"""

import logging
import os
import re

log = logging.getLogger(__name__)

# The IPS code's own limit on the payee's name (tag N).
MAX_NAME = 70
_PARTS = re.compile(r"^(\d{3})-(\d{1,13})-(\d{2})$")


def normalise_account(raw: str) -> str | None:
    """The 18 figures an IPS code wants, or None for something that is not a
    Serbian account: three for the bank, the middle padded with zeros to
    thirteen, two check digits, the whole number 1 modulo 97 (ISO 7064)."""
    text = re.sub(r"\s+", "", raw or "")
    parts = _PARTS.match(text)
    if parts:
        bank, middle, check = parts.groups()
        digits = bank + middle.zfill(13) + check
    elif re.fullmatch(r"\d{18}", text):
        digits = text
    else:
        return None
    return digits if int(digits) % 97 == 1 else None


def donate_config() -> dict:
    """`{"enabled": False}`, or the account and the name to pay."""
    raw_account = os.getenv("KARPUL_DONATE_ACCOUNT", "").strip()
    name = " ".join(os.getenv("KARPUL_DONATE_NAME", "").split())
    if not raw_account or not name:
        return {"enabled": False, "account": None, "name": None}
    account = normalise_account(raw_account)
    if account is None or len(name) > MAX_NAME or "|" in name:
        log.warning("KARPUL_DONATE_ACCOUNT / KARPUL_DONATE_NAME are set but not usable; donations stay off")
        return {"enabled": False, "account": None, "name": None}
    return {"enabled": True, "account": account, "name": name}
