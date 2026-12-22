"""A ride's name, a private ride and its driver's guest list, and the key a
ride's link carries (`services.share_key`)."""

from datetime import date, time, timedelta

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.main import mount_frontend, ride_preview_tags
from app.models import Booking, Guest, Ride
from app.services import share_key

TOMORROW = (date.today() + timedelta(days=1)).isoformat()


def own_ride(**overrides):
    base = {
        "ride_date": TOMORROW,
        "car_type": "own",
        "car_name": "Blue Golf",
        "driver_name": "Ana",
        "origin": "Novi Sad",
        "destination": "HQ",
        "departure_time": "07:30",
        "return_time": "16:30",
        "seats": 2,
    }
    base.update(overrides)
    return base


def as_(name):
    return {"X-User-Name": name}


def user_id(client, name):
    return client.get("/api/auth/me", headers=as_(name)).json()["id"]


def invite(client, owner, guest):
    return client.put(f"/api/guests/{user_id(client, guest)}", headers=as_(owner))


def get_in(client, ride, name, **more):
    return client.post(f"/api/rides/{ride['id']}/bookings", json={"passenger_name": name, **more}, headers=as_(name))


# --- a ride's name ------------------------------------------------------------


def test_a_ride_can_be_named_and_renamed(client):
    ride = client.post("/api/rides", json=own_ride(name="  Team   offsite ")).json()
    assert ride["name"] == "Team offsite"
    assert client.post("/api/rides", json=own_ride(departure_time="09:00")).json()["name"] == ""

    renamed = client.patch(f"/api/rides/{ride['id']}", json={"name": "Offsite, day one"}, headers=as_("Ana"))
    assert renamed.status_code == 200 and renamed.json()["name"] == "Offsite, day one"
    cleared = client.patch(f"/api/rides/{ride['id']}", json={"name": ""}, headers=as_("Ana"))
    assert cleared.json()["name"] == ""


def test_a_name_is_one_short_line(client):
    assert client.post("/api/rides", json=own_ride(name="x" * 61)).status_code == 422
    assert client.post("/api/rides", json=own_ride(name="x" * 60)).status_code == 201


def test_a_rename_asks_nobody(client):
    """A name is no part of the plan the passengers got in for."""
    ride = client.post("/api/rides", json=own_ride()).json()
    get_in(client, ride, "Bojan")
    after = client.patch(f"/api/rides/{ride['id']}", json={"name": "Friday run"}, headers=as_("Ana")).json()
    assert after["name"] == "Friday run" and after["proposal"] is None


def test_every_week_of_a_series_has_the_name(client):
    until = (date.today() + timedelta(days=15)).isoformat()
    first = client.post("/api/rides", json=own_ride(name="Gym", is_private=True, repeat_until=until)).json()
    rides = client.get(f"/api/rides?from={TOMORROW}&to={until}", headers=as_("Ana")).json()
    series = [r for r in rides if r["series_id"] == first["series_id"]]
    assert len(series) == 3 and all(r["name"] == "Gym" and r["is_private"] for r in series)


def test_the_calendar_goes_by_the_name(client):
    ride = client.post("/api/rides", json=own_ride(name="Airport run")).json()
    ics = client.get(f"/api/rides/{ride['id']}/calendar.ics", headers=as_("Ana")).text
    assert "SUMMARY:Karpul: Airport run" in ics
    assert "Novi Sad to HQ (Ana)" in ics


# --- a private ride -----------------------------------------------------------


def test_a_private_ride_takes_only_the_drivers_guests(client):
    ride = client.post("/api/rides", json=own_ride(is_private=True)).json()
    assert ride["is_private"] is True

    # To anyone else it is not there, in the words of a ride that never was.
    refused = get_in(client, ride, "Bojan")
    assert refused.status_code == 404 and refused.json()["detail"] == "Ride not found"

    assert invite(client, "Ana", "Bojan").status_code == 200
    assert get_in(client, ride, "Bojan").status_code == 201
    # Being on Ana's list opens Ana's rides, nobody else's.
    other = client.post("/api/rides", json=own_ride(driver_name="Mila", is_private=True)).json()
    assert get_in(client, other, "Bojan").status_code == 404


def board(client, name):
    return [r["id"] for r in client.get(f"/api/rides?date={TOMORROW}", headers=as_(name)).json()]


def test_only_the_people_it_is_for_see_a_private_ride(client, admin_auth):
    ride = client.post("/api/rides", json=own_ride(is_private=True)).json()
    rid = ride["id"]
    invite(client, "Ana", "Bojan")
    # Mila is on no list: the driver put her in by hand.
    client.post(f"/api/rides/{rid}/bookings", json={"passenger_name": "Mila", "passenger_id": user_id(client, "Mila")}, headers=as_("Ana"))

    for name in ("Ana", "Bojan", "Mila"):
        assert board(client, name) == [rid]
        assert client.get(f"/api/rides/{rid}", headers=as_(name)).status_code == 200
    assert [r["id"] for r in client.get(f"/api/rides?date={TOMORROW}", headers=admin_auth).json()] == [rid]

    assert board(client, "Zoran") == []
    for path in ("", "/bookings", "/messages", "/calendar.ics"):
        assert client.get(f"/api/rides/{rid}{path}", headers=as_("Zoran")).status_code == 404
    assert client.post(f"/api/rides/{rid}/messages", json={"body": "hello?"}, headers=as_("Zoran")).status_code == 404
    assert client.post(f"/api/rides/{rid}/waitlist", json={"pickup": ""}, headers=as_("Zoran")).status_code == 404

    # Out of the car and on no list, Mila no longer sees it either.
    seat = client.get(f"/api/rides/{rid}", headers=as_("Mila")).json()["bookings"][0]["id"]
    assert client.delete(f"/api/rides/{rid}/bookings/{seat}", headers=as_("Mila")).status_code == 200
    assert board(client, "Mila") == []
    # And off the list, neither does Bojan.
    client.delete(f"/api/guests/{user_id(client, 'Bojan')}", headers=as_("Ana"))
    assert board(client, "Bojan") == []


def test_a_shared_car_is_never_private(client, admin_auth):
    car = client.post("/api/cars/corporate", json={"name": "Mazda 6e", "plate": "BG-1", "passenger_seats": 4}, headers=admin_auth).json()
    shared = own_ride(car_type="corporate", corporate_car_id=car["id"], car_name="")
    refused = client.post("/api/rides", json={**shared, "is_private": True})
    assert refused.status_code == 422 and "A ride in a shared car cannot be private" in refused.text
    # Nor does a private ride move into one and stay private.
    mine = client.post("/api/rides", json=own_ride(is_private=True)).json()
    moved = client.patch(f"/api/rides/{mine['id']}", json={"car_type": "corporate", "corporate_car_id": car["id"]}, headers=as_("Ana"))
    assert moved.status_code == 422
    opened = client.patch(
        f"/api/rides/{mine['id']}", json={"car_type": "corporate", "corporate_car_id": car["id"], "is_private": False}, headers=as_("Ana")
    )
    assert opened.status_code == 200 and opened.json()["is_private"] is False


def test_the_driver_lets_in_whoever_they_put_in(client):
    ride = client.post("/api/rides", json=own_ride(is_private=True)).json()
    r = client.post(
        f"/api/rides/{ride['id']}/bookings",
        json={"passenger_name": "Bojan", "passenger_id": user_id(client, "Bojan")},
        headers=as_("Ana"),
    )
    assert r.status_code == 201 and [b["passenger_name"] for b in r.json()["bookings"]] == ["Bojan"]


def test_an_admin_runs_a_private_ride_like_any_other(client, admin_auth):
    ride = client.post("/api/rides", json=own_ride(is_private=True)).json()
    r = client.post(
        f"/api/rides/{ride['id']}/bookings",
        json={"passenger_name": "Bojan", "passenger_id": user_id(client, "Bojan")},
        headers=admin_auth,
    )
    assert r.status_code == 201


def test_a_passenger_with_the_list_adds_only_guests(client):
    """`passengers_manage` hands the passengers the seat list, not the door."""
    ride = client.post("/api/rides", json=own_ride(is_private=True, passengers_manage=True, seats=3)).json()
    invite(client, "Ana", "Bojan")
    invite(client, "Ana", "Mila")
    get_in(client, ride, "Bojan")

    def add(name):
        return client.post(
            f"/api/rides/{ride['id']}/bookings",
            json={"passenger_name": name, "passenger_id": user_id(client, name)},
            headers=as_("Bojan"),
        )

    assert add("Mila").status_code == 201
    stranger = add("Zoran")
    assert stranger.status_code == 403
    assert stranger.json()["detail"] == "This ride is private: only the driver can add someone who is not on their guest list"


def test_going_private_keeps_the_seats_and_clears_the_queue(client):
    ride = client.post("/api/rides", json=own_ride(seats=1)).json()
    get_in(client, ride, "Bojan")
    for name in ("Mila", "Zoran"):
        assert client.post(f"/api/rides/{ride['id']}/waitlist", json={"pickup": ""}, headers=as_(name)).status_code == 201
    invite(client, "Ana", "Mila")

    private = client.patch(f"/api/rides/{ride['id']}", json={"is_private": True}, headers=as_("Ana")).json()
    assert [b["passenger_name"] for b in private["bookings"]] == ["Bojan"]
    assert [w["name"] for w in private["waitlist"]] == ["Mila"]
    # And nobody who is not a guest queues from then on: the ride is not there for them.
    late = client.post(f"/api/rides/{ride['id']}/waitlist", json={"pickup": ""}, headers=as_("Zoran"))
    assert late.status_code == 404


def test_off_the_list_is_out_of_the_queue_but_not_out_of_the_car(client):
    seated = client.post("/api/rides", json=own_ride(is_private=True, seats=1)).json()
    queued = client.post("/api/rides", json=own_ride(is_private=True, seats=1, ride_date=(date.today() + timedelta(days=2)).isoformat())).json()
    invite(client, "Ana", "Bojan")
    invite(client, "Ana", "Mila")
    get_in(client, seated, "Bojan")
    get_in(client, queued, "Mila")
    assert client.post(f"/api/rides/{queued['id']}/waitlist", json={"pickup": ""}, headers=as_("Bojan")).status_code == 201

    left = client.delete(f"/api/guests/{user_id(client, 'Bojan')}", headers=as_("Ana")).json()
    assert [g["display_name"] for g in left["guests"]] == ["Mila"]
    assert [b["passenger_name"] for b in client.get(f"/api/rides/{seated['id']}", headers=as_("Ana")).json()["bookings"]] == ["Bojan"]
    assert client.get(f"/api/rides/{queued['id']}", headers=as_("Ana")).json()["waitlist"] == []


# --- the guest list -----------------------------------------------------------


def test_the_list_is_its_owners(client):
    invite(client, "Ana", "Bojan")
    invite(client, "Ana", "Mila")
    invite(client, "Ana", "Bojan")  # twice is once

    ana = client.get("/api/guests", headers=as_("Ana")).json()
    assert [g["display_name"] for g in ana["guests"]] == ["Bojan", "Mila"]
    # A guest reads nothing of it, not even that they are on it.
    assert client.get("/api/guests", headers=as_("Bojan")).json() == {"guests": [], "groups": []}


def test_what_cannot_go_on_a_list(client):
    assert client.put(f"/api/guests/{user_id(client, 'Ana')}", headers=as_("Ana")).status_code == 422
    assert client.put("/api/guests/99999", headers=as_("Ana")).status_code == 404
    assert client.anon.get("/api/guests").status_code == 401


def test_only_the_two_of_them_hear_about_a_list(client):
    bojan = user_id(client, "Bojan")
    client.token_for("Ana")
    client.token_for("Mila")
    with client.websocket_connect("/api/ws", as_name="Bojan") as guest:
        assert guest.receive_json() == {"type": "hello"}
        client.put(f"/api/guests/{bojan}", headers=as_("Ana"))
        assert guest.receive_json() == {"type": "guests.changed"}
    with client.websocket_connect("/api/ws", as_name="Mila") as bystander:
        assert bystander.receive_json() == {"type": "hello"}
        client.delete(f"/api/guests/{bojan}", headers=as_("Ana"))
        # The bystander's next word is about something else entirely.
        ride = client.post("/api/rides", json=own_ride()).json()
        heard = bystander.receive_json()
        assert heard["type"] == "ride.created" and heard["ride"]["id"] == ride["id"]


def test_a_private_rides_news_reaches_only_those_who_see_it(client):
    for name in ("Ana", "Bojan", "Mila"):
        client.token_for(name)
    invite(client, "Ana", "Bojan")
    with client.websocket_connect("/api/ws", as_name="Bojan") as guest:
        assert guest.receive_json() == {"type": "hello"}
        ride = client.post("/api/rides", json=own_ride(is_private=True)).json()
        heard = guest.receive_json()
        assert heard["type"] == "ride.created" and heard["ride"]["id"] == ride["id"]
    with client.websocket_connect("/api/ws", as_name="Mila") as bystander:
        assert bystander.receive_json() == {"type": "hello"}
        # Nothing of the private ride, whatever happens to it...
        client.patch(f"/api/rides/{ride['id']}", json={"name": "Hush"}, headers=as_("Ana"))
        client.delete(f"/api/rides/{ride['id']}", headers=as_("Ana"))
        # ...so the first thing a bystander hears is a ride for everyone.
        public = client.post("/api/rides", json=own_ride()).json()
        heard = bystander.receive_json()
        assert heard["type"] == "ride.created" and heard["ride"]["id"] == public["id"]
        # A ride on their board that goes private goes from it.
        client.patch(f"/api/rides/{public['id']}", json={"is_private": True}, headers=as_("Ana"))
        assert bystander.receive_json() == {"type": "ride.deleted", "ride_id": public["id"], "ride_date": TOMORROW}


def test_a_deleted_account_is_off_every_list(client, admin_auth, engine):
    invite(client, "Ana", "Bojan")
    invite(client, "Bojan", "Ana")
    assert client.delete(f"/api/admin/users/{user_id(client, 'Bojan')}", headers=admin_auth).status_code == 204
    with Session(engine) as session:
        assert session.exec(select(Guest)).all() == []


# --- the link -----------------------------------------------------------------


def _ride(**fields) -> Ride:
    base = dict(
        id=3, ride_date=date(2026, 9, 14), car_type="own", car_name="Golf", driver_name="Ana",
        origin="Belgrade Office", destination="NS Office", departure_time=time(7, 30), seats=2,
        bookings=[Booking(passenger_name="Bojan")],
    )
    return Ride(**{**base, **fields})


def _served(tmp_path, ride: Ride) -> TestClient:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><html><head><title>Karpul</title></head><body><div id='root'></div></body></html>")
    app = FastAPI()
    mount_frontend(app, dist, lambda ride_id: ride if ride_id == ride.id else None)
    return TestClient(app)


def test_a_named_rides_preview_leads_with_the_name():
    tags = ride_preview_tags(_ride(name="Offsite & back"))
    assert 'og:title" content="Offsite &amp; back"' in tags
    assert 'og:description" content="Ana drives Belgrade Office to NS Office. Mon 14 Sep at 07:30, Golf. 1 free seat."' in tags
    assert 'og:title" content="Ana drives Belgrade Office to NS Office"' in ride_preview_tags(_ride())


def test_a_private_rides_preview_says_nothing_of_it():
    tags = ride_preview_tags(_ride(name="Secret", is_private=True))
    assert 'og:title" content="A private ride"' in tags
    for word in ("Ana", "Belgrade", "Secret", "Golf", "07:30"):
        assert word not in tags


def test_the_key_follows_the_ride_and_what_its_preview_says(client):
    first = client.post("/api/rides", json=own_ride(origin="Office", destination="Office")).json()
    assert len(first["share_key"]) == 10
    # The words change, the ride does not: the head of the key stays.
    edited = client.patch(f"/api/rides/{first['id']}", json={"origin": "Belgrade Office"}, headers=as_("Ana")).json()
    assert edited["share_key"][:6] == first["share_key"][:6] and edited["share_key"] != first["share_key"]
    # SQLite hands a removed ride's id to the next one; the key tells them apart.
    client.delete(f"/api/rides/{first['id']}", headers=as_("Ana"))
    second = client.post("/api/rides", json=own_ride(origin="Belgrade Office", destination="NS Office")).json()
    assert second["id"] == first["id"]
    assert second["share_key"][:6] != first["share_key"][:6]


def test_a_link_to_a_ride_that_had_the_id_before_gets_no_preview(tmp_path):
    ride = _ride()
    served = _served(tmp_path, ride)
    key = share_key(ride)
    assert "NS Office" in served.get(f"/ride/3?k={key}").text
    # A bare address (a notification's) still previews; so does one whose tail is old.
    assert "NS Office" in served.get("/ride/3").text
    assert "NS Office" in served.get(f"/ride/3?k={key[:6]}0000").text
    stale = served.get(f"/ride/3?k=000000{key[6:]}")
    assert stale.status_code == 200 and "og:title" not in stale.text and "id='root'" in stale.text


def test_a_private_rides_places_are_not_suggested_to_everyone(client, engine):
    from app.models import KnownPlace

    pins = {"Joe's garage": {"lat": 45.25, "lng": 19.84}}
    client.post("/api/rides", json=own_ride(destination="Joe's garage", points=pins, is_private=True))
    with Session(engine) as session:
        assert [p.name for p in session.exec(select(KnownPlace).where(KnownPlace.kind == "learned"))] == []
    client.post("/api/rides", json=own_ride(destination="Joe's garage", points=pins, departure_time="09:00"))
    with Session(engine) as session:
        assert [p.name for p in session.exec(select(KnownPlace).where(KnownPlace.kind == "learned"))] == ["Joe's garage"]
