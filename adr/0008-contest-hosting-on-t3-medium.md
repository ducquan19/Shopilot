---
id: ADR-0008
title: "Host the contest deployment on one t3.medium with manual deploys"
status: accepted
date: 2026-12-01
deciders: [team]
supersedes: []
superseded_by: null
tags: [infra, cost, deployment]
scope:
  - "infra/**"
  - "docs/runbook.md"
  - ".github/workflows/deploy.yml"
  - "frontend/Dockerfile"
  - "backend/Dockerfile"
  - "ai-services/Dockerfile"
---

# ADR-0008: Host the contest deployment on one t3.medium with manual deploys

## TL;DR
Run Shopilot on one EC2 `t3.medium` (4 GB RAM) with a 30 GB data volume, deploy by hand over SSH, and delete everything after the final. The AWS credit is 20 USD and the site must stay online from 03/12/2026 to after the final on 11/12/2026. This replaces the instance size, storage size, snapshot retention and deploy method in the Infra row of [ADR-0002](0002-tech-stack.md) for that period. The rest of ADR-0002 and ADR-0001 stay in force.

## Context
- The team has 20 USD of AWS credit. Judges grade from 03/12 to 08/12, the top 5 are announced on 08/12 and the final is on 11/12 (`specs/product-vision.md` requires the product to be online), so the host cannot be switched off between those dates.
- ADR-0002 chose `t3.large` (about 0.106 USD per hour, about 28 USD for 11 days), which does not fit the credit.
- Traffic is small (7 judges and the team, [ADR-0001](0001-architecture-style.md)). Measured locally with the production Compose file, the five containers use about 0.4 GB at idle and the Q&A and import paths run in ai-services (limit 1.5 GB).
- SSH cannot be open to the internet for GitHub-hosted runners without exposing the host that holds `OPENAI_API_KEY` and user data; `.github/workflows/deploy.yml` needs that.
- Price estimates for `ap-southeast-1` (verify in the AWS Pricing Calculator): `t3.medium` 0.0528 USD per hour, public IPv4 0.005 USD per hour, EBS gp3 about 0.1 USD per GB-month.

## Decision
1. One EC2 `t3.medium` in `ap-southeast-1`, Ubuntu LTS, **credit specification Standard**, 2 GB swap, Elastic IP. Root volume 20 GB gp3, data volume 30 GB gp3 at `/data`, daily DLM snapshots keeping 3.
2. Free DuckDNS subdomain for HTTPS through Caddy (fallback `<ip>.sslip.io`).
3. Deploy manually on the host with `infra/deploy.sh <sha>`. Port 22 stays limited to team IPs. `deploy.yml` stays in the repository but has no `DEPLOY_*` secrets, so it does not run.
4. Containers have memory limits and log rotation; images are built one at a time on the host.
5. After the contest (or on 08/12 if the team is not in the top 5) delete the instance, volumes, snapshots, Elastic IP and DNS name.

Estimated cost for 11 days: instance about 13.9 USD, IPv4 about 1.3 USD, EBS and snapshots about 1.3 USD, total about 16.5 to 17 USD. AWS Budgets alerts at 10, 14 and 17 USD.

### Implementation rules
- **MUST**: keep the instance credit specification on Standard.
- **MUST**: keep `22/tcp` limited to team IPs and never publish 3000, 3001, 5432 or 8000.
- **MUST NOT**: add `DEPLOY_*` secrets or open SSH to `0.0.0.0/0` to make `deploy.yml` run, without a new ADR.
- **SHOULD**: deploy only fixes after 03/12, and never while a judge is using the product.

## Alternatives considered
| Option | Why rejected |
|---|---|
| `t3.large` (ADR-0002) | About 28 USD for 11 days; exceeds the credit |
| `t3.small` (2 GB) | Five containers plus image builds do not fit without constant swapping |
| `t4g.medium` (ARM) | Saves about 3 USD, but the whole stack would have to be validated on arm64 at the end of a tight schedule |
| Automatic deploy from GitHub Actions | Needs port 22 open to the internet; a bad merge would also redeploy during grading |
| Stop the instance outside grading hours | The site must be reachable 03/12 to 11/12 |

## Consequences
- **Positive**: fits the credit with about 3 USD of margin; smaller attack surface; deploys happen only when someone decides.
- **Negative**: 4 GB of RAM leaves little headroom for several large imports at once; deploys depend on someone having SSH access from a listed IP; no automatic deploy of merged changes.
- **Follow-up**: SHP-002 is updated; `docs/runbook.md` and `infra/ec2-setup.md` describe the manual flow and the teardown.

## Verification
- `docker compose --env-file <env> -f infra/docker-compose.prod.yml config --quiet` succeeds.
- From outside AWS, only 80 and 443 answer; `curl -i https://<domain>/api/health` returns 200 with a valid certificate.
- The AWS Billing console shows the forecast below 20 USD.

## Exceptions & escalation
- Ask a human before: changing the instance size, opening SSH wider, or keeping the infrastructure running after 11/12.

## Revisit when
- Memory limits are hit (`OOMKilled`) during normal use, or the forecast cost exceeds 18 USD.

## References
- [ADR-0001](0001-architecture-style.md), [ADR-0002](0002-tech-stack.md), `infra/`, `docs/runbook.md`, `tasks/SHP-002-deploy-skeleton.md`

## Changelog
- 2026-12-01: Proposed by the team.
- 2026-12-01: Accepted.
