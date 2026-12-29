# Deploying Karpul to Hetzner (alongside gamgee, iris and flora-find)

This deploys Karpul on the **same** Hetzner VPS that already runs gamgee, iris
and flora-find, using the same pattern (host-level Caddy for TLS, a
loopback-only compose stack), so all four apps coexist without interfering.
The existing apps stay completely untouched.

This guide assumes that server already exists and is working (Docker and Caddy
are installed from the earlier deploys).

---

## How the apps share one server

```
                              Browser
                                 |  HTTPS (443)
                                 v
                          Caddy (on the host, one instance)
     /              |                |                |              \
 gamgee.com  iris-application  flora-find.com  sokola.losbobes  www.karpul.dev
     |              |                |                |              |
localhost:3000  localhost:3001  localhost:3002  localhost:3003  localhost:3004
     |              |                |                |              |
 /opt/gamgee    /opt/iris     /opt/flora-find   /opt/sokola    /opt/karpul
```

One Caddy instance on the host serves every domain. Each app is a separate
Docker Compose project in its own directory, publishing to a different loopback
port. You only **add** a Karpul block to Caddy and start one more stack.

| Concern | gamgee | iris | flora-find | sokola | Karpul |
| --- | --- | --- | --- | --- | --- |
| Loopback port | `127.0.0.1:3000` | `127.0.0.1:3001` | `127.0.0.1:3002` | `127.0.0.1:3003` | `127.0.0.1:3004` |
| Deploy dir / compose project | `/opt/gamgee` | `/opt/iris` | `/opt/flora-find` | `/opt/sokola` | `/opt/karpul` |
| Caddy block | `gamgee.com {}` | `iris-application.com {}` | `flora-find.com {}` | `sokola.losbobes.com {}` | `www.karpul.dev {}` |

Karpul's container is named `karpul-app-1` and its volume `karpul_karpul_data`.
Neither collides with the other apps.

The box also carries pingwin (`127.0.0.1:3005`, `/opt/pingwin`), nook
(`127.0.0.1:3006`, `/opt/nook`) and **Karpul's staging copy**
(`staging.karpul.dev`, `127.0.0.1:3007`, `/opt/karpul-staging`, container
`karpul-staging-app-1`, volume `karpul-staging_karpul_data`). Staging is set up
once, after production, in [Staging](#staging) below; the next free loopback
port after it is 3008.

**How Karpul is shaped internally:** one application container. The FastAPI
backend serves the API under `/api` and the built React frontend from the same
origin on port 8000 (see the repo `Dockerfile`). SQLite lives in the named
volume. No database container, no nginx.

---

## 1. Point DNS at the server

Create an `A` record for the Karpul domain pointing at the **same** server IP
the other apps use (and `AAAA` if the box has IPv6 records for the others).
Wait for it to resolve before step 4: Caddy needs the name to resolve to the
server to obtain a certificate.

> No new firewall rules are needed: ports 80 and 443 are already open, and
> Karpul publishes nothing else to the host.

---

## 2. Clone Karpul into its own directory

```bash
ssh root@YOUR_SERVER_IP
git clone https://github.com/pingwin-software/karpul.git /opt/karpul
cd /opt/karpul
```

Docker and Caddy are already installed, so there is nothing else to install.

---

## 3. Configure the environment

```bash
cd /opt/karpul
cp .env.prod.example .env
nano .env
```

Karpul has one secret, the VAPID key that signs push notifications, plus the
list of admins. Set the public origin, both, optionally Sentry, and optionally
the car pool that is seeded on first start:

```env
CORS_ORIGINS=https://www.karpul.dev
KARPUL_ADMINS=<your username>
KARPUL_VAPID_PRIVATE_KEY=<what `python -m app.vapid` printed>
KARPUL_VAPID_SUBJECT=mailto:someone@example.com
# Optional: the name passkeys are bound to. Unset, it is the host the site is opened on (www.karpul.dev).
# Changing it later, like moving the site to another host, orphans every passkey people have made.
KARPUL_RP_ID=
KARPUL_SENTRY_DSN=
CORPORATE_CARS=Skoda Octavia|BG-123-XY|4;VW Transporter|BG-456-ZZ|8
```

The API refuses everything but a signed-in request, reading the board
included; there is no setting for it any more (the old `KARPUL_REQUIRE_LOGIN`
and `KARPUL_ADMIN_PASSWORD` are gone and can be deleted from `.env`).
Everybody registers themselves on the site.

`KARPUL_ADMINS` (comma-separated usernames) is how the first admin exists: an
admin manages the company cars and the people, including password reset links,
since Karpul sends no email. Register in the app, put your username here, and
`docker compose -f docker-compose.prod.yml up -d` to pick it up; further admins
are made from the app's *People* screen.

`KARPUL_VAPID_PRIVATE_KEY` is generated once (`docker compose -f docker-compose.prod.yml
run --rm app python -m app.vapid`, or any Python with the `cryptography` package) and
then kept: browsers subscribe against the public half of it, so a new key silently
orphans every existing subscription. Leaving it empty switches notifications off; the
app hides the switch.

`KARPUL_SENTRY_DSN` turns on error reports to Sentry (no request bodies, headers
or personal data). Empty sends nothing anywhere. `/api/health` checks the
database and says how the backups stand; the repository's own uptime check
asks it every 15 minutes (*Uptime monitoring* below).

`docker-compose.prod.yml` also sets `FORWARDED_ALLOW_IPS=*` so uvicorn takes the
visitor's address from Caddy's `X-Forwarded-For`; the sign-in rate limit counts
per address. That is safe only because the container's port is bound to
loopback, reachable from Caddy alone.

The `.env` file is gitignored and stays only on the server. The seed applies
only while the car table is empty; after that the pool is managed from the
*Shared cars* screen.

---

## 4. Add the Karpul block to Caddy (do not overwrite the others)

The server has a single `/etc/caddy/Caddyfile` that already contains the other
apps' blocks. **Append** Karpul's block; do not replace the file. Fix the
domain in the repo `Caddyfile` first if it still says `www.karpul.dev.com`.

```bash
cat /opt/karpul/Caddyfile >> /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile
systemctl reload caddy
```

The reload is zero-downtime and does not affect the other apps.

The live board uses a WebSocket on `/api/ws`. Caddy's `reverse_proxy` passes
the upgrade through as-is, so the block needs nothing extra for it; if the
header lamp in the app says *Offline* behind a different proxy, check that it
forwards `Upgrade`/`Connection` headers.

---

## 5. Build and start the Karpul stack

```bash
cd /opt/karpul
docker compose -f docker-compose.prod.yml up --build -d
```

Only `127.0.0.1:3004` is published, so the stack is reachable only through
Caddy. Caddy provisions the TLS certificate on the first request.

Verify:

```bash
docker compose -f docker-compose.prod.yml ps          # app "Up (healthy)"
curl -sS https://www.karpul.dev.com/api/health         # {"status":"ok"}
curl -sS https://www.karpul.dev.com/api/cars/corporate # seeded car pool
```

---

## 6. Deploys via GitHub Actions: staging by itself, production by hand

`.github/workflows/deploy.yml` deploys both copies of Karpul by SSHing in,
pulling and rebuilding, exactly like the sibling repos.

**Staging is automatic.** A push to `main` runs CI (backend, frontend and the
end-to-end tests), and a green run starts the deploy (`workflow_run`) to
`staging.karpul.dev`. It deploys the very commit CI tested; if `main` has moved
on meanwhile it does nothing, and the newer commit deploys when its own CI
passes, so a late run never rolls staging back. A red CI run deploys nothing.
A manual run with environment `staging` deploys `main`'s head, and refuses when
CI has not passed on it.

**Production is a release, run by hand.** Nothing reaches `www.karpul.dev`
until someone starts it: see [Releasing to production](#releasing-to-production).

Merges wait on CI too, through branch protection on `main` (a repository
setting, not a file): *Settings → Rules → Rulesets → New branch ruleset*,
target the default branch, turn on *Require a pull request before merging* and
*Require status checks to pass*, and add the three CI jobs: `Backend tests`,
`Frontend lint and build` and `End-to-end smoke test`. Keep *Block force
pushes* on.

| Secret | Where | Value |
| --- | --- | --- |
| `HETZNER_HOST` | LosBobes org secret (already exists) | Server IP or hostname |
| `HETZNER_USER` | org secret (already exists) | SSH user |
| `HETZNER_SSH_KEY` | org secret (already exists) | Private key whose public half is on the server |
| `HETZNER_PORT` | org secret, optional | SSH port, defaults to 22 |

Staging needs no secret of its own: it is the same server, reached with the
same key.

The deploy directories are **not** secrets. They are hard-coded in the
workflow's `env` block (`/opt/karpul` for production, `/opt/karpul-staging` for
staging, next to each one's compose project and loopback port), because the
LosBobes org already carries a `DEPLOY_PATH` secret that points at a sibling
app's checkout: a workflow that read `secrets.DEPLOY_PATH` would inherit it and
rebuild that app instead of Karpul (this happened on the very first deploy
run). Before it changes anything, the script also checks that the directory is
a git clone whose `origin` is this repository and that its
`docker-compose.prod.yml` defines the `app` service; otherwise it stops with an
error and touches nothing.

Until the `HETZNER_*` secrets exist, the `check-secrets` job skips the deploy
with a warning instead of failing. Until the one-time bootstrap is done (the
steps above for production, [Staging](#staging) for staging), the deploy job
fails at the checkout check with a message pointing here.

Each deploy is filed under the repository's `staging` or `production`
environment (GitHub creates them on first use), so *Deployments* on the
repository's front page says which commit is where and since when.

---

## Staging

`https://staging.karpul.dev` is a second Karpul on the same box, for trying
`main` before it is released. Every screen of it wears a **Staging** ribbon, and
it installs on a phone as "Karpul Staging".

| | Production | Staging |
| --- | --- | --- |
| Address | `www.karpul.dev` | `staging.karpul.dev` |
| Directory | `/opt/karpul` | `/opt/karpul-staging` |
| Compose project (`-p`) | `karpul` | `karpul-staging` |
| Container | `karpul-app-1` | `karpul-staging-app-1` |
| Volume | `karpul_karpul_data` | `karpul-staging_karpul_data` |
| Loopback port (`KARPUL_PORT`) | `3004` | `3007` |
| `KARPUL_ENVIRONMENT` | `production` (the default) | `staging` |
| Deployed | by hand, a release | by itself, every green `main` |

It is the same `docker-compose.prod.yml`. The compose project is what names the
container and the volume, so staging cannot mount production's data; the port
and the environment's name come from staging's own `.env`, and the deploy
workflow passes all three itself as well.

**Staging has its own everything.** Its own database (it starts empty; register
again and put yourself in `KARPUL_ADMINS`), its own VAPID key (the first deploy
generates it), no off-site backup, and Sentry reports filed under the
`staging` environment (the DSN may be production's, the environment tells them
apart: filter on `environment:production` for the real ones). The deploy
refuses to run staging when its `.env` does not say `KARPUL_ENVIRONMENT=staging`
and `KARPUL_PORT=3007`, or when it carries production's VAPID key or backup
address, and refuses to run production on an `.env` that says `staging`.

### Setting staging up (once)

1. **DNS.** An `A` record `staging.karpul.dev` to the server's IP, grey cloud,
   like `www`. Wait until it resolves.
2. **Checkout and `.env`.**

   ```bash
   git clone https://github.com/pingwin-software/karpul.git /opt/karpul-staging
   cd /opt/karpul-staging
   cp .env.staging.example .env
   nano .env        # KARPUL_ADMINS at least; leave the VAPID key empty
   ```

3. **Caddy.** Append staging's block (a file of its own, so production's is
   not appended twice), validate, reload:

   ```bash
   cat /opt/karpul-staging/Caddyfile.staging >> /etc/caddy/Caddyfile
   caddy validate --config /etc/caddy/Caddyfile
   systemctl reload caddy
   ```

4. **First deploy.** *Actions → Deploy to Hetzner → Run workflow*, environment
   `staging` (or merge anything to `main`). Then:

   ```bash
   curl -sS https://staging.karpul.dev/api/health    # {"status":"ok", ...}
   ```

5. **Uptime check (optional).** Set the repository variable
   `KARPUL_STAGING_HEALTH_URL` to `https://staging.karpul.dev/api/health`;
   `uptime.yml` then asks staging too.

By hand on the box, the usual commands work from staging's directory, because
the project is the directory's name and the port is in its `.env`:

```bash
cd /opt/karpul-staging
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f
```

From a laptop: `make logs DEPLOY_PATH=/opt/karpul-staging`.

### Production's data on staging (opt-in)

Staging normally lives on test data. To look at a problem that only shows with
real data, `make seed-staging CONFIRM=staging` replaces staging's database with
a fresh snapshot of production's (taken through the app's backup API;
production is only read). Think before you do: staging then holds real
colleagues' accounts and rides, and whatever was on staging is gone. People
sign in with their production passwords; passkeys do not come along (they are
bound to `www.karpul.dev`), and staging's own VAPID key cannot reach the phones
in the copied subscriptions, so nobody is notified from staging.

### Firms on their own subdomains (go-live steps)

Each firm lives at `<slug>.karpul.dev`, the finder at `www.karpul.dev`
(`docs/multi-tenancy-plan.md`, `app/tenancy.py` `site`). The app does it all
from the `Host` header once `KARPUL_BASE_DOMAIN` is set; **with it empty
(the default) nothing changes**, so the code ships dark and each environment
is switched on by hand. Staging mirrors production one level down:
`KARPUL_BASE_DOMAIN=staging.karpul.dev`, firms at `<slug>.staging.karpul.dev`,
`staging.karpul.dev` itself as the finder.

**DNS** (done 2026-12-10): `*.karpul.dev` and `*.staging.karpul.dev`, A records
to the server, DNS only (grey cloud).

**Certificates: on demand, no API token.** Instead of a wildcard certificate
(which needs a Cloudflare token on the box and a Caddy rebuilt with the
Cloudflare module, under six other apps), Caddy fetches each firm's own
certificate over the ordinary HTTP challenge the first time the name is
opened. Before it does, it asks Karpul whether the name is real
(`GET /api/public/tls-ask?domain=`: 200 for the finder and an active firm,
404 for anything else), so nobody can make the server request certificates
for made-up names. Caddy's `ask` is one address for the whole server, so a
small loopback-only router on `127.0.0.1:3008` sends staging's names to
staging and the rest to production. Let's Encrypt allows 50 new certificates
a week per registered domain: far more firms than will ever join in a week.

The Caddy changes, for the shared `/etc/caddy/Caddyfile` (back it up first,
`caddy validate` before `systemctl reload caddy`, then check every other site
still answers). The global block has to be the **first thing in the file**
(there is none yet); everything else is appended:

```caddyfile
{
	on_demand_tls {
		ask http://127.0.0.1:3008/check
	}
}
```

```caddyfile
# Karpul: may this name get a certificate? Loopback only, for Caddy's own
# on-demand check. Staging's names are asked of staging, the rest of production.
http://127.0.0.1:3008 {
	bind 127.0.0.1
	@staging expression {query.domain}.endsWith(".staging.karpul.dev")
	handle @staging {
		rewrite * /api/public/tls-ask?domain={query.domain}
		reverse_proxy localhost:3007
	}
	handle {
		rewrite * /api/public/tls-ask?domain={query.domain}
		reverse_proxy localhost:3004
	}
}

# Karpul firms: <slug>.karpul.dev. www.karpul.dev keeps its own block above.
*.karpul.dev {
	tls {
		on_demand
	}
	encode zstd gzip
	reverse_proxy localhost:3004 {
		lb_try_duration 10s
		lb_try_interval 500ms
	}
}

# Karpul staging firms: <slug>.staging.karpul.dev.
*.staging.karpul.dev {
	tls {
		on_demand
	}
	encode zstd gzip
	header X-Robots-Tag "noindex, nofollow"
	reverse_proxy localhost:3007 {
		lb_try_duration 10s
		lb_try_interval 500ms
	}
}
```

**Where the server stands** (2026-12-10): the global block, the check router
and the `*.staging.karpul.dev` block are in, and staging runs with
`KARPUL_BASE_DOMAIN=staging.karpul.dev` (`se.staging.karpul.dev` has its
certificate). The `*.karpul.dev` block is not in yet, and until production runs
firm subdomains the router's last `handle` is `respond 404` instead of the
proxy to 3004: production's code before phase 2 has no `tls-ask` route, and
its catch-all page would answer 200 for any name. When production goes live,
swap that `handle` for the one above in the same edit that adds the
`*.karpul.dev` block. The backups are `/etc/caddy/Caddyfile.bak-<date>`.

A site name with a wildcard matches one label only, so `*.karpul.dev` never
catches `x.staging.karpul.dev`, and the existing `www.karpul.dev` and
`staging.karpul.dev` blocks, being exact names, win over it. Caddy passes the
original `Host` on to the app, which is all it needs.

Then, per environment (staging first, production after a release):

1. Set `KARPUL_BASE_DOMAIN` in its `.env` (`staging.karpul.dev`, or `karpul.dev`)
   and recreate: `docker compose -p <project> -f docker-compose.prod.yml up -d`.
2. Open `https://se.<base>`: the first visit waits a second or two for its
   certificate. Sign in, then open the finder (`https://<base>` or `www.`)
   signed in elsewhere and check it hands the session over and keeps the page
   (`/ride/<id>`).
3. Production only: old `www.karpul.dev` links and installed apps keep working
   through the finder, which forwards them to `se.karpul.dev`. Passkeys made
   on `www` are bound to that name and do not work on `se`; people make a new
   one under **Your account**. Notifications keep arriving (a subscription
   does not care about the address) and open through the finder.

To switch an environment back, empty `KARPUL_BASE_DOMAIN` and recreate: every
host is the first firm again. The Caddy blocks can stay.

---

## Releasing to production

Production moves only when someone releases:

1. Merge to `main`, wait for CI and the staging deploy, and try the change on
   `https://staging.karpul.dev`.
2. *Actions → Deploy to Hetzner → Run workflow*: environment **production**,
   and what to release in **ref**: `main` (its head), a tag (`v2026.12.1`) or a
   commit. From a terminal:

   ```bash
   gh workflow run deploy.yml -f environment=production -f ref=main
   ```

The release goes out only when all of this holds, and stops with a message
saying which did not:

- **CI passed on that very commit** (a push run of `ci.yml`). CI runs for the
  commit a push to `main` ends on, so a release is a merge commit on `main` or
  a tag on one, not a commit from the middle of a pull request.
- **It is on `main`.**
- **Staging is healthy and runs it**, or runs a newer commit that contains it.
  Releasing `main` a minute after a merge therefore fails until staging has
  caught up: wait for the staging run and start again.

To mark what went out, tag it first and release the tag
(`git tag v2026.12.1 <sha> && git push origin v2026.12.1`), or make a GitHub
Release from the commit and put its tag in **ref**. Tagging alone releases
nothing.

**Rolling back** is releasing an older tag or commit the same way; the run
says so in a warning. Older commits of `main` are contained in what staging
runs, so the staging check passes.

**In an emergency** (staging is broken and production needs a fix that has
passed CI), tick *skip_staging_check*. CI and the on-`main` check still apply.
To make every release wait for a second person, give the `production`
environment required reviewers (*Settings → Environments → production*).

`make deploy` still pushes `main`'s head straight to production from a laptop,
around all of these checks; keep it for when GitHub Actions is down.

---

## Updating after code changes

On the server:

```bash
cd /opt/karpul && git pull && docker compose -f docker-compose.prod.yml up --build -d
```

Or from your laptop with the `Makefile` (set `HETZNER_HOST` / `HETZNER_USER`
in your shell profile first):

```bash
make deploy     # git pull + rebuild on the server
make logs       # tail container logs
make ssh        # shell into the server
make backup     # consistent snapshot of the first firm's SQLite DB to ./karpul-<date>.db
```

The databases are untouched by rebuilds: they live in the `karpul_karpul_data`
named volume. Only `docker compose -f docker-compose.prod.yml down -v` would
delete them. Tables are created on boot if missing.

**One file per firm** (`backend/app/tenancy.py`, `docs/multi-tenancy-plan.md`).
The volume holds:

| Path | What |
| --- | --- |
| `/data/platform.db` | the list of firms |
| `/data/tenants/<firm>.db` | one firm's whole Karpul; the first firm is `se` |
| `/data/backups/<firm>/` | that firm's nightly snapshots |
| `/data/karpul.db.moved-<date>` | the single database from before firms, kept after it was moved into `tenants/se.db` on the first start of that release. Delete it by hand once you are happy. |

The first start after the firms release moves `/data/karpul.db` into
`/data/tenants/se.db` by itself (a consistent copy, then the old file is
renamed, never deleted). The snapshots from before stay in `/data/backups/`
itself; new ones go to `/data/backups/se/`, so the old ones are no longer
pruned. Delete them by hand when they are no longer wanted.

SQLite runs in WAL mode, so each firm file has `-wal` and `-shm` files beside it.
Never copy a `.db` on its own: the newest commits are in the `-wal` file until
SQLite checkpoints them. `make backup` (or
`docker compose exec -T app python -m app.backup [firm] > snapshot.db` on the
server) takes a consistent single-file snapshot through SQLite's backup API while
the app keeps running; a restore is that file dropped in as
`/data/tenants/<firm>.db` with the `-wal` / `-shm` files removed and the
container restarted.

### Nightly backups

The app backs itself up (`backend/app/housekeeping.py`): once a day it writes
the same kind of snapshot of every firm to
`/data/backups/<firm>/karpul-<date>-<time>.db` inside the volume and keeps each
firm's newest 14 (`KARPUL_BACKUP_DIR`, `KARPUL_BACKUP_KEEP` in
`.env`). That covers a bad deploy or a fat finger; a wrong
`docker compose down -v`, or losing the server, is survived only by a copy
elsewhere.

**Off the box, by the app.** Give it a bucket in any S3-compatible object
storage and every new snapshot is uploaded there too (`backend/app/offsite.py`),
tried again every hour until it has gone:

1. Create a bucket (Hetzner Console → Object Storage, e.g. `karpul-backups` in
   `fsn1`), and an access key for it. The key only needs to write: the app
   never lists or deletes, so a box that is broken into cannot wipe its own
   backups.
2. Give the bucket a lifecycle rule that expires objects after, say, 60 days;
   that is the retention, Karpul keeps nothing remote itself.
3. In `.env`:

   ```env
   KARPUL_BACKUP_S3_URL=https://fsn1.your-objectstorage.com/karpul-backups/nightly
   KARPUL_BACKUP_S3_KEY=<access key>
   KARPUL_BACKUP_S3_SECRET=<secret key>
   KARPUL_BACKUP_S3_REGION=fsn1
   ```

   The address is the endpoint, the bucket and an optional prefix, path-style.
   Cloudflare R2 (`https://<account>.r2.cloudflarestorage.com/<bucket>`, region
   `auto`), Backblaze B2 and AWS S3 work the same way.
4. `docker compose -f docker-compose.prod.yml up -d`. The first pass runs on
   start; `make logs` shows `off-site copy written: ...` (or why it failed),
   and `/api/health` says `"offsite": "ok"`.

An uploaded snapshot gets a `<name>.sent` marker beside it in the volume. To
restore one, see *Restoring the database* under *Rollback*.

**Or by hand.** From a laptop, `make backups` pulls the whole folder into
`./backups/`. On the host, a cron line does it unattended (rsync to wherever the
other apps' backups go):

```
17 4 * * * docker compose -f /opt/karpul/docker-compose.prod.yml cp app:/data/backups /var/backups/karpul >/dev/null 2>&1
```

### Uptime monitoring

`.github/workflows/uptime.yml` asks `https://www.karpul.dev/api/health` (and
staging's, once the repository variable `KARPUL_STAGING_HEALTH_URL` is set) from
GitHub's machines every 15 minutes and fails when the site does not answer
200 three times in a minute, when the newest snapshot is more than a day old
(`"backup": "stale"`), or when it has not reached the bucket hours after it was
taken (`"offsite": "failing"`). A failed run is GitHub's to report: by email and
in the GitHub app, to whoever last changed the workflow's schedule (check
*Settings → Notifications → Actions* on that account). `/api/health` is the one
address the country filter lets through from anywhere, since the runners are
not in Germany or Serbia; it says nothing but `ok` and those two words.
Point it elsewhere with the repository variable `KARPUL_HEALTH_URL`, or run it
by hand from the *Actions* tab. GitHub may run a scheduled job a few minutes
late, and pauses schedules on a repository with no activity for 60 days.

---

## Logs and debugging

```bash
docker compose -f docker-compose.prod.yml logs -f      # Karpul
journalctl -u caddy -f                                  # Caddy (shared)
```

## Rollback

Karpul builds from source on the server, so roll back by checking out a
known-good commit and rebuilding:

```bash
cd /opt/karpul
git checkout <known-good-sha>
docker compose -f docker-compose.prod.yml up --build -d
```

Releasing an older tag or commit from the *Actions* tab does the same without
a shell ([Releasing to production](#releasing-to-production)); the next release
moves production forward again.

### Restoring the database

A snapshot is a plain single-file SQLite database (no `-wal` beside it). Stop
the app, put the snapshot in place of the firm's file (dropping the old WAL files
with it), and start again. For the first firm, `se`:

```bash
cd /opt/karpul
docker compose -f docker-compose.prod.yml stop app
# A snapshot from the bucket, downloaded to the host, goes into the volume first:
#   docker compose -f docker-compose.prod.yml cp ./karpul-<date>-<time>.db app:/data/backups/se/
docker compose -f docker-compose.prod.yml run --rm --no-deps app sh -c \
  'cp /data/backups/se/karpul-<date>-<time>.db /data/tenants/se.db && rm -f /data/tenants/se.db-wal /data/tenants/se.db-shm'
docker compose -f docker-compose.prod.yml up -d
```

## Removing staging

Delete the `staging.karpul.dev` block from `/etc/caddy/Caddyfile`,
`systemctl reload caddy`, then in `/opt/karpul-staging`:
`docker compose -f docker-compose.prod.yml down -v` (the `-v` deletes
staging's volume; check the directory first, the same command in `/opt/karpul`
deletes production's data). Releases then need *skip_staging_check*.

## Removing Karpul

Delete only its block from `/etc/caddy/Caddyfile`, `systemctl reload caddy`,
then `docker compose -f docker-compose.prod.yml down` in `/opt/karpul`. The
other apps are independent and keep running throughout.
