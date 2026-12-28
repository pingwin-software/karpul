"""SQLModel tables."""

from datetime import date, datetime, time, timezone
from enum import Enum

from sqlalchemy import DateTime, UniqueConstraint
from sqlmodel import Field, Relationship, SQLModel


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class CarType(str, Enum):
    corporate = "corporate"
    own = "own"


class User(SQLModel, table=True):
    """A person with an account: username, password and their real name, plus
    a mobile number if they choose to give it. There is no email: the office
    mail writes addresses from names (`lib/carMail.ts`), and the old column is
    dropped on start (`database.DROPPED_COLUMNS`).

    The rest of the app identifies people by the name they show to colleagues
    (`Ride.driver_name`, `Booking.passenger_name`), so the account owns that
    name: `display_name` is "<first> <last>" and `name_key` is its normalised
    form (services.norm_name), kept unique so two accounts can never answer to
    the same name on the board.

    The table is `appuser`, not `user`: "user" is a reserved word in some SQL
    dialects and quoting it everywhere is a trap for later.
    """

    __tablename__ = "appuser"

    id: int | None = Field(default=None, primary_key=True)
    # Lowercased on the way in, so a login is case-insensitive.
    username: str = Field(unique=True, index=True)
    # Optional; shown on the rides this person drives, for a "call the driver" button.
    phone: str | None = Field(default=None)
    first_name: str
    last_name: str
    # norm_name(display_name); unique, see the class docstring.
    name_key: str = Field(unique=True, index=True)
    # "pbkdf2_sha256$<rounds>$<salt hex>$<hash hex>" (app/auth.py). Never the password.
    password_hash: str
    # May manage the company-car pool and the accounts (app/admin.py). The
    # usernames in KARPUL_ADMINS are admins whatever this says.
    # A server default too, so rebuilding an old table (database.rebuild_tables)
    # can copy rows that predate the column.
    is_admin: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    # The secret in this person's calendar feed address (/api/calendar/<token>.ics):
    # a calendar app cannot send a bearer token, so the URL is the credential.
    # Kept in the clear because the owner has to be shown it again; rotating it
    # (POST /api/auth/me/calendar-token) cuts off every old subscription.
    calendar_token: str | None = Field(default=None, index=True)
    # The kinds of push this person switched off (app/push.py CATEGORIES),
    # comma-separated; "" is everything on. Per account, so it holds in every
    # browser they turned notifications on in.
    push_muted: str = Field(default="", sa_column_kwargs={"server_default": ""})
    # How many minutes before departure this person wants the reminder
    # (app/reminders.py); one of reminders.LEAD_CHOICES.
    remind_before: int = Field(default=30, sa_column_kwargs={"server_default": "30"})
    # A new ride's form starts as a copy of the last ride this person drove
    # (`GET /api/rides/last`): car, seats, times, route and the rest, on the
    # day picked. Per account, so it holds in every browser.
    prefill_rides: bool = Field(default=True, sa_column_kwargs={"server_default": "1"})
    # The team or cost centre, set by an admin; the month summary groups by it.
    department: str = Field(default="", sa_column_kwargs={"server_default": ""})
    # This person's own share of shared-car rides a week, when it differs
    # from the office's (app/fleet.py, `share_per_week`); None follows the office.
    shared_per_week: int | None = None
    # Switched off by an admin (someone who left): cannot sign in, is not
    # offered as a colleague, keeps their history under their name.
    disabled: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    created_at: datetime = Field(default_factory=utcnow)

    sessions: list["AuthSession"] = Relationship(
        back_populates="user",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )

    @property
    def display_name(self) -> str:
        """How this person appears in a car."""
        return f"{self.first_name} {self.last_name}".strip()


class AuthSession(SQLModel, table=True):
    """One signed-in browser. The token itself is never stored, only its SHA-256,
    so a stolen database does not hand out sessions."""

    id: int | None = Field(default=None, primary_key=True)
    token_hash: str = Field(unique=True, index=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    created_at: datetime = Field(default_factory=utcnow)
    expires_at: datetime

    user: User = Relationship(back_populates="sessions")


class Passkey(SQLModel, table=True):
    """A passkey someone signs in with instead of their password
    (app/passkeys.py): the public half of a key pair that lives in their phone
    or laptop. Nothing here is a secret; a stolen database signs nobody in."""

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    # The authenticator's name for the credential, base64url.
    credential_id: str = Field(unique=True, index=True)
    # SubjectPublicKeyInfo (DER), base64url.
    public_key: str
    # The authenticator's signature counter at its last sign-in; 0 for the
    # passkeys that keep none.
    sign_count: int = 0
    # What the person sees in their list: the device it was made on.
    name: str = ""
    created_at: datetime = Field(default_factory=utcnow)
    last_used_at: datetime | None = None


class CorporateCar(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(index=True)
    plate: str = Field(unique=True)
    passenger_seats: int = Field(ge=1, le=8)
    active: bool = Field(default=True)
    # Where the car is kept: a new ride in it starts here unless the driver says otherwise.
    home: str = Field(default="", sa_column_kwargs={"server_default": ""})
    # Where `home` is on the map, when an admin pinned it (app/geo.py): a ride
    # in the car that starts there gets the pin.
    home_lat: float | None = None
    home_lng: float | None = None
    # The car's paperwork and upkeep (app/fleet.py): the admins are pushed
    # ahead of each date, and the shared cars' Upkeep tab lists what is due.
    registration_until: date | None = None
    insurance_until: date | None = None
    # The next service, by a day, by the odometer, or by whichever comes first.
    service_due_on: date | None = None
    service_due_km: int | None = None
    # What is on the wheels: "summer", "winter", "all_season" or "" (not said).
    # Summer tyres in the winter season (1 Nov to 1 Apr) are flagged.
    tyres: str = Field(default="", sa_column_kwargs={"server_default": ""})

    rides: list["Ride"] = Relationship(back_populates="corporate_car")


class Ride(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    ride_date: date = Field(index=True)
    car_type: CarType
    car_name: str
    corporate_car_id: int | None = Field(default=None, foreign_key="corporatecar.id")
    # Who drives: the account, and the name it went by, which is what the board
    # shows and what a rename rewrites. `driver_id` is None only for a ride from
    # before accounts whose driver never registered (database.link_people).
    driver_id: int | None = Field(default=None, foreign_key="appuser.id", index=True)
    driver_name: str = Field(index=True)
    origin: str
    destination: str
    departure_time: time
    return_time: time | None = None
    seats: int = Field(ge=0, le=8)
    notes: str = ""
    # What the driver calls the ride ("Team offsite", "Airport run"): shown as
    # its title wherever the ride is, and in the preview of its link. "" for none.
    name: str = Field(default="", sa_column_kwargs={"server_default": ""})
    # Driver's choice, own cars only: a private ride takes only the people on
    # the driver's guest list (`Guest`), and whoever the driver puts in by
    # hand (access.may_enter). Nobody else sees it at all (access.may_see).
    is_private: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    # Which of the driver's lists a private ride is for (services.ride_groups):
    # group ids, comma-separated, 0 for the guest list itself. Empty is the
    # guest list alone (every private ride from before groups); "-" is nobody.
    guest_groups: str = Field(default="", sa_column_kwargs={"server_default": ""})
    # Driver's choice: may the passengers add and remove each other? Off, only
    # the driver (and each passenger, for themself) touches the seat list.
    passengers_manage: bool = Field(default=False)
    # Extra pickup points the driver offers besides `origin`, one per line
    # (the API shows them as a list; see services.stops_from_text). A passenger
    # picks one of them, or the origin, in `Booking.pickup`.
    stops: str = ""
    # Pickup points before the origin, in the order the car reaches them: a
    # passenger collected on the way to the start. Same one-per-line text.
    stops_before: str = ""
    # Driver's choice: may a passenger put a new pickup point on the route
    # when getting in or moving? Off, only the driver (and an admin) adds them.
    passengers_add_stops: bool = Field(default=True)
    # Driver's hint: they would appreciate a coffee. Only ever shown.
    coffee_please: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    # The licence plate of an own car coming to the Beograd office, for the
    # garage's list of cars let in (offices.needs_garage): "" for none. An
    # admin adds it to that list by hand and ticks it off here
    # (`plate_registered`), which a changed plate undoes.
    plate: str = Field(default="", sa_column_kwargs={"server_default": ""})
    plate_registered: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    # A change the driver asked the passengers for (app/ride_edits.py
    # CONSENT_FIELDS), as JSON: {"by", "by_id", "fields": a RideUpdate,
    # "agreed": [account ids]}; "" when nothing is asked. Made once every
    # passenger with an account agrees, dropped when one declines.
    proposal: str = Field(default="", sa_column_kwargs={"server_default": ""})
    # Where the places of the route are on the map, as JSON: the place's
    # folded name (services.fold_name) to {"lat": .., "lng": ..}. Keyed by
    # name, not position, so reordering or adding stops needs no bookkeeping;
    # a pin whose place left the route is dropped (geo.prune_points). Optional:
    # a place nobody pinned is just its words.
    points: str = Field(default="{}", sa_column_kwargs={"server_default": "{}"})
    # One-way distance, for the "km shared" figures. Optional; the driver's estimate.
    distance_km: float | None = None
    # A free-text "chip in" note per seat ("300 din", "2 EUR"). No payments here,
    # just the agreement written where the passengers can see it.
    chip_in: str = ""
    # Rides created together by "repeat weekly until" share a series id, so the
    # driver can remove this and the following ones in one go.
    series_id: str | None = None
    # Set once everyone in the car has had their departure reminder, or the
    # ride has left (app/reminders.py; who was told is in ReminderSent).
    reminder_sent: bool = Field(default=False)
    # Set once the driver was asked to note the odometer after a shared car's
    # return (app/reminders.py), so it is asked once.
    km_reminder_sent: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    # A shared car is rationed (fleet.DEFAULTS share_per_week / _per_day): a
    # ride past the driver's share is "" when within it, "pending" while it
    # waits for an admin, "approved" once an admin let it through (or made
    # it). Own cars are always "".
    approval: str = Field(default="")
    # The admins were reminded that this pending ride still waits, shortly
    # before it leaves (app/reminders.py); once.
    approval_nudged: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    # The driver of a shared car cancelled with passengers in it: the ride
    # stays (and keeps the car) while they are asked whether one of them
    # drives instead (POST /api/rides/{id}/takeover). `driver_id` and
    # `driver_name` still say who cancelled, but that account no longer runs
    # the ride (access.is_driver). Nobody by departure, it goes
    # (reminders.drop_driverless).
    needs_driver: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    # Until when the passengers have to find a driver (app/driverless.py),
    # local wall time like the ride's own, so stored naive; None on a ride
    # that has one, or one cancelled before deadlines (then departure counts).
    driver_deadline: datetime | None = Field(default=None, sa_type=DateTime)
    # The passengers and the admins were reminded that it still has no driver; once.
    driver_nudged: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    # A coming ride written from the shared car's paper log (app/backfill.py):
    # the log says who booked the car, not that they take passengers, so
    # nobody but whoever runs the ride puts anyone in it until the driver (or
    # an admin) confirms it (POST /api/rides/{id}/confirm) or the driver edits it.
    unconfirmed: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    # The admin who added the ride in the driver's name (RideCreate.driver_id),
    # on every week of a series: the ride's own trail of who made it, next to
    # the admin's log. A name snapshot like `driver_name`, so it outlives the
    # account (deletion nulls the id). Both empty for a ride the driver added.
    added_by_id: int | None = Field(default=None, foreign_key="appuser.id")
    added_by_name: str = Field(default="", sa_column_kwargs={"server_default": ""})
    # When the driver (or an admin) said the mail to the office about this
    # shared car went out (POST /api/rides/{id}/office-mail): the record of
    # which bookings the office heard about. None until then; moving the ride
    # to another car, day or time clears it, since the mail no longer says
    # what the car is doing (ride_edits.apply_edit). Own cars never have one.
    office_mailed_at: datetime | None = None
    created_at: datetime = Field(default_factory=utcnow)

    corporate_car: CorporateCar | None = Relationship(back_populates="rides")
    bookings: list["Booking"] = Relationship(
        back_populates="ride",
        # Oldest first, whichever way they were loaded (lazily or in bulk).
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "Booking.id"},
    )
    # Queued for a seat while the car is full, first come first served.
    waitlist: list["WaitlistEntry"] = Relationship(
        back_populates="ride",
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "WaitlistEntry.id"},
    )
    messages: list["RideMessage"] = Relationship(
        back_populates="ride",
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "RideMessage.id"},
    )
    # Who was at the wheel of a shared car, from what odometer reading to
    # what, in the order they drove (DriveLeg).
    legs: list["DriveLeg"] = Relationship(
        back_populates="ride",
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "DriveLeg.id"},
    )
    # Who has had their departure reminder (app/reminders.py); goes with the ride.
    reminders: list["ReminderSent"] = Relationship(sa_relationship_kwargs={"cascade": "all, delete-orphan"})


class Booking(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    ride_id: int = Field(foreign_key="ride.id", index=True)
    # The passenger's account; None for a colleague the driver put in by name
    # who has no account yet (registering under that name claims the seat).
    passenger_id: int | None = Field(default=None, foreign_key="appuser.id", index=True)
    passenger_name: str
    # Where this passenger gets in: the ride's origin ("") or one of its stops.
    pickup: str = ""
    # Who put this passenger in the car when it was someone else (a colleague
    # booking for Milan): told when the seat is taken away again.
    added_by_id: int | None = Field(default=None, foreign_key="appuser.id")
    # When the passenger said "I'm at the pickup point" on the day of the ride
    # (POST .../bookings/{id}/here); None until then, and again once where or
    # when they get in changes.
    here_at: datetime | None = None
    # The driver's word, after the ride has left, that this passenger did not
    # turn up (PUT .../bookings/{id}/no-show). The seat stays in the record,
    # but it is no shared trip in anyone's figures (services.turned_up).
    no_show: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    # A seat the driver gave to a client: someone from outside the firm, with
    # no account and none to come. `passenger_name` is only a label, never
    # matched to an account (`is_passenger`, `link_people`, `claim_rows`); the
    # company shows on the card, the phone only to whoever runs the ride.
    client: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    client_company: str = Field(default="", sa_column_kwargs={"server_default": ""})
    client_phone: str = Field(default="", sa_column_kwargs={"server_default": ""})
    created_at: datetime = Field(default_factory=utcnow)

    ride: Ride = Relationship(back_populates="bookings")


class Guest(SQLModel, table=True):
    """One name on someone's guest list: `guest_id` may get into the private
    rides `owner_id` drives (`Ride.is_private`, access.may_enter). The list is
    the driver's own and holds for every private ride of theirs, so it is
    filled in once (`routers/guests.py`)."""

    __table_args__ = (UniqueConstraint("owner_id", "guest_id"),)

    id: int | None = Field(default=None, primary_key=True)
    owner_id: int = Field(foreign_key="appuser.id", index=True)
    guest_id: int = Field(foreign_key="appuser.id", index=True)
    created_at: datetime = Field(default_factory=utcnow)


class GuestGroup(SQLModel, table=True):
    """A named group of guests someone keeps beside their guest list (the
    football lot, the neighbours): a private ride is for the guest list, for
    some of the groups, or both (`Ride.guest_groups`, services.ride_guest_ids)."""

    id: int | None = Field(default=None, primary_key=True)
    owner_id: int = Field(foreign_key="appuser.id", index=True)
    name: str
    created_at: datetime = Field(default_factory=utcnow)


class GroupMember(SQLModel, table=True):
    """One person in a `GuestGroup`. Someone may be in several."""

    __table_args__ = (UniqueConstraint("group_id", "user_id"),)

    id: int | None = Field(default=None, primary_key=True)
    group_id: int = Field(foreign_key="guestgroup.id", index=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    created_at: datetime = Field(default_factory=utcnow)


class PushSubscription(SQLModel, table=True):
    """A browser that asked for push notifications (app/push.py), tied to the
    name it was using at the time; a renamed browser re-subscribes."""

    id: int | None = Field(default=None, primary_key=True)
    endpoint: str = Field(unique=True)
    p256dh: str
    auth: str
    # Whose browser this is; pushes are addressed by account.
    user_id: int | None = Field(default=None, foreign_key="appuser.id", index=True)
    # The account's normalised name when it subscribed. Only read to link
    # subscriptions from before `user_id` existed (database.link_people).
    user_name: str = Field(index=True)
    # The app language the browser had when it subscribed: "en" or "sr".
    locale: str = "en"
    created_at: datetime = Field(default_factory=utcnow)


class PasswordReset(SQLModel, table=True):
    """A one-time link an admin hands someone who forgot their password
    (POST /api/admin/users/{id}/reset-link). Stored as the SHA-256 of the
    token, like a session; using it sets a new password and signs every
    browser of that account out."""

    id: int | None = Field(default=None, primary_key=True)
    token_hash: str = Field(unique=True, index=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    created_at: datetime = Field(default_factory=utcnow)
    expires_at: datetime
    used_at: datetime | None = None


class ResetRequest(SQLModel, table=True):
    """Someone who forgot their password asking the admins for a new one
    (POST /api/auth/reset-requests), from the sign-in screen, so signed out.

    The asking browser holds a secret (`claim`, stored here as its SHA-256)
    that it polls with; an admin approves or declines it under *Approvals*.
    Once approved, the browser's next poll gets a one-time reset link
    (`auth.issue_reset`) and this row goes. `code` is four digits shown both to
    the person asking and to the admin, so the admin can check with them that
    the ask is really theirs before approving it.
    """

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    claim_hash: str = Field(unique=True, index=True)
    code: str
    # "pending", "approved" or "declined".
    status: str = Field(default="pending")
    created_at: datetime = Field(default_factory=utcnow)
    decided_at: datetime | None = None
    # The deciding admin's display name, a snapshot.
    decided_by: str = ""


class WaitlistEntry(SQLModel, table=True):
    """Someone waiting for a seat in a full car. When a seat frees up the first
    in line is put in the car and told (services.promote_waitlist)."""

    id: int | None = Field(default=None, primary_key=True)
    ride_id: int = Field(foreign_key="ride.id", index=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    name: str
    # Where they want to get in, as for a booking: "" is the origin.
    pickup: str = ""
    # A `pickup` that is not on the route yet: where it goes once they get the
    # seat (services.add_stop), before the origin or after it, at that index.
    # None while the pickup is the origin or one of the stops.
    new_stop_before: bool | None = None
    new_stop_index: int | None = None
    # Where that new place is on the map, when they pinned it.
    new_stop_lat: float | None = None
    new_stop_lng: float | None = None
    created_at: datetime = Field(default_factory=utcnow)

    ride: Ride = Relationship(back_populates="waitlist")


class RideMessage(SQLModel, table=True):
    """One line in a ride's thread ("running five minutes late")."""

    id: int | None = Field(default=None, primary_key=True)
    ride_id: int = Field(foreign_key="ride.id", index=True)
    author_id: int | None = Field(default=None, foreign_key="appuser.id")
    author_name: str
    body: str
    # Set when the driver said "running N min late" with one tap (POST
    # /api/rides/{id}/late): the app shows it in each reader's language, and
    # `body` is the English for anything that only reads text.
    late_minutes: int | None = None
    # Set when the author took someone else out of the car (DELETE
    # .../bookings/{id}): the passenger's name, so everyone in the car can see
    # who did it; `body` is the English, the app writes it in the reader's.
    removed_name: str | None = None
    created_at: datetime = Field(default_factory=utcnow)

    ride: Ride = Relationship(back_populates="messages")


class SeatNotice(SQLModel, table=True):
    """"You were taken out of a car", kept until the person has seen it, for
    whoever has no push in this browser or missed it: the app shows the unseen
    ones on top of the board (`/api/notices`). One for the passenger taken out
    (with an account) and one for whoever had put them in. A snapshot in
    words, so it outlives the ride."""

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    ride_id: int | None = None
    ride_date: date
    departure_time: time
    origin: str
    destination: str
    # "taken_out": someone took a passenger out of the car; "ride_removed":
    # the ride itself went.
    kind: str = "taken_out"
    # Who lost the seat: the reader themself (`yours`) or someone they put in.
    passenger_name: str
    yours: bool = True
    by_name: str
    created_at: datetime = Field(default_factory=utcnow)
    seen: bool = Field(default=False, index=True)


class RideRequest(SQLModel, table=True):
    """A passenger asking for a ride that nobody offers yet: "Tuesday around
    8, Novi Sad to HQ". A driver answers it by adding a ride for it, which
    puts the requester in the car; getting into any car that day answers it too."""

    id: int | None = Field(default=None, primary_key=True)
    request_date: date = Field(index=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    name: str
    origin: str
    destination: str
    # Roughly when they would like to leave.
    departure_time: time
    note: str = ""
    # The ride that answered it; None while it is open.
    ride_id: int | None = Field(default=None, foreign_key="ride.id")
    # Its start and end on the map, as on a ride (Ride.points).
    points: str = Field(default="{}", sa_column_kwargs={"server_default": "{}"})
    created_at: datetime = Field(default_factory=utcnow)


class AdminAction(SQLModel, table=True):
    """One thing an admin did that was not theirs to do as a plain user: a
    ride added in someone's name, someone's ride edited or removed, a seat
    managed in someone's car, a pool car or an account changed. The admin's
    log (GET /api/admin/log, admins only) reads it, newest first.

    Everything is a snapshot in words, not a foreign key, so the line still
    reads right after the ride, the car or either person is gone.
    """

    id: int | None = Field(default=None, primary_key=True)
    at: datetime = Field(default_factory=utcnow, index=True)
    admin_id: int | None = None
    admin_name: str
    # What happened, one of audit.ACTIONS.
    action: str
    # Whose ride, which car or which account it was about.
    subject: str = ""
    ride_id: int | None = None
    ride_date: date | None = None
    # "07:30 Novi Sad → HQ": which of that day's rides it was.
    ride_label: str = ""
    # JSON: [[field, before, after], ...], each value already in words.
    changes: str = "[]"


class DataMigration(SQLModel, table=True):
    """A one-time change to the data that has been applied, by name, so that it
    is never applied twice (app/backfill.py runs on start until it is here)."""

    name: str = Field(primary_key=True)
    applied_at: datetime = Field(default_factory=utcnow)


class DriveLeg(SQLModel, table=True):
    """One stretch at the wheel of a shared car: who drove it and the odometer
    when they took the wheel and when they handed it on (or brought the car
    back). A ride's legs follow each other: a handover ends one at the reading
    the next starts from. The ride's driver is who booked the car; this is who
    actually drove, and how far."""

    id: int | None = Field(default=None, primary_key=True)
    ride_id: int = Field(foreign_key="ride.id", index=True)
    # The account at the wheel; None for a passenger put in by name without
    # one (or an account since deleted). The name is a snapshot, like everywhere.
    driver_id: int | None = Field(default=None, foreign_key="appuser.id", index=True)
    driver_name: str
    start_km: int
    # None while this stretch is being driven.
    end_km: int | None = None
    created_at: datetime = Field(default_factory=utcnow)

    ride: Ride = Relationship(back_populates="legs")


class ProfilePhoto(SQLModel, table=True):
    """A person's picture, shown in their avatar instead of the initials.

    The bytes live in the database rather than in a folder next to it, so the
    backup (app/backup.py) carries them and there is one thing to keep. The
    browser has already cropped and shrunk it to a small square (a few tens of
    KB). `key` is random and new with every upload: the picture is served
    openly at /api/avatars/<key> (an <img> cannot send a bearer token), so the
    address is the secret, like the calendar feed's, and the old one stops
    working the moment the photo changes or goes.
    """

    user_id: int = Field(foreign_key="appuser.id", primary_key=True)
    key: str = Field(unique=True, index=True)
    # "image/webp", "image/jpeg" or "image/png", sniffed from the bytes.
    content_type: str
    data: bytes
    updated_at: datetime = Field(default_factory=utcnow)
class CarRelease(SQLModel, table=True):
    """A driver removed their own shared-car ride with passengers in it rather
    than give it to one of them (routers/rides.delete_ride): that driver may
    not book the same car on that day again (`services.ensure_not_released`),
    which is how a full car used to be swapped for an empty one. An admin
    still can, for them or for anyone."""

    id: int | None = Field(default=None, primary_key=True)
    corporate_car_id: int = Field(index=True)
    ride_date: date = Field(index=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    created_at: datetime = Field(default_factory=utcnow)


class ReminderSent(SQLModel, table=True):
    """One person told that their ride leaves soon (app/reminders.py). Each
    person picks how long before departure they want it (`User.remind_before`),
    so a ride's reminders go out at different minutes; this is who has had theirs."""

    id: int | None = Field(default=None, primary_key=True)
    ride_id: int = Field(foreign_key="ride.id", index=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    created_at: datetime = Field(default_factory=utcnow)


class CarReport(SQLModel, table=True):
    """How a shared car was found or left: the odometer, the battery, whether
    it is clean, and anything wrong with it (a scratch, a warning light, no
    washer fluid). Written when a car is brought back (`routers/odometer.py`)
    or on its own (`POST /api/cars/corporate/{id}/reports`); the newest one is
    the car's state (`services.car_states`). Snapshots, like everything: the
    name stays when the account goes."""

    id: int | None = Field(default=None, primary_key=True)
    car_id: int = Field(foreign_key="corporatecar.id", index=True)
    # The ride the car came back from, when the report came with its return.
    ride_id: int | None = Field(default=None, foreign_key="ride.id")
    user_id: int | None = Field(default=None, foreign_key="appuser.id")
    user_name: str
    # None when the reporter did not read it.
    odometer_km: int | None = None
    # Battery (or fuel) in percent; None when not read.
    soc: int | None = None
    # True clean, False needs a wash, None not said.
    clean: bool | None = None
    # What is wrong, in the reporter's words: "" for nothing wrong, None for not said.
    issues: str | None = None
    # Where a reported problem stands, set by an admin: "" open, "seen", or
    # "garage" (being repaired). Fixed is a newer report saying `issues: ""`.
    issue_status: str = Field(default="", sa_column_kwargs={"server_default": ""})
    created_at: datetime = Field(default_factory=utcnow, index=True)


class KnownPlace(SQLModel, table=True):
    """A place Karpul knows where it is (app/geo.py): the offices, where each
    shared car is kept, and the places people pinned on a ride, so that a
    colleague's usual corner ("Pumpa na Zemunskoj") is a suggestion for the
    next one. An office's or a car's pin is put on a ride that names the place
    without anyone pinning it; a learned one only ever suggests."""

    id: int | None = Field(default=None, primary_key=True)
    # As people write it, from the first time it was pinned.
    name: str
    # services.fold_name(name): one place under any spelling.
    key: str = Field(unique=True, index=True)
    lat: float
    lng: float
    # "office", "car_home" or "learned" (geo.KINDS).
    kind: str = Field(default="learned")
    # How many times it was pinned on a ride: the order of the suggestions.
    uses: int = Field(default=0)
    last_used: datetime = Field(default_factory=utcnow)



class UsageCount(SQLModel, table=True):
    """How often a screen was opened on a day (`routers/usage.py`): a view, a
    sheet, a shape of the old day plan. Nothing about who: no account, no address,
    no time of day, only the day, the screen's name and a count, so what the
    office learns is which parts of Karpul are used, never by whom."""

    __tablename__ = "usagecount"
    __table_args__ = (UniqueConstraint("day", "key"),)

    id: int | None = Field(default=None, primary_key=True)
    day: date = Field(index=True)
    # "view.week", "sheet.myRides", ... (USAGE_KEY in routers/usage.py).
    key: str
    count: int = Field(default=0)


class CarBlock(SQLModel, table=True):
    """A shared car out of service from `start_date` to `end_date` (inclusive;
    None: until further notice), for a service, a repair or anything else:
    nobody can book it on those days (`services.ensure_car_available`) and the
    form paints them taken. Written by an admin (`routers/fleet.py`)."""

    id: int | None = Field(default=None, primary_key=True)
    car_id: int = Field(foreign_key="corporatecar.id", index=True)
    start_date: date = Field(index=True)
    end_date: date | None = None
    reason: str = ""
    by_name: str = ""
    created_at: datetime = Field(default_factory=utcnow)


class CarCost(SQLModel, table=True):
    """Money spent on a shared car: fuel or charging, a toll, parking, a wash,
    a service. Amounts in dinars. Entered by an admin from the receipt."""

    id: int | None = Field(default=None, primary_key=True)
    car_id: int = Field(foreign_key="corporatecar.id", index=True)
    day: date = Field(index=True)
    # fleet.COST_KINDS
    kind: str
    amount: float
    litres: float | None = None
    odometer_km: int | None = None
    note: str = ""
    user_id: int | None = Field(default=None, foreign_key="appuser.id")
    user_name: str = ""
    created_at: datetime = Field(default_factory=utcnow)


class FuelPrice(SQLModel, table=True):
    """The official fuel price from a day on: Serbia caps the retail price of
    Evrodizel and BMB 95 every Friday (the ministry of trade, under the decree
    limiting oil derivative prices). The newest row on or before a day is that
    day's price (`fleet.price_on`); seeded with `fleet.FUEL_REFERENCE`."""

    id: int | None = Field(default=None, primary_key=True)
    valid_from: date = Field(unique=True, index=True)
    # Dinars a litre.
    diesel: float
    petrol: float
    source: str = ""
    created_at: datetime = Field(default_factory=utcnow)


class Setting(SQLModel, table=True):
    """An office-wide setting an admin can change (`fleet.DEFAULTS`); a key
    with no row has its default."""

    key: str = Field(primary_key=True)
    value: str


class GaragePlate(SQLModel, table=True):
    """A licence plate the Beograd garage lets in for good: a ride coming in
    with it is on the list already, so nobody is asked to add it again."""

    id: int | None = Field(default=None, primary_key=True)
    plate: str = Field(unique=True, index=True)
    # Whose car it was when an admin put it on for good, as a reminder.
    owner_name: str = ""
    by_name: str = ""
    created_at: datetime = Field(default_factory=utcnow)


class FleetNotice(SQLModel, table=True):
    """A reminder about a car's paperwork or upkeep that went out to the
    admins (app/fleet.py), so each step is pushed once: `key` is what is due
    and at which step ("registration:2026-12-01:7")."""

    __table_args__ = (UniqueConstraint("car_id", "key"),)

    id: int | None = Field(default=None, primary_key=True)
    car_id: int = Field(foreign_key="corporatecar.id", index=True)
    key: str
    created_at: datetime = Field(default_factory=utcnow)


class BusProvider(SQLModel, table=True):
    """The company that runs a bus for the office (app/buses.py). It has no
    account: an admin hands it one secret link (`/bus#<key>`, stored here as
    the key's SHA-256, like a session) through which its dispatcher posts
    announcements about its lines and sees how many are coming. Issuing a new
    link stops the old one."""

    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(unique=True, index=True)
    # The dispatcher's number, shown on the bus's screen for a "call" link.
    phone: str | None = None
    key_hash: str | None = Field(default=None, unique=True, index=True)
    key_issued_at: datetime | None = None
    created_at: datetime = Field(default_factory=utcnow)


class BusLine(SQLModel, table=True):
    """One departure of a bus: Novi Sad to Beograd at 06:45, either once (on
    `day`: the bus to the team day) or every week on `days`. The way back is
    a line of its own. A retired line (`active` off) is off the timetable but
    keeps its history."""

    id: int | None = Field(default=None, primary_key=True)
    provider_id: int = Field(foreign_key="busprovider.id", index=True)
    # What people call it ("The morning bus"); empty, it goes by its way.
    name: str = ""
    origin: str
    destination: str
    # Where it stops on the way, one per line, like `Ride.stops`.
    stops: str = ""
    departure_time: time
    arrival_time: time | None = None
    # A bus that runs once: the day it runs. None, it runs every week on `days`.
    day: date | None = Field(default=None, index=True)
    # The ISO weekdays it runs on, as digits: "12345" is Monday to Friday
    # (for a bus that runs once, the weekday of `day`).
    days: str = "12345"
    seats: int
    note: str = ""
    active: bool = Field(default=True, sa_column_kwargs={"server_default": "1"})
    created_at: datetime = Field(default_factory=utcnow)


class BusSeat(SQLModel, table=True):
    """Someone's seat on a line on a day. Only the account: the name shown is
    the account's as it is now, so a rename needs nothing here."""

    __table_args__ = (UniqueConstraint("line_id", "ride_date", "user_id"),)

    id: int | None = Field(default=None, primary_key=True)
    line_id: int = Field(foreign_key="busline.id", index=True)
    ride_date: date = Field(index=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    created_at: datetime = Field(default_factory=utcnow)


class Trip(SQLModel, table=True):
    """A colleague's own trip by train or bus that others may come along on
    (app/trips.py): "I'm on the 07:32 to Beograd, who's coming?". Nobody
    drives and nothing is booked: it says who goes together. `author_id` is
    whoever posted it and goes in any case; the rest are `TripMate`s."""

    id: int | None = Field(default=None, primary_key=True)
    author_id: int = Field(foreign_key="appuser.id", index=True)
    # "train" or "bus" (schemas.TripMode).
    mode: str = "train"
    ride_date: date = Field(index=True)
    departure_time: time
    origin: str
    destination: str
    # Which train, where to meet: the author's own words.
    note: str = ""
    created_at: datetime = Field(default_factory=utcnow)


class TripMate(SQLModel, table=True):
    """Someone coming along on a colleague's trip. Only the account, like a bus seat."""

    __table_args__ = (UniqueConstraint("trip_id", "user_id"),)

    id: int | None = Field(default=None, primary_key=True)
    trip_id: int = Field(foreign_key="trip.id", index=True)
    user_id: int = Field(foreign_key="appuser.id", index=True)
    created_at: datetime = Field(default_factory=utcnow)


class BusAnnouncement(SQLModel, table=True):
    """Word from the bus provider (or from an admin on its behalf): the bus
    is late, a departure is off, the stop has moved. About one line or all of
    the provider's (`line_id` None), about one day or in general (`day` None).
    Shown through `until`; a `cancelled` one also closes that day's seats."""

    id: int | None = Field(default=None, primary_key=True)
    provider_id: int = Field(foreign_key="busprovider.id", index=True)
    line_id: int | None = Field(default=None, foreign_key="busline.id")
    day: date | None = None
    # "info", "delay" or "cancelled" (schemas.BUS_KINDS).
    kind: str = "info"
    delay_minutes: int | None = None
    body: str = ""
    # Who said it, in words: the provider's name, or the admin's.
    author: str
    by_provider: bool = False
    until: date = Field(index=True)
    created_at: datetime = Field(default_factory=utcnow)


class ActivityEvent(SQLModel, table=True):
    """One thing that happened in the app, for the admins' *Activity* (app/activity.py,
    GET /api/admin/activity): a change someone made through the API (`kind`
    "request": the route, never the body) or a notification Karpul tried to
    send (`kind` "push": to whom, which, and how it went). Kept ACTIVITY_DAYS
    and then deleted by the hourly housekeeping. Names are snapshots, so a line
    still reads right after the account is gone."""

    id: int | None = Field(default=None, primary_key=True)
    at: datetime = Field(default_factory=utcnow, index=True)
    kind: str = "request"
    actor_id: int | None = None
    actor_name: str = ""
    # A request: its method and route template ("POST /api/rides/{ride_id}/bookings").
    route: str = ""
    status: int = 0
    ms: int = 0
    ride_id: int | None = None
    # A notification: who it was for, which one, and what became of it
    # ("sent", "muted", "no_browser", "failed", "off").
    target_id: int | None = None
    target_name: str = ""
    detail: str = ""
    outcome: str = ""
