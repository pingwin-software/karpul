"""`GET /api/people?q=`: the picker's search (routers/people.py)."""

NAMES = ["Ana Petrović", "Đorđe Ilić", "Marko Jovanović", "Jovana Marić", "Petar Anić"]


def found(client, q):
    r = client.get("/api/people", params={"q": q}, headers={"X-User-Name": "Ana Petrović"})
    assert r.status_code == 200, r.text
    return [p["display_name"] for p in r.json()]


def everyone(client):
    for name in NAMES:
        client.get("/api/people", headers={"X-User-Name": name})


def test_nobody_is_loaded_under_two_letters(client):
    everyone(client)
    assert found(client, "") == []
    assert found(client, "a") == []
    assert found(client, " a ") == []
    assert found(client, "a n") != []
    # With no `q` at all the list is whole, as the mail to the admins needs it.
    assert len(client.get("/api/people", headers={"X-User-Name": "Ana Petrović"}).json()) == len(NAMES)


def test_accents_case_and_word_order_do_not_matter(client):
    everyone(client)
    assert found(client, "JOVANOVIC") == ["Marko Jovanović"]
    assert found(client, "ilic djordje") == ["Đorđe Ilić"]
    assert found(client, "dorde") == ["Đorđe Ilić"]
    assert found(client, "petrović an") == ["Ana Petrović"]
    assert found(client, "zz") == []


def test_a_name_that_starts_like_the_query_comes_first(client):
    everyone(client)
    # "an" opens a word of Ana Petrović and Petar Anić; it is only inside the two others.
    assert found(client, "an") == ["Ana Petrović", "Petar Anić", "Jovana Marić", "Marko Jovanović"]


def test_the_search_needs_a_session(client):
    everyone(client)
    assert client.anon.get("/api/people", params={"q": "ana"}).status_code == 401
    assert client.get("/api/people", params={"q": "x" * 81}).status_code == 422
