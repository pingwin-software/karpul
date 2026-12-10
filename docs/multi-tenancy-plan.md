# Karpul for many firms: multi-tenancy plan

Status: agreed design (answers in section 11). Phase 1 (storage split) is merged and on staging. Phase 2 (subdomains) is built on branch `multi-tenancy/phase-2-subdomains`, shipping dark: it changes nothing until `KARPUL_BASE_DOMAIN` is set (go-live steps in `docs/deployment-hetzner.md`).

Goal: every firm gets its own Karpul (its people, cars, rides, buses, places, settings), fully isolated from other firms, and we (the platform) get a Backoffice like Iris's to create, run, suspend, export and delete firms.

## 1. Where we start

- Karpul has **no company concept at all**. Every table is one global namespace and many unique keys are global: `appuser.username`, `appuser.name_key`, `corporatecar.plate`, `knownplace.key`, `busprovider.name`, `garageplate.plate`, `setting.key`, `usagecount(day,key)`.
- Lists like `GET /api/people`, `GET /api/rides`, `GET /api/cars/corporate` and the WebSocket hub (`app/events.py`) return or broadcast to everyone.
- One SQLite file (`/data/karpul.db`), WAL, one `BEGIN IMMEDIATE` write lock, one uvicorn worker, one in-memory hub, two in-process loops (reminders, housekeeping).
- Firm-specific facts are hard-coded: offices and the 90/92 km road (`backend/app/offices.py`, `frontend/src/lib/offices.ts`), `GARAGE_OFFICE = "beograd"`, `COMPANY_DOMAIN = 'se.com'` and known addresses (`frontend/src/lib/carMail.ts`), support contacts (`frontend/src/lib/support.ts`), dinar allowance cap and fuel prices (`fleet.py`), winter-tyre season, geocoder `RS,DE` bias, the Mazda backfill, `KARPUL_ADMINS`, `CORPORATE_CARS`. No time zone handling (naive local time).
- Admin is a single `is_admin` flag; no level above it.

## 2. How Iris does it (what we copy)

- Tenant = row in `tenants(id, slug, name, created_at, suspended_at)`.
- Tenant is picked **at login by org slug** (`/login` asks for the org, then `/login/<slug>`); no subdomains, one domain, one Caddy block. Unknown org and wrong password give the same error.
- Every request carries the tenant through the session; store calls fail loudly (`ErrNoTenant`) if it is missing.
- Two account systems: tenant users (`admin`/`user`) and **platform superadmins** in their own table with their own cookie, mandatory TOTP 2FA, rate limits, audited failures.
- Backoffice is a route in the same SPA (`/backoffice/*`), backed by `/platform/*` endpoints: Overview (login charts), Organizations (create with first admin, rename, suspend, modules, notes, users + password reset, impersonate with a reason, export, delete after suspend + retyped slug), Announcements, Superadmins, Activity (audit + impersonation trail), System (backups).
- Per-tenant settings are a key/value table with coded defaults; modules (feature flags) are switched only by superadmins and enforced in the API (403) and hidden in the UI.

## 3. The key decision: how to isolate data

| | A. `tenant_id` column (Iris way) | **B. One SQLite file per firm (recommended)** |
| --- | --- | --- |
| Query changes | Every `select()` in ~15 routers, every `publish()`, every unique key rebuilt | Almost none: routes get a session for the firm's DB instead of the global one |
| Leak risk | One forgotten filter leaks another firm's rides | A request can only reach the file it was given |
| Writes | All firms share one write lock | Each firm has its own write lock |
| Export / delete | Walk a table list (Iris `tenantDataTables`) | Copy / remove one file |
| Backups | One file | One file per firm (loop already exists) |
| Cross-firm stats | Plain SQL | Ask each DB, or keep counters in the platform DB |
| Schema migrations | Once | Run `init_db` on every firm DB at start and on create (cheap, it is idempotent today) |

**Recommendation: B.** Karpul's design (SQLite, single writer, hand-rolled idempotent migrations, nightly file backup) already treats "the DB file" as the unit; making that unit "one firm" gives Iris-level isolation with far less code to touch and far less risk than retrofitting `tenant_id` into ~35 tables. The Backoffice and platform API copy Iris one-to-one; only the storage underneath differs.

Layout on the volume:

```
/data/platform.db          # tenants, platform admins/sessions, audit, impersonation, login events
/data/tenants/<slug>.db    # one per firm, today's schema unchanged
```

## 4. Request → firm: one subdomain per firm (decided)

| Host | What it is |
| --- | --- |
| `<slug>.karpul.dev` | That firm's Karpul. The first firm is **`se.karpul.dev`**. |
| `www.karpul.dev` | Firm finder: "Which firm?" → type the firm's name or slug → sent to its subdomain. Never lists firms. Also serves old links during the move (below). `karpul.dev` keeps redirecting to `www`. |
| `admin.karpul.dev` | The Backoffice. The platform API answers only on this host. |
| `bus.karpul.dev` | The bus provider desk (one link per provider, across firms, see section 5). |

- **Middleware resolves the firm from the `Host` header** before any route runs: slug → `tenants` row → that firm's engine, set in a `tenant` contextvar. Unknown or suspended slug → a plain "This Karpul does not exist / is paused" page and 404/403 from the API. Reserved slugs that can never be a firm: `www`, `admin`, `bus`, `api`, `app`, `mail`, `static`, `status`.
- **Sessions are per origin for free**: the token lives in that subdomain's localStorage, so one browser can be signed in to two firms. The server still stores the firm on the token and refuses a token used on another firm's host.
- Everything else in the API stays exactly as today (`/api/...`); no slug in paths, no new login step.
- **Passkeys** use the firm's host as RP ID (`se.karpul.dev`). A passkey made for one firm can never sign in to another.
- Implementation: the `tenant` contextvar plus `get_tenant_session()` / `begin_write()` replace the module-level `engine` in `database.py`. Engines are cached per slug. Any DB use without a tenant raises. A test checks nothing imports the old global engine. Dev and tests use `<slug>.localhost` (browsers resolve `*.localhost` to 127.0.0.1) and the `KARPUL_BASE_DOMAIN` env (`karpul.dev` in prod, `localhost` in dev).

### Moving the current users from www to se

A different origin means a fresh browser storage, so the move has a real cost for today's colleagues:

- They are **signed out once** and sign in again on `se.karpul.dev` (password unchanged). To soften it, `www` can hand the session over: on `www`, the app sends its token to `se` through a one-time code in the redirect URL (`/handover?code=...`, single use, 60 seconds), so most people never notice.
- **Passkeys made on `www.karpul.dev` stop working** (bound to that host). The app tells them once and offers to make a new one.
- **Push subscriptions** are per origin: the app re-subscribes silently on `se` if permission was already granted there; otherwise people tap "turn on notifications" again.
- **Installed PWAs** keep opening `www`; `www` redirects into `se`, and the app offers to reinstall.
- **Old links keep working for 90 days**: `www.karpul.dev/ride/{id}`, `/reset/...`, `/trips/...`, `/buses` redirect to `se.karpul.dev`, and the calendar feed and other `/api` URLs that external apps hold are served on `www` as the `se` firm. After that, `www` is only the finder.

## 5. Things that must become per-firm

| Today | Becomes |
| --- | --- |
| `offices.py` / `offices.ts` constants | Office `KnownPlace` rows the firm admin manages (Places admin already exists); frontend fetches them. Office-to-office distance computed from the routing service. |
| `GARAGE_OFFICE`, `GaragePlate` | Setting + table in the firm DB (already there once DBs are split) |
| `COMPANY_DOMAIN`, `KNOWN_ADDRESSES` | Settings: email domain, address pattern; optional per-user email field |
| Support contacts | Setting: list of contacts, edited by firm admin |
| Allowance cap, fuel source, currency | Settings with today's Serbian values as defaults; a "country profile" (RS for now) |
| Winter-tyre dates | Setting |
| Geocoder country bias / viewbox | Setting, defaulting to the firm's offices |
| Time zone | Setting (`Europe/Belgrade` default); replace `datetime.now()` / `date.today()` with a `firm_now()` helper. Can be a later phase while every firm is in Serbia. |
| `KARPUL_ADMINS`, `CORPORATE_CARS` | Apply to the first firm only (the e2e specs rely on `KARPUL_ADMINS`); a new firm's first admin is made in the Backoffice and its cars are added in the app |
| Mazda backfill, placeholder `FIRM-00x` cars | Only for the first firm; new firms start empty |
| Branding (name, logo) | Firm name + optional logo on the sign-in screen (like Iris `login_logo`); the app itself stays "Karpul" |
| Fuel prices | Stay global in `platform.db` (official Serbian price), read by every firm |
| Bus providers | Shared across firms (decided), see below |
| Country rules | All firms are in Serbia (decided): dinar allowance, Serbian fuel price, `RS` geofence and `Europe/Belgrade` stay platform-wide, not per firm |

**Bus providers serve many firms with one link.** `BusProvider` moves to `platform.db` and is created by a superadmin in the Backoffice (or picked from that list by a firm admin who asks for it). Lines, seats and trips stay in each firm's DB with a `provider_id`. The provider's one secret link opens `bus.karpul.dev/#<key>`, which shows every line it runs for every firm, grouped by firm (firm name only, head counts, no colleague names beyond what the desk shows today). A notice is posted to one line or to all of them; it is written into each affected firm's DB and goes out live there. Revoking a link is a Backoffice action.

**Registration is the firm admin's choice** (decided), in the firm's settings:
- **Closed** (default for new firms): only an admin adds people (with a one-time set-password link, the reset link Karpul already has).
- **Join link**: a secret `<slug>.karpul.dev/join/<code>` the admin can reissue; reissuing kills the old one.
- **Open**: anyone who opens the subdomain can register (today's behaviour, and what `se` keeps).

## 6. Background work

- Reminders and housekeeping loops iterate over active firms, each in its own session. Suspended firms are skipped.
- Nightly backup copies each firm file plus `platform.db`; off-box S3 copy per file, prefixed by slug.
- WebSocket hub keys connections by firm; `publish()` takes the firm from the contextvar, so no call sites change.
- Web Push keeps one VAPID pair; subscriptions live in the firm DB.
- Rate limits keyed by firm + account/IP.

## 7. Platform side (copy of Iris)

`platform.db` tables: `tenants (id, slug, name, created_at, suspended_at, modules JSON, notes)`, `platform_admins`, `platform_sessions`, `platform_audit_events`, `impersonation_events`, `impersonation_actions`, `login_events`, `announcements`.

Superadmin auth: own login, own token, mandatory TOTP with recovery codes, forced password change on the seeded admin, rate limit, audited failures. Never valid on `/api/*` firm routes and vice versa.

API under `/api/platform/*`:

- `auth/*` (login, verify TOTP, session, logout, password, 2FA setup/confirm)
- `admins` (+ disable/enable), `metrics?days=`
- `tenants` GET/POST (POST creates the DB file, runs `init_db`, creates the first admin, audits)
- `tenants/{slug}` PATCH (rename) / DELETE (only when suspended, slug retyped)
- `tenants/{slug}/suspend|reactivate|modules|notes|export|users|users/{id}/reset-link|impersonate`
- `audit`, `impersonations/{id}/actions`, `backups`, `announcements`, `bus-providers` (create, rename, reissue or revoke the link, which firms it serves)

Modules for Karpul: shared-car fleet, own-car allowance, buses, trips, ride approvals, maps. Enforced by a `require_module()` check in routers (403) and hidden in the menu.

Impersonation: issues a normal 1-hour firm session marked `impersonated_by`, every mutating request logged, banner in the app, "End" returns to the Backoffice.

Health per firm (computed on read): last sign-in, active users in 30 days, rides this month, cars, dormant flag.

## 8. Backoffice UI

- On `admin.karpul.dev`: the same build, and `main.tsx` picks the Backoffice root by host (lazy-loaded, so firm users never download it). The firm finder on `www` and the provider desk on `bus` are picked the same way.
- Sections, same as Iris: Overview, Organizations (table + create/rename/users/modules/notes/health/export/delete dialogs), Announcements, Superadmins, Activity, System.
- Reuse Karpul's own components and styling rather than pulling in Iris's shadcn stack; port Iris's panel structure and flows, plus a chart library for the Overview.

## 9. Phases (each one ships on its own)

0. **Server prep.** Done on 2026-12-10: DNS records `*.karpul.dev` and `*.staging.karpul.dev` (A, grey cloud). Certificates are fetched **on demand** per firm name instead of one wildcard: no Cloudflare token on the box and no rebuilt Caddy under the other apps. Caddy asks Karpul first (`/api/public/tls-ask`), so only real firms get one. The Caddy blocks to add are in `docs/deployment-hetzner.md`.
1. **Storage split, no visible change.** Contextvar + per-firm engine cache, `platform.db` with `tenants`, a startup migration that moves `karpul.db` to `tenants/se.db` (keeping a copy), loops / hub / backups iterating firms, `TZ=Europe/Belgrade` in the image. `www` still serves `se`. Tests: full suite green; an isolation test that runs every router with two firms and checks neither sees the other.
2. **Subdomains live.** Built: `tenancy.site(host)` (firm, finder or nothing; reserved slugs; every host is the first firm while `KARPUL_BASE_DOMAIN` is empty), sessions bound to their firm by construction (each firm's file holds its own), passkeys bound to the host they were made on (no `KARPUL_RP_ID`), `www` as the finder: a signed-in browser is handed over with a one-time code (`/handover#<code>`, 60 s, once, that firm only) to the page it was on, old links are forwarded to `se`, and anyone else is asked for their firm's exact name. Sign-up modes (open / join link / closed) under **People**, where an admin can also add a person and pass on the set-password link. Left for later: an in-app notice about passkeys made on `www`, and an end date for the forwarding of old links (it simply stays).
3. **Superadmin + platform API on `admin.karpul.dev`.** TOTP, firm create (DB file + `init_db` + first admin with a set-password link) / rename / suspend / users / reset link, audit log, and a CLI (`python -m app.platformctl create-tenant`) for the very first superadmin and for emergencies.
4. **Backoffice UI** for phase 3, plus Overview metrics and Activity.
5. **Shared bus providers.** `BusProvider` to `platform.db`, the desk on `bus.karpul.dev` across firms, notices fanned out per firm, providers managed in the Backoffice.
6. **De-hard-code the firm.** Offices, garage, email domain and address pattern, support contacts, tyre season, geocoder bias into firm settings and admin screens; firm name and logo on the sign-in screen and in the finder.
7. **Modules, impersonation, health, notes, announcements.**
8. **Lifecycle.** Export (zip of the firm DB + photos), delete, per-firm backups and restore in System.

Docs to update as we go: `CLAUDE.md`, `docs/features/accounts.md`, `docs/features/admin.md`, `docs/features/buses.md`, `docs/features/operations.md`, `docs/deployment-hetzner.md`, `.env.prod.example`, the repo `Caddyfile`. The e2e specs move to `<slug>.localhost` hosts.

## 10. Deploy

Same container, port 3004, `/opt/karpul`, `karpul_data` volume (now holding `platform.db` and `tenants/`), single uvicorn worker. What is new: the on-demand Caddy blocks and the loopback check router on 3008 (phase 0), `KARPUL_BASE_DOMAIN=karpul.dev`, and `uptime.yml` also checking `se.karpul.dev` and `admin.karpul.dev`. A new firm then needs no DNS or server work: create it in the Backoffice and its subdomain works at once.

## 11. Decisions

| Question | Answer |
| --- | --- |
| Isolation | One SQLite file per firm, plus `platform.db` |
| How a firm is reached | Its own subdomain, `<slug>.karpul.dev` |
| First firm | `se.karpul.dev` |
| TLS for subdomains | A certificate per firm name, on demand, after Karpul confirms the name (no DNS token) |
| `www.karpul.dev` | Firm finder (plus old links for 90 days) |
| Backoffice | `admin.karpul.dev` |
| Joining a firm | Firm admin chooses closed / join link / open; new firms start closed, `se` stays open |
| Bus providers | One provider, one link, many firms |
| Country | All firms in Serbia; country rules stay platform-wide |
