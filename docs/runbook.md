# Production runbook

Production runs as one Docker Compose stack on the EC2 host. Only Caddy publishes ports 80/443; Postgres and ai-services have no host-published ports. Postgres and ai-services use an isolated Docker network; ai-services also has an un-published outbound network for OpenAI, but is not attached to the Caddy proxy network. Keep `/opt/shopilot/.env` on the host only and do not print it, paste it into logs, or commit it.

The commands below assume an SSH session on the host and the checkout at `/opt/shopilot`. Always pass the production env file explicitly:

```sh
cd /opt/shopilot
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml <command>
```

## Deploy

Merge to `main`. The `Deploy` workflow runs only after a successful `CI` workflow for the current `main` commit, updates the checkout to that exact commit, builds and starts the production Compose stack, then waits up to five minutes for HTTPS `/api/health` to return HTTP 200 with a valid certificate. Stale CI runs are skipped; deploys are serialized. A failed build or health check fails the workflow.

For a manual recovery deploy, use a known-good commit that has passed CI:

```sh
COMMIT_SHA='<known-good-commit-from-main>'
git fetch --no-tags origin main
git checkout --detach "$COMMIT_SHA"
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml up -d --build --remove-orphans
```

Do not deploy a pull request or fork. After a manual checkout, the directory remains detached until another workflow deploys a commit.

## Health and status

Check container state and health without exposing configuration:

```sh
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml ps
PUBLIC_DOMAIN='<configured-public-domain>'
curl --fail --show-error "https://${PUBLIC_DOMAIN}/api/health"
```

Replace `<PUBLIC_DOMAIN>` locally with the configured hostname. The check must validate the public certificate and return HTTP 200; do not add `curl -k`.

## Roll back

First inspect the deployed history and identify the immediately previous commit that passed CI:

```sh
git log -2 --oneline
```

Then check out that commit and rebuild/restart:

```sh
PREVIOUS_COMMIT_SHA='<previous-known-good-commit-from-main>'
git checkout --detach "$PREVIOUS_COMMIT_SHA"
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml up -d --build --remove-orphans
```

Re-run the HTTPS health check above. A rollback changes application code, not persistent Postgres/DuckDB data or schema. Before rolling back across a database migration, verify the old code remains compatible with the current schema; do not delete or restore `/data` as part of a routine rollback. Prefer a reviewed revert commit on `main` for a durable rollback so the next automatic deployment does not restore the bad change.

## Logs and restart

Read only the relevant service logs; do not print `.env` or include customer data in incident reports:

```sh
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml logs --tail=100 caddy backend ai-services postgres frontend
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml restart backend
```

Replace `backend` with the service to restart. Check status and HTTPS health after restarting.

## If deploy or health checks fail

1. Open the failed Actions run and identify whether the failure occurred during SSH, image build/start, or the HTTPS check. Do not expose secret values in job logs or support messages.
2. SSH to the EC2 instance and run `docker compose ... ps` as shown above. Inspect only the affected service with `docker compose ... logs --tail=100 <service>`.
3. For an unhealthy backend, check Postgres and ai-services health first. Verify the database URL points to `postgres:5432`, both services share the configured internal token, and the Postgres data directory is writable by its container. Never echo the env file.
4. For Caddy/certificate failures, verify the chosen domain's DNS points to the Elastic IP, inbound 80/443 are allowed, outbound access is available, and any CAA records allow the issuer. The AWS default public DNS name is not guaranteed to qualify for a publicly trusted certificate or for the team's-domain acceptance criterion; use a contest-provided or team-controlled domain if issuance fails.
5. If the new version is unhealthy, roll back to the previous known-good commit using the steps above. Keep `/data` intact. If the problem persists, leave the workflow failed and escalate with sanitized logs and the commit SHA.

The AWS security group, outside-in port checks, certificate validity, and DLM snapshots must be verified by an operator; a green local Compose config check does not prove those AWS-side criteria.
