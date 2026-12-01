# SHP-002: Deploy skeleton over HTTPS

| Field | Value |
|---|---|
| Status | in progress |
| Priority | P0 |
| Feature | — (foundation) |
| Area | infra |
| Owner | A |
| Depends on | SHP-001 |
| Branch | chore/SHP-002-deploy-skeleton |

## Goal
The scaffold from SHP-001 runs on AWS behind HTTPS at the team's domain, and every merge to `main` deploys automatically, so the product is reachable online from day one.

## Prerequisites (human)
- AWS account access and a domain (or subdomain) whose DNS the team controls. The owner adds the domain to `.env` on the server as `PUBLIC_DOMAIN`.

## Scope
**In:**
- EC2 per ADR-0002 (`ap-southeast-1`, `t3.large`, Ubuntu LTS), Elastic IP, security group (80/443 public, 22 from team IPs).
- EBS gp3 50 GB mounted at `/data`; Data Lifecycle Manager daily snapshot, keep 7.
- `infra/docker-compose.prod.yml`: caddy, frontend, backend, ai-services, postgres; restart `unless-stopped`; volumes on `/data`; ai-services and Postgres on the internal network only.
- `infra/Caddyfile`: HTTPS for `PUBLIC_DOMAIN`; `/api/*` → backend, everything else → frontend; request body limit 220 MB.
- `.github/workflows/deploy.yml`: on push to `main`, after CI passes → SSH → `git pull` → `docker compose up -d --build` → wait for `/api/health` = 200, fail the job otherwise.
- `infra/ec2-setup.md` (one-time setup steps) and a first `docs/runbook.md` (deploy, rollback to the previous commit, logs, restart).

**Out:** monitoring and alerting tools, multiple environments, autoscaling.

## References
- ADR-0001, ADR-0002 · `docs/architecture.md` §7–8

## Acceptance criteria
- [ ] `https://<PUBLIC_DOMAIN>` serves the frontend with a valid certificate; `https://<PUBLIC_DOMAIN>/api/health` returns 200.
- [ ] ai-services port and Postgres port are not reachable from the internet (checked from outside).
- [ ] A merge to `main` deploys without manual steps; a failing health check marks the workflow failed.
- [ ] Server secrets live only in `/opt/shopilot/.env` on the host; nothing secret is in the repo or the workflow logs.
- [ ] Snapshot policy is active on the `/data` volume.

## Test plan
- Manual: run the deploy twice (no-op and with a change); `curl` health from outside; `nmap`/`nc` on internal ports from outside; restart the instance and confirm services come back.

## Log
- 2026-11-29: created; owner A (Backend & Deploy).
- 2026-11-29: Added production Compose/Caddy configuration, service Dockerfiles required for image builds, CI-gated serialized deployment workflow, and host setup/runbook guidance. AWS deployment, public HTTPS/domain, external port checks, and completed DLM snapshots remain unverified.
- 2026-12-01: Contest hosting changes (ADR-0008, proposed): `t3.medium` with credit spec Standard instead of `t3.large`, root 20 GB + `/data` 30 GB, snapshots keep 3, free DuckDNS domain, manual deploy with `infra/deploy.sh` (port 22 stays on team IPs; `deploy.yml` is not used). Dockerfiles rebuilt as multi-stage with dependency layer caching (images: frontend 394 MB, backend 386 MB, ai-services 471 MB, ai-services was 1.12 GB); frontend uses `output: "standalone"` via `NEXT_OUTPUT`; `.dockerignore` excludes `ai-services/.venv`, caches and tests. Compose: memory limits, log rotation, Postgres tuning, `DEMO_*` passed to backend, `sample-workspace` job (profile `tools`); Caddy gzip/zstd. Removed unused `SESSION_SECRET` from `.env.example`. Verified locally with the production Compose file: 5 containers healthy, `/api/health` 200 through Caddy, demo login clones the sample workspace, backend restart re-runs migrations, stop takes 0.8 s. AWS resources, DuckDNS, HTTPS on the real domain and snapshots are still not created or verified.
