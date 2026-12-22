"""Guest groups: a driver's named groups beside the guest list, and a private
ride that is for some of them and does not exist for the rest."""

from datetime import date, timedelta

from sqlmodel import Session, select

from app.models import GroupMember, GuestGroup

TOMORROW = (date.today() + timedelta(days=1)).isoformat()


def as_(name):
    return {"X-User-Name": name}


def user_id(client, name):
    return client.get("/api/auth/me", headers=as_(name)).json()["id"]


def group(client, owner, name, *members):
    made = client.post("/api/guests/groups", json={"name": name}, headers=as_(owner))
    assert made.status_code == 201, made.text
    gid = made.json()["groups"][-1]["id"]
    for member in members:
        assert client.put(f"/api/guests/groups/{gid}/members/{user_id(client, member)}", headers=as_(owner)).status_code == 200
    return gid


def private_ride(client, **more):
    payload = {
        "ride_date": TOMORROW,
        "car_type": "own",
        "car_name": "Blue Golf",
        "driver_name": "Ana",
        "origin": "Novi Sad",
        "destination": "HQ",
        "departure_time": "07:30",
        "seats": 2,
        "is_private": True,
        **more,
    }
    made = client.post("/api/rides", json=payload)
    assert made.status_code == 201, made.text
    return made.json()


def sees(client, name, ride):
    listed = any(r["id"] == ride["id"] for r in client.get("/api/rides", headers=as_(name)).json())
    by_id = client.get(f"/api/rides/{ride['id']}", headers=as_(name)).status_code == 200
    assert listed == by_id
    return listed


def get_in(client, ride, name):
    return client.post(f"/api/rides/{ride['id']}/bookings", json={"passenger_name": name}, headers=as_(name))


def test_a_ride_for_one_group_does_not_exist_for_the_other(client):
    football = group(client, "Ana", "Football", "Bojan")
    group(client, "Ana", "Neighbours", "Mila")
    ride = private_ride(client, guest_groups=[football])
    assert ride["guest_groups"] == [football]

    assert sees(client, "Bojan", ride) and not sees(client, "Mila", ride)
    assert get_in(client, ride, "Bojan").status_code == 201
    assert get_in(client, ride, "Mila").status_code == 404


def test_a_ride_can_be_for_several_groups_and_the_guest_list(client):
    football = group(client, "Ana", "Football", "Bojan")
    neighbours = group(client, "Ana", "Neighbours", "Mila")
    client.put(f"/api/guests/{user_id(client, 'Vuk')}", headers=as_("Ana"))
    user_id(client, "Zora")

    both = private_ride(client, guest_groups=[football, neighbours])
    assert sees(client, "Bojan", both) and sees(client, "Mila", both) and not sees(client, "Vuk", both)

    with_list = private_ride(client, departure_time="09:00", guest_groups=[0, football])
    assert sees(client, "Vuk", with_list) and sees(client, "Bojan", with_list) and not sees(client, "Mila", with_list)
    assert not sees(client, "Zora", both) and not sees(client, "Zora", with_list)


def test_a_private_ride_with_no_groups_named_is_for_the_guest_list(client):
    group(client, "Ana", "Football", "Bojan")
    client.put(f"/api/guests/{user_id(client, 'Vuk')}", headers=as_("Ana"))
    ride = private_ride(client)
    assert ride["guest_groups"] == [0]
    assert sees(client, "Vuk", ride) and not sees(client, "Bojan", ride)


def test_changing_who_a_ride_is_for_moves_it_between_boards(client):
    football = group(client, "Ana", "Football", "Bojan")
    neighbours = group(client, "Ana", "Neighbours", "Mila")
    ride = private_ride(client, guest_groups=[football])
    moved = client.patch(f"/api/rides/{ride['id']}", json={"guest_groups": [neighbours]}, headers=as_("Ana"))
    assert moved.status_code == 200 and moved.json()["guest_groups"] == [neighbours]
    assert sees(client, "Mila", ride) and not sees(client, "Bojan", ride)

    # An edit that says nothing of the groups leaves them alone.
    renamed = client.patch(f"/api/rides/{ride['id']}", json={"name": "Away game"}, headers=as_("Ana"))
    assert renamed.json()["guest_groups"] == [neighbours]
    # Public again, and private once more: the guest list, not the old choice.
    client.patch(f"/api/rides/{ride['id']}", json={"is_private": False}, headers=as_("Ana"))
    assert client.get(f"/api/rides/{ride['id']}", headers=as_("Ana")).json()["guest_groups"] == []


def test_a_ride_names_only_its_drivers_groups(client):
    theirs = group(client, "Bojan", "Chess", "Mila")
    payload = {
        "ride_date": TOMORROW,
        "car_type": "own",
        "car_name": "Blue Golf",
        "driver_name": "Ana",
        "origin": "Novi Sad",
        "destination": "HQ",
        "departure_time": "07:30",
        "seats": 2,
        "is_private": True,
        "guest_groups": [theirs],
    }
    refused = client.post("/api/rides", json=payload)
    assert refused.status_code == 422 and "guest groups" in refused.json()["detail"]
    ride = private_ride(client)
    assert client.patch(f"/api/rides/{ride['id']}", json={"guest_groups": [theirs]}, headers=as_("Ana")).status_code == 422


def test_out_of_the_group_is_out_of_its_rides_and_queue(client):
    football = group(client, "Ana", "Football", "Bojan", "Mila", "Vuk")
    ride = private_ride(client, seats=1, guest_groups=[football])
    assert get_in(client, ride, "Bojan").status_code == 201
    assert client.post(f"/api/rides/{ride['id']}/waitlist", json={"pickup": ""}, headers=as_("Mila")).status_code == 201

    gone = client.delete(f"/api/guests/groups/{football}/members/{user_id(client, 'Mila')}", headers=as_("Ana"))
    assert [m["display_name"] for m in gone.json()["groups"][0]["members"]] == ["Bojan", "Vuk"]
    assert not sees(client, "Mila", ride)
    assert client.get(f"/api/rides/{ride['id']}", headers=as_("Ana")).json()["waitlist"] == []
    # A seat already taken stays, whatever the group says now.
    client.delete(f"/api/guests/groups/{football}/members/{user_id(client, 'Bojan')}", headers=as_("Ana"))
    assert sees(client, "Bojan", ride)


def test_a_deleted_group_leaves_its_rides_for_nobody_not_for_the_list(client, engine):
    football = group(client, "Ana", "Football", "Bojan")
    client.put(f"/api/guests/{user_id(client, 'Vuk')}", headers=as_("Ana"))
    only = private_ride(client, guest_groups=[football])
    shared = private_ride(client, departure_time="09:00", guest_groups=[0, football])

    left = client.delete(f"/api/guests/groups/{football}", headers=as_("Ana"))
    assert left.status_code == 200 and left.json()["groups"] == []
    assert client.get(f"/api/rides/{only['id']}", headers=as_("Ana")).json()["guest_groups"] == []
    assert not sees(client, "Bojan", only) and not sees(client, "Vuk", only)
    assert sees(client, "Vuk", shared) and not sees(client, "Bojan", shared)
    with Session(engine) as session:
        assert session.exec(select(GroupMember)).all() == []


def test_groups_are_their_owners(client):
    football = group(client, "Ana", "Football", "Bojan")
    assert client.get("/api/guests", headers=as_("Bojan")).json()["groups"] == []
    bojan = user_id(client, "Bojan")
    for call in (
        client.patch(f"/api/guests/groups/{football}", json={"name": "Mine now"}, headers=as_("Bojan")),
        client.put(f"/api/guests/groups/{football}/members/{bojan}", headers=as_("Mila")),
        client.delete(f"/api/guests/groups/{football}/members/{bojan}", headers=as_("Mila")),
    ):
        assert call.status_code == 404
    client.delete(f"/api/guests/groups/{football}", headers=as_("Bojan"))
    assert [g["name"] for g in client.get("/api/guests", headers=as_("Ana")).json()["groups"]] == ["Football"]


def test_naming_and_renaming_a_group(client):
    football = group(client, "Ana", "  Football   lot ")
    mine = client.get("/api/guests", headers=as_("Ana")).json()["groups"]
    assert mine == [{"id": football, "name": "Football lot", "members": []}]
    assert client.post("/api/guests/groups", json={"name": "football LOT"}, headers=as_("Ana")).status_code == 409
    assert client.post("/api/guests/groups", json={"name": "   "}, headers=as_("Ana")).status_code == 422
    other = group(client, "Ana", "Neighbours")
    assert client.patch(f"/api/guests/groups/{other}", json={"name": "Football lot"}, headers=as_("Ana")).status_code == 409
    renamed = client.patch(f"/api/guests/groups/{other}", json={"name": "Next door"}, headers=as_("Ana"))
    assert [g["name"] for g in renamed.json()["groups"]] == ["Football lot", "Next door"]
    assert client.put(f"/api/guests/groups/{other}/members/{user_id(client, 'Ana')}", headers=as_("Ana")).status_code == 422


def test_only_the_people_it_is_about_hear_of_a_group(client):
    football = group(client, "Ana", "Football")
    bojan = user_id(client, "Bojan")
    client.token_for("Mila")
    with client.websocket_connect("/api/ws", as_name="Bojan") as member:
        assert member.receive_json() == {"type": "hello"}
        client.put(f"/api/guests/groups/{football}/members/{bojan}", headers=as_("Ana"))
        assert member.receive_json() == {"type": "guests.changed"}
        ride = private_ride(client, guest_groups=[football])
        heard = member.receive_json()
        assert heard["type"] == "ride.created" and heard["ride"]["id"] == ride["id"]
    with client.websocket_connect("/api/ws", as_name="Mila") as bystander:
        assert bystander.receive_json() == {"type": "hello"}
        client.delete(f"/api/guests/groups/{football}/members/{bojan}", headers=as_("Ana"))
        private_ride(client, departure_time="09:00", guest_groups=[football])
        public = client.post("/api/rides", json={"ride_date": TOMORROW, "car_type": "own", "car_name": "Red Polo", "driver_name": "Zora", "origin": "A", "destination": "B", "departure_time": "10:00", "seats": 1}).json()
        heard = bystander.receive_json()
        assert heard["type"] == "ride.created" and heard["ride"]["id"] == public["id"]


def test_a_deleted_account_takes_its_groups_and_memberships(client, admin_auth, engine):
    football = group(client, "Ana", "Football", "Bojan")
    group(client, "Bojan", "Chess", "Ana")
    gone = client.delete(f"/api/admin/users/{user_id(client, 'Bojan')}", headers=admin_auth)
    assert gone.status_code in (200, 204), gone.text
    with Session(engine) as session:
        assert [g.id for g in session.exec(select(GuestGroup)).all()] == [football]
        assert session.exec(select(GroupMember)).all() == []
