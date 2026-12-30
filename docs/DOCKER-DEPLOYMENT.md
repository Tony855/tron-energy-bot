# Docker Compose deployment

This deployment is for a fresh installation. It does not import, overwrite, or migrate an existing production database automatically.

## Architecture

- `db`: MariaDB 11.8 with a named persistent volume.
- `migrate`: one-shot V4 schema migration; the application waits for successful completion.
- `app`: Telegram bot, HTTP admin API, Socket.IO and the built-in supervised durable worker. The current application entry point supervises its worker child process, so Compose must run exactly one app replica unless worker ownership is redesigned.

The database is not published to the host. The web port binds to loopback by default; place a TLS reverse proxy in front of it for public access.

## Requirements

- Docker Engine with the Compose v2 plugin.
- A trusted external TRON event provider for webhook-driven event notifications.
- A domain and TLS reverse proxy for public production access.

## Configure

```bash
cp .env.example .env
```

Edit `.env` and set at least:

- `BOT_TOKEN`
- `DB_NAME=tron_energy` (the current SQL bootstrap uses this fixed database name; do not change it)
- `DB_USER=tronbot`
- `DB_PASSWORD` to a unique strong password
- `DB_ROOT_PASSWORD` to a different unique strong password
- `JWT_SECRET` to a cryptographically random secret
- `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH`
- `TRONGRID_API_KEY`
- `TRON_EVENT_WEBHOOK_SECRET` (at least 32 random bytes)

Set `DB_NAME=tron_energy`, `DB_HOST=db` and `DB_PORT=3306`; Compose enforces these values for the containers. The repository's SQL bootstrap currently contains `USE tron_energy`, so a custom database name is not supported. Do not commit `.env`. Restrict it to the deployment account (for example, mode 600).

Generate secrets without putting them in shell history:

```bash
umask 077
openssl rand -hex 32
```

Generate the administrator bcrypt hash using the command documented in `.env.example`, then place the resulting hash in `.env`.

## First deployment

From the repository root:

```bash
docker compose config
docker compose build --pull
docker compose up -d
docker compose ps
docker compose logs -f app
```

On the first database initialization, MariaDB creates the database/user and imports `sql/schema.sql`. The one-shot `migrate` service then applies and verifies the V4 durable queue migration. The app starts only after that service succeeds. If migration fails, the app remains stopped; inspect the migration logs and database state before retrying.

Default host binding is `127.0.0.1:3080`. To bind another interface, set `APP_BIND_ADDRESS` deliberately and protect the service with a firewall and TLS reverse proxy. Do not expose the database port.

## Operations

```bash
docker compose ps
docker compose logs --tail=200 app
docker compose logs --tail=200 db
docker compose restart app
docker compose down
```

Do not use `docker compose down -v` for routine maintenance: it deletes the database volume.

## Upgrade

1. Take and verify an encrypted database backup using the project's approved backup process.
2. Review release notes and migration compatibility for the target version.
3. Pull the approved source revision.
4. Rebuild and recreate the services:

```bash
docker compose build --pull
docker compose up -d
docker compose ps
docker compose logs --tail=200 migrate app
```

Do not run the systemd `install.sh` or `upgrade-v3.5.sh` scripts inside the container. Do not point this fresh-install Compose stack at an existing production database without a separate migration plan and restore rehearsal.

## Backup and restore

The named volume is persistent but is not a backup. Use the project's encrypted backup procedure or a separately verified database dump stored off-host. Before any restore, stop the app and migration services, restore into an isolated database, verify schema and row counts, and only then switch traffic. Never delete the volume as a troubleshooting step.

## Security and current limitations

- The application container runs as the unprivileged Node user.
- Database traffic stays on the private Compose network; no database host port is published.
- Secrets are injected from the untracked `.env` file.
- The app's current entry point supervises the durable worker internally. Run one app replica; horizontal scaling requires a separate worker-ownership and distributed scheduling design.
- The webhook limiter is process-local. Multi-replica deployments need a shared limiter (for example Redis) before scaling.
- Docker deployment does not enable real energy fulfillment. The provider remains disabled until a real provider adapter is independently implemented and audited.
- Container health checks do not prove Telegram delivery, TRON event-provider delivery, or successful chain reconciliation.
