"""Who may do what to a ride: the checks every ride router shares.

The driver runs their ride, and so does an admin, who schedules the company
cars for people and fixes what they got wrong (`may_run`). The seat list has
its own rule (`may_manage_seats`), and a private ride its guest list:
who gets in (`invited`, `may_enter`) and who sees it at all (`may_see`,
`visible_to`, `audience`). Each is a plain function on the row and the
account, so the routers (`routers/rides.py`, `routers/odometer.py`,
`routers/waitlist.py`, `routers/thread.py`) read the same way; the frontend's
twins are `runs()` in lib/me.ts and `canManage` in CarDetail.tsx.
"""

from fastapi import HTTPException, status
from sqlmodel import Session

from .admin import admin_ids, is_admin
from .models import Booking, CarType, Ride, User
from .services import Invites, invites, is_passenger, is_person, ride_guest_ids


def get_ride_or_404(session: Session, ride_id: int, user: User | None = None) -> Ride:
    """The ride, for `user`: a private ride someone may not see (`may_see`)
    is not there for them, in the same words as one that does not exist."""
    ride = session.get(Ride, ride_id)
    if ride is None or (user is not None and not may_see(session, ride, user)):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ride not found")
    return ride


def is_driver(user: User, ride: Ride) -> bool:
    """A driver who cancelled a shared car into `needs_driver` gave the ride
    up: the name stays on it until someone takes over, the say does not."""
    return not ride.needs_driver and is_person(user, ride.driver_id, ride.driver_name)


def may_run(user: User, ride: Ride) -> bool:
    """Who may edit or remove a ride: its driver, or an admin."""
    return is_driver(user, ride) or is_admin(user)


def on_behalf(user: User, ride: Ride) -> bool:
    """An admin acting on a ride that is not theirs: what the admin's log records."""
    return not is_driver(user, ride) and is_admin(user)


def driver_unless_actor(user: User, ride: Ride) -> list[int | None]:
    """The driver, to be told what an admin did to their ride; nobody when the
    driver did it themself."""
    return [] if is_driver(user, ride) else [ride.driver_id]


def booking_of(ride: Ride, user: User) -> Booking | None:
    return next((b for b in ride.bookings if is_passenger(user, b)), None)


def may_manage_seats(ride: Ride, user: User) -> bool:
    """Who may put other people in this car or take them out.

    The driver always can, and so can an admin. Passengers can too, but only
    while the driver has switched `passengers_manage` on for the ride; each
    passenger can always leave on their own (that is not "managing").
    """
    if may_run(user, ride):
        return True
    return ride.passengers_manage and booking_of(ride, user) is not None


def may_take_out(ride: Ride, user: User) -> bool:
    """Taking someone else out of the car, on top of `may_manage_seats`. Not
    in a shared car, unless an admin: there a driver who no longer wants the
    passengers gives the car to one of them or removes the ride, rather than
    emptying it and keeping the car (routers/rides.delete_ride)."""
    return ride.car_type != CarType.corporate or is_admin(user)


def invited(session: Session, ride: Ride, user: User) -> bool:
    """Whether this ride is for `user`: on the driver's guest list or in one
    of the driver's groups, whichever the ride names (`Ride.guest_groups`)."""
    return user.id in ride_guest_ids(session, ride)


def may_enter(session: Session, ride: Ride, user: User) -> bool:
    """Who may take a seat in this car themself: anyone, unless the ride is
    private (`Ride.is_private`); then only the driver's guests, and whoever
    runs the ride. The driver (or an admin) may still put anyone in by hand:
    that is the driver letting them in."""
    return not ride.is_private or may_run(user, ride) or invited(session, ride, user)


# --- who sees a private ride ---------------------------------------------------
# A private ride is not on the board for everyone: only its driver, the
# driver's guests, whoever is already in the car or in its queue, and the
# admins (who run every ride) see it. To anyone else it does not exist: not in
# the list, not by its id, not over the live socket.


def in_ride(ride: Ride, user: User) -> bool:
    """In the car or in its queue."""
    return booking_of(ride, user) is not None or any(e.user_id == user.id for e in ride.waitlist)


def visible_to(ride: Ride, user: User, let_in: Invites) -> bool:
    """`may_see` for a whole list: `let_in` is `services.invites` for `user`, asked once."""
    if not ride.is_private or may_run(user, ride):
        return True
    return let_in.covers(ride) or in_ride(ride, user)


def may_see(session: Session, ride: Ride, user: User) -> bool:
    return not ride.is_private or visible_to(ride, user, invites(session, user.id))


def audience(session: Session, ride: Ride) -> set[int] | None:
    """The accounts a ride's news goes to over the socket: None for everyone,
    else exactly the people `may_see` answers yes to."""
    if not ride.is_private:
        return None
    ids = {ride.driver_id, *admin_ids(session), *ride_guest_ids(session, ride)}
    ids.update(b.passenger_id for b in ride.bookings)
    ids.update(e.user_id for e in ride.waitlist)
    return {i for i in ids if i is not None}
