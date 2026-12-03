# Production runbook

Production runs as one Docker Compose stack on one EC2 `t3.medium` host ([ADR-0008](../adr/0008-contest-hosting-on-t3-medium.md)). Only Caddy publishes ports 80/443; Postgres and ai-services have no host-published ports. Postgres and ai-services use an isolated Docker network; ai-services also has an un-published outbound network for OpenAI, but is not attached to the Caddy proxy network. Keep `/opt/shopilot/.env` on the host only and do not print it, paste it into logs, or commit it.

The commands below assume an SSH session on the host and the checkout at `/opt/shopilot`. Always pass the production env file explicitly:

```sh
cd /opt/shopilot
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml <command>
```

## Deploy

Deploys are manual. SSH is open only to the team's IPs (so GitHub Actions cannot reach the host), and the `Deploy` workflow has no `DEPLOY_*` secrets and does not run. Merge to `main`, wait for the `CI` run of that commit to pass, then on the host:

```sh
cd /opt/shopilot
infra/deploy.sh <commit-sha>
```

The script checks that the commit is on `origin/main`, prints the commit currently deployed (your rollback target), asks you to confirm that CI passed, checks it out, builds the three images one at a time (4 GB of RAM), restarts the stack, and waits up to five minutes for HTTPS `/api/health` to return 200. It exits non-zero and prints the rollback command if the check fails. Add `--yes` to skip the confirmation prompt. The script only deploys commits of `origin/main`; never deploy a pull request or a fork.

Avoid deploying while judges are using the product: containers restart and sessions in progress are interrupted. From 03/12 deploy only fixes.

## Sample workspace ("Dùng thử ngay")

`POST /api/v1/auth/demo` and "Dùng dữ liệu mẫu" copy `/data/sample/warehouse.duckdb` into a new workspace. That file is not in the images. The sample source files (`*.xlsx`, `*.csv`) are not in git either (`.gitignore`, `data/sample/README.md`), so copy them to the host first, from a machine that has them:

```sh
scp data/sample/*.xlsx data/sample/*.csv <user>@<host>:/opt/shopilot/data/sample/
```

Then build the file once on the host, with the real `OPENAI_API_KEY` in `/opt/shopilot/.env` (product-group suggestions use embeddings; with an invalid key only about half of the groups are found):

```sh
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml --profile tools build sample-workspace
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml --profile tools run --rm sample-workspace
```

It imports `data/sample` from the checkout through the real pipeline and writes `/data/sample/warehouse.duckdb` (about 5 minutes; 286,000 rows). It then asks the sample conversations of `manifest.json → sampleConversations` through the real Q&A pipeline and writes `/data/sample/answers/` and `/data/sample/conversations.json`; each answer is printed as `[kind] question -> text`, so read them before you share the demo. Success ends with `Confirmed 12 product groups of 12 in manifest.json`, `Answered 5 sample conversations` and `Sample workspace written to /data/sample/warehouse.duckdb`. The build stops if a sample question gets an error answer. The directory `/data/sample` must be owned by UID `10001` (see `infra/ec2-setup.md`). Running ai-services containers read the new file on the next clone, so no restart is needed.

`sample-workspace` has its own image, and `infra/deploy.sh` does not build it. Always run the `build` line before `run`: without it, `run` reuses the image of an earlier deploy and writes the sample with old code.

Rebuild the sample only when a deploy changes what is stored in the file. Each rebuild takes about 5 minutes and spends OpenAI tokens.

| Rebuild the sample | No rebuild needed |
|---|---|
| `data/sample` files or `manifest.json` | `frontend/` or `backend/` only |
| The import pipeline (`ai-services` `importing/`, `events/`), including table names | Recommendations computed at request time, API routes |
| Q&A, prompts, `semantic/metrics.py`, `qa/time.py`: the sample conversations keep the answers of the build | |
| What the import writes into the file: catalog and relationships, semantic views, product-group suggestions | |

Workspaces cloned before a rebuild keep the old file. Start a new "Dùng thử ngay" session to see the new one.

## Health and status

Check container state and health without exposing configuration:

```sh
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml ps
PUBLIC_DOMAIN='<configured-public-domain>'
curl --fail --show-error "https://${PUBLIC_DOMAIN}/api/health"
docker stats --no-stream
free -h && df -h / /data
```

Replace `<configured-public-domain>` with the configured hostname. The check must validate the public certificate and return HTTP 200; do not add `curl -k`. Memory limits per container are set in `infra/docker-compose.prod.yml`; if `docker stats` shows a service close to its limit, or `docker inspect <container> --format '{{.State.OOMKilled}}'` prints `true`, raise that limit before the host runs out of RAM (the limits add up to about 2.9 GB).

## Roll back

`infra/deploy.sh` prints the previously deployed commit before it changes anything. To go back, deploy that commit again:

```sh
infra/deploy.sh <previous-commit-sha> --yes
```

If you no longer have the SHA, `git reflog -5` on the host shows the commits the checkout moved through. A rollback changes application code, not persistent Postgres/DuckDB data or schema. Before rolling back across a database migration, verify the old code remains compatible with the current schema; do not delete or restore `/data` as part of a routine rollback. Prefer a reviewed revert commit on `main` so that the next deploy does not bring the bad change back.

## Logs and restart

Read only the relevant service logs; do not print `.env` or include customer data in incident reports:

```sh
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml logs --tail=100 caddy backend ai-services postgres frontend
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml restart backend
```

Replace `backend` with the service to restart. Check status and HTTPS health after restarting. Container logs rotate at 3 files of 10 MB per service.

## Logs, limits and the OpenAI budget

Every service writes one JSON object per line with `service`, `event`, `request_id` and `workspace_id` (event list: `docs/superpowers/specs/2026-12-02-logging-guardrails-design.md` §5.1). Logs never contain uploaded data, query results or answer text. Each browser response carries `X-Request-ID`; ask the user for it (browser dev tools → Network) when they report a problem.

```sh
LOGS="docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml logs --no-log-prefix"
# Everything one request did, in backend and ai-services
$LOGS backend ai-services | jq -c 'select(.request_id=="<id>")'
# Today's OpenAI usage and budget warnings
$LOGS ai-services | jq -c 'select(.event=="llm.call" or .event=="llm.budget")'
cat /data/workspaces/.llm_usage.json   # {"date": "...", "used": <tokens>}
# Rate-limit hits and locked sign-ins
$LOGS backend | jq -c 'select(.event=="rate_limit.hit" or .event=="auth.locked")'
# Guardrails that fired in the chatbot
$LOGS ai-services | jq -c 'select(.event=="qa.guard")'
```

- **Budget used up** (chat answers "Shopilot đang tạm hết lượt trả lời hôm nay…"): raise `LLM_DAILY_TOKEN_BUDGET` in `/opt/shopilot/.env`, then `up -d ai-services`. It resets at 00:00 Vietnam time.
- **Limits** are in `backend/src/lib/rate-limit.ts` (`specs/domains.md` §11). Counters are in memory: restarting the backend clears every lock and quota.

## Cost control (20 USD AWS credit)

- The host runs 24/7 from 03/12 to after the final on 11/12 (about 11 days, about 16.5 to 17 USD with the instance, public IPv4, 30 GB EBS and snapshots; see ADR-0008). AWS Budgets alerts are set at 10, 14 and 17 USD. Check the Billing console once a day.
- The credit specification of the instance must stay **Standard**.
- Stopping the instance does not stop the Elastic IP, EBS or snapshot charges. If the team is not in the top 5 on 08/12, tear everything down early (steps in `infra/ec2-setup.md`, "Tear down after the contest").
- If the instance is stopped for any reason, start it before judges need it; containers use `restart: unless-stopped` and come back on their own, and the Elastic IP keeps the DuckDNS record valid.

## If deploy or health checks fail

1. Read the last lines printed by `infra/deploy.sh` and identify whether the failure happened during image build, container start, or the HTTPS check. Do not expose secret values in messages.
2. Run `docker compose ... ps` as shown above. Inspect only the affected service with `docker compose ... logs --tail=100 <service>`.
3. For an out-of-memory failure during a build (`Killed`, exit code 137), check `free -h` and that the swap file is active (`swapon --show`), then run the script again; images already built are cached.
4. For an unhealthy backend, check Postgres and ai-services health first. Verify the database URL points to `postgres:5432`, both services share the configured internal token, and the Postgres data directory is writable by its container. Never echo the env file.
5. If ai-services logs `PermissionError` under `/data/workspaces`, the directory is not owned by UID `10001`: `sudo chown -R 10001:10001 /data/workspaces`.
6. For Caddy/certificate failures, verify the chosen domain's DNS points to the Elastic IP, inbound 80/443 are allowed, outbound access is available, and any CAA records allow the issuer. The AWS default public DNS name is not guaranteed to qualify for a publicly trusted certificate; use the DuckDNS subdomain, or `<ip-with-dashes>.sslip.io`, if issuance fails.
7. If the new version is unhealthy, roll back to the previous commit as described above. Keep `/data` intact. If the problem persists, escalate with sanitized logs and the commit SHA.

The AWS security group, outside-in port checks, certificate validity, and DLM snapshots must be verified by an operator; a green local Compose config check does not prove those AWS-side criteria.
