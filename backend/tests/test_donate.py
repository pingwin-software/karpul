"""The donation account (app/donate.py, GET /api/donate)."""

import pytest

from app.donate import normalise_account


@pytest.mark.parametrize(
    ("raw", "digits"),
    [
        # The NBS's own examples of an account written short and in full.
        ("840-955845-10", "840000000095584510"),
        ("165-55-74", "165000000000005574"),
        ("310-1234567891211-86", "310123456789121186"),
        ("310123456789121186", "310123456789121186"),
        (" 840 - 955845 - 10 ", "840000000095584510"),
    ],
)
def test_accounts_are_written_out_in_eighteen_figures(raw, digits):
    assert normalise_account(raw) == digits


@pytest.mark.parametrize("raw", ["840-955845-11", "84-955845-10", "1234", "", "abc-def-gh", "8400000000955845100"])
def test_a_wrong_account_is_refused(raw):
    assert normalise_account(raw) is None


def test_off_until_both_settings_are_there(client, monkeypatch):
    assert client.get("/api/donate").json() == {"enabled": False, "account": None, "name": None}
    monkeypatch.setenv("KARPUL_DONATE_ACCOUNT", "840-955845-10")
    assert client.get("/api/donate").json()["enabled"] is False
    monkeypatch.setenv("KARPUL_DONATE_NAME", "  Pera   Perić ")
    assert client.get("/api/donate").json() == {"enabled": True, "account": "840000000095584510", "name": "Pera Perić"}


def test_off_for_an_account_that_fails_its_check(client, monkeypatch):
    monkeypatch.setenv("KARPUL_DONATE_ACCOUNT", "840-955845-11")
    monkeypatch.setenv("KARPUL_DONATE_NAME", "Pera Perić")
    assert client.get("/api/donate").json()["enabled"] is False


def test_off_for_a_name_the_code_cannot_carry(client, monkeypatch):
    monkeypatch.setenv("KARPUL_DONATE_ACCOUNT", "840-955845-10")
    monkeypatch.setenv("KARPUL_DONATE_NAME", "Pera|Perić")
    assert client.get("/api/donate").json()["enabled"] is False
    monkeypatch.setenv("KARPUL_DONATE_NAME", "x" * 71)
    assert client.get("/api/donate").json()["enabled"] is False


def test_only_for_someone_signed_in(client, monkeypatch):
    monkeypatch.setenv("KARPUL_DONATE_ACCOUNT", "840-955845-10")
    monkeypatch.setenv("KARPUL_DONATE_NAME", "Pera Perić")
    assert client.anon.get("/api/donate").status_code == 401
