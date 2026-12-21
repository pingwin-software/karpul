"""The driver (or an admin) gives the car to a passenger in it
(POST /api/rides/{id}/give): the passenger drives, the old driver takes
their seat, or with `leave` gets out. And the rules around it: a driver who
cancels a shared car with passengers gives it to one of them or removes it
for everyone, and then does not get that car back that day; only an admin
takes someone else out of a shared car."""

from datetime import date, timedelta

from tests.test_takeover import ANA, BOB, CID, car, driver_gave_up, ride_with, sent, shared, uid  # noqa: F401 - fixtures

TODAY = date.today()


def car_with(client, car, *names, **overrides):  # noqa: F811
    ride = ride_with(client, car, *names, **overrides)
    return client.get(f"/api/rides/{ride['id']}").json()


def bob_seat(ride):
    return next(b for b in ride["bookings"] if b["passenger_name"] == "Bob Jović")


def test_the_driver_gives_the_car_to_a_passenger_and_takes_their_seat(client, car, sent):  # noqa: F811
    ride = car_with(client, car, "Bob Jović", "Cid Ilić", day=TODAY)
    ana, bob, cid = uid(client, ANA), uid(client, BOB), uid(client, CID)
    seat = bob_seat(ride)
    sent.clear()

    res = client.post(f"/api/rides/{ride['id']}/give", json={"booking_id": seat["id"]}, headers=ANA)
    assert res.status_code == 200, res.text
    given = res.json()
    assert given["driver_id"] == bob and given["driver_name"] == "Bob Jović"
    names = sorted(b["passenger_name"] for b in given["bookings"])
    assert names == ["Ana Petrović", "Cid Ilić"]
    ana_seat = next(b for b in given["bookings"] if b["passenger_id"] == ana)
    assert ana_seat["pickup"] == seat["pickup"]
    assert given["free_seats"] == ride["free_seats"]
    assert sent == [("ride_given", [bob]), ("driver_found", [cid])]

    # Bob runs it now, Ana is a passenger who may get out.
    assert client.patch(f"/api/rides/{ride['id']}", json={"notes": "x"}, headers=BOB).status_code == 200
    assert client.patch(f"/api/rides/{ride['id']}", json={"notes": "y"}, headers=ANA).status_code == 403
    assert client.delete(f"/api/rides/{ride['id']}/bookings/{ana_seat['id']}", headers=ANA).status_code in (200, 204)


def test_only_the_driver_or_an_admin_gives_the_car_away(client, car, admin_auth):  # noqa: F811
    ride = car_with(client, car, "Bob Jović", "Cid Ilić", day=TODAY + timedelta(days=3))
    seat = bob_seat(ride)
    url = f"/api/rides/{ride['id']}/give"
    assert client.post(url, json={"booking_id": seat["id"]}, headers=CID).status_code == 403
    assert client.post(url, json={"booking_id": seat["id"]}, headers=BOB).status_code == 403
    assert client.post(url, json={"booking_id": 99999}, headers=ANA).status_code == 404

    res = client.post(url, json={"booking_id": seat["id"]}, headers=admin_auth)
    assert res.status_code == 200, res.text
    assert res.json()["driver_name"] == "Bob Jović"
    log = client.get("/api/admin/log", headers=admin_auth).json()
    assert any(line["action"] == "car_given" for line in log)


def test_an_own_car_is_not_given_away(client):
    ride = client.post(
        "/api/rides",
        json={
            "ride_date": TODAY.isoformat(),
            "car_type": "own",
            "car_name": "Blue Golf",
            "driver_name": "Ana Petrović",
            "origin": "Novi Sad",
            "destination": "Beograd",
            "departure_time": "08:00",
            "seats": 2,
        },
        headers=ANA,
    ).json()
    client.post(f"/api/rides/{ride['id']}/bookings", json={"passenger_name": "Bob Jović"})
    seat = bob_seat(client.get(f"/api/rides/{ride['id']}").json())
    assert client.post(f"/api/rides/{ride['id']}/give", json={"booking_id": seat["id"]}, headers=ANA).status_code == 409


def test_a_ride_whose_driver_cancelled_is_not_given_away(client, car):  # noqa: F811
    ride = car_with(client, car, "Bob Jović", "Cid Ilić", day=TODAY + timedelta(days=3))
    seat = bob_seat(ride)
    driver_gave_up(ride)
    # Ana gave it up: she runs it no more, and Bob takes it over his own way.
    assert client.post(f"/api/rides/{ride['id']}/give", json={"booking_id": seat["id"]}, headers=ANA).status_code == 403


def test_a_driver_who_is_not_coming_gives_the_car_and_gets_out(client, car, sent):  # noqa: F811
    ride = car_with(client, car, "Bob Jović", "Cid Ilić", day=TODAY + timedelta(days=3))
    bob, cid = uid(client, BOB), uid(client, CID)
    sent.clear()
    res = client.post(f"/api/rides/{ride['id']}/give", json={"booking_id": bob_seat(ride)["id"], "leave": True}, headers=ANA)
    assert res.status_code == 200, res.text
    given = res.json()
    assert given["driver_id"] == bob
    assert [b["passenger_name"] for b in given["bookings"]] == ["Cid Ilić"]
    assert given["free_seats"] == ride["free_seats"] + 1
    assert sent == [("ride_given", [bob]), ("driver_found", [cid])]


def test_a_shared_car_removed_with_its_passengers_is_not_booked_again_that_day(client, car, sent, admin_auth):  # noqa: F811
    day = TODAY + timedelta(days=3)
    ride = car_with(client, car, "Bob Jović", day=day)
    bob = uid(client, BOB)
    sent.clear()
    # None of them can drive: the ride goes, for everyone, at once.
    assert client.delete(f"/api/rides/{ride['id']}", headers=ANA).status_code == 204
    assert client.get(f"/api/rides/{ride['id']}").status_code == 404
    assert ("ride_removed", [bob]) in sent

    # The same car again that day, empty: no.
    again = client.post("/api/rides", json=shared(car["id"], day=day, departure_time="09:00"), headers=ANA)
    assert again.status_code == 409
    assert "only an admin can book it for you again" in again.json()["detail"]
    # Nor by turning another ride of hers into that car that day.
    own = client.post(
        "/api/rides", json={**shared(car["id"], day=day), "car_type": "own", "car_name": "Blue Golf", "corporate_car_id": None}, headers=ANA
    )
    assert own.status_code == 201, own.text
    moved = client.patch(f"/api/rides/{own.json()['id']}", json={"car_type": "corporate", "corporate_car_id": car["id"]}, headers=ANA)
    assert moved.status_code == 409 and "only an admin" in moved.json()["detail"]
    # Someone else may take the car, and she may another day.
    cid_headers = {"X-User-Name": "Cid Ilić"}
    other = client.post("/api/rides", json=shared(car["id"], day=day, driver_name="Cid Ilić"), headers=cid_headers)
    assert other.status_code == 201, other.text
    client.delete(f"/api/rides/{other.json()['id']}", headers=cid_headers)
    assert client.post("/api/rides", json=shared(car["id"], day=day + timedelta(days=7)), headers=ANA).status_code == 201
    # An admin still can, for her.
    ana = uid(client, ANA)
    booked = client.post("/api/rides", json={**shared(car["id"], day=day), "driver_id": ana}, headers=admin_auth)
    assert booked.status_code == 201, booked.text


def test_an_empty_shared_car_is_just_removed_and_free_again(client, car):  # noqa: F811
    day = TODAY + timedelta(days=3)
    ride = car_with(client, car, day=day)
    assert client.delete(f"/api/rides/{ride['id']}", headers=ANA).status_code == 204
    assert client.post("/api/rides", json=shared(car["id"], day=day), headers=ANA).status_code == 201


def test_removing_the_following_keeps_the_shared_cars_with_people_in_them(client, car):  # noqa: F811
    first = TODAY + timedelta(days=3)
    series = client.post(
        "/api/rides", json={**shared(car["id"], day=first), "repeat_until": (first + timedelta(days=14)).isoformat()}, headers=ANA
    )
    assert series.status_code == 201, series.text
    week = client.get("/api/rides", params={"from": first.isoformat(), "to": (first + timedelta(days=14)).isoformat()}).json()
    mine = sorted((r for r in week if r["series_id"] == series.json()["series_id"]), key=lambda r: r["ride_date"])
    assert len(mine) == 3
    client.post(f"/api/rides/{mine[1]['id']}/bookings", json={"passenger_name": "Bob Jović"})
    assert client.delete(f"/api/rides/{mine[0]['id']}", params={"scope": "following"}, headers=ANA).status_code == 204
    left = [r["id"] for r in client.get("/api/rides", params={"from": first.isoformat(), "to": (first + timedelta(days=14)).isoformat()}).json()]
    assert left == [mine[1]["id"]]
    # Nor the one clicked, when it has people in it.
    assert client.delete(f"/api/rides/{mine[1]['id']}", params={"scope": "following"}, headers=ANA).status_code == 204
    assert client.get(f"/api/rides/{mine[1]['id']}").status_code == 200


def test_only_an_admin_takes_someone_else_out_of_a_shared_car(client, car, admin_auth):  # noqa: F811
    ride = car_with(client, car, "Bob Jović", "Cid Ilić", day=TODAY + timedelta(days=3), passengers_manage=True)
    bob_url = f"/api/rides/{ride['id']}/bookings/{bob_seat(ride)['id']}"
    for who in (ANA, {"X-User-Name": "Cid Ilić"}):
        res = client.delete(bob_url, headers=who)
        assert res.status_code == 403 and res.json()["detail"] == "In a shared car only an admin can take someone else out"
        assert client.get(f"{bob_url}/reachable", headers=who).status_code == 403
    assert client.delete(bob_url, headers=admin_auth).status_code == 200
    # Getting out yourself is always yours to do.
    cid = next(b for b in client.get(f"/api/rides/{ride['id']}").json()["bookings"] if b["passenger_name"] == "Cid Ilić")
    assert client.delete(f"/api/rides/{ride['id']}/bookings/{cid['id']}", headers={"X-User-Name": "Cid Ilić"}).status_code == 200
