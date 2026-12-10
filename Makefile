# Shorthand for the Hetzner deploy. Mirrors gamgee's, iris's and flora-find's Makefiles.
#
# Set HETZNER_HOST / HETZNER_USER in your shell profile (same names as the
# GitHub Actions secrets) or pass them on the command line:
#   export HETZNER_HOST=1.2.3.4   HETZNER_USER=root
#   make ssh HETZNER_HOST=1.2.3.4 HETZNER_USER=root
HETZNER_USER ?= root
HOST         ?= $(HETZNER_USER)@$(HETZNER_HOST)
DEPLOY_PATH  ?= /opt/karpul
# Staging is the same stack in its own directory: `make logs DEPLOY_PATH=/opt/karpul-staging`.
STAGING_PATH ?= /opt/karpul-staging
SEED_FILE    := /tmp/karpul-staging-seed.db

.PHONY: ssh logs deploy backup backups backfill seed-staging

# SSH into the server.
ssh:
	ssh $(HOST)

# Tail the running container logs.
logs:
	ssh $(HOST) "cd $(DEPLOY_PATH) && docker compose -f docker-compose.prod.yml logs -f"

# Manual deploy of main's head straight to production, around the release
# workflow and its checks (docs/deployment-hetzner.md, "Releasing to
# production"). For when GitHub Actions is not an option.
deploy:
	ssh $(HOST) "cd $(DEPLOY_PATH) && git fetch origin main && git reset --hard origin/main && docker compose -f docker-compose.prod.yml up --build -d --remove-orphans && docker image prune -f"

# Snapshot the live SQLite database to ./karpul-<date>.db. Goes through
# SQLite's backup API (backend/app/backup.py), not `cat`: the database runs in
# WAL mode, so the file on its own is missing whatever is still in karpul.db-wal.
backup:
	ssh $(HOST) "docker compose -f $(DEPLOY_PATH)/docker-compose.prod.yml exec -T app python -m app.backup" > karpul-$$(date +%Y%m%d).db

# The nightly snapshots the app writes into its volume (backend/app/housekeeping.py),
# copied to ./backups/ in one go. The one that protects against losing the box.
backups:
	ssh $(HOST) "docker compose -f $(DEPLOY_PATH)/docker-compose.prod.yml cp app:/data/backups /tmp/karpul-backups" && scp -r $(HOST):/tmp/karpul-backups/. ./backups/

# The shared Mazda's 2026 paper log as rides (backend/app/backfill.py). The app
# applies it once on start by itself; this is for looking at it by hand.
# A dry run that prints what it would add; `make backfill APPLY=1` writes it.
backfill:
	ssh $(HOST) "docker compose -f $(DEPLOY_PATH)/docker-compose.prod.yml exec -T app python -m app.backfill $(if $(APPLY),--apply)"

# Opt-in: replace staging's database with a snapshot of production's, taken
# through the same backup API as `make backup`. Staging's own data is lost, and
# it then holds real colleagues' accounts and rides, so it has to be asked for
# by name: `make seed-staging CONFIRM=staging`. Production is only read.
# Passkeys do not come along (they are bound to www.karpul.dev), and staging's
# own VAPID key cannot reach the phones in the copied subscriptions.
seed-staging:
	@test "$(CONFIRM)" = "staging" || { echo "This overwrites staging's database with production's. Run: make seed-staging CONFIRM=staging"; exit 1; }
	ssh $(HOST) 'set -e; \
		docker compose -p karpul -f $(DEPLOY_PATH)/docker-compose.prod.yml exec -T app python -m app.backup > $(SEED_FILE); \
		test -s $(SEED_FILE); \
		cd $(STAGING_PATH); \
		grep -qx "KARPUL_ENVIRONMENT=staging" .env; \
		docker compose -p karpul-staging -f docker-compose.prod.yml stop app; \
		docker compose -p karpul-staging -f docker-compose.prod.yml run --rm --no-deps -T -v $(SEED_FILE):/seed.db:ro app \
			sh -c "cp /seed.db /data/karpul.db && rm -f /data/karpul.db-wal /data/karpul.db-shm"; \
		docker compose -p karpul-staging -f docker-compose.prod.yml up -d; \
		rm -f $(SEED_FILE)'
