# One-time EC2 setup

This provisions the single-host production environment described in ADR-0001/0002. It does not configure AWS, DNS, GitHub, or credentials on your behalf.

## 1. Create the instance and network

In AWS, select:

- Region: `ap-southeast-1` (Singapore).
- Instance: `t3.large`, Ubuntu LTS, with an SSH key pair created and retained securely outside this repository.
- Security group: inbound TCP 80 and 443 from the public internet; inbound TCP 22 only from the team's current trusted IP ranges. Do not add ports 5432, 8000, 3000, or 3001. Keep outbound HTTPS available for Docker image pulls, Caddy certificate issuance, and OpenAI.
- Allocate and associate an Elastic IP with this instance.
- Create and attach a separate 50 GB EBS `gp3` volume. Tag it for the backup policy in step 5.

If IPv6 is enabled and publicly routed, add matching public TCP 80/443 rules; keep SSH restricted to team IPs for both address families.

## 2. Mount the EBS volume at `/data`

Connect using the Ubuntu account and the SSH key held by the operator. Inspect `lsblk -f` and identify the newly attached, empty EBS device by its size and attachment before formatting it. **Never run `mkfs` on a device until you have positively identified the new volume**; formatting erases its contents.

Format the new volume as ext4 once, obtain its UUID with `sudo blkid`, then add that UUID to `/etc/fstab` so it mounts as `/data` after reboots. Create the mount point, mount it, and verify with `findmnt /data` and `df -h /data`.

Create the data directories with permissions suitable for the containers:

- `/data/postgres`: owner UID/GID `999:999`, mode `0700`.
- `/data/workspaces`: owner UID/GID `10001:10001`, mode `0750`.
- `/data/sample`: readable by UID `10001`; populate it only with the approved sample workspace, if one is prepared.
- `/data/caddy` and `/data/caddy-config`: writable by the Caddy container; keep private key material in these directories restricted to the host administrator and Caddy.

Do not place user data or secrets in the Git checkout.

## 3. Install Docker and prepare the checkout

Install the current Docker Engine and its Compose v2 plugin from Docker's official Ubuntu instructions. Verify `docker --version` and `docker compose version`, enable Docker at boot, and allow the deployment account to run Docker Compose. Treat Docker group membership as root-equivalent access.

Install Git and `curl`. Create `/opt/shopilot`, owned by the account used by the deployment workflow, and check out the `main` branch there. The workflow updates that checkout to the exact commit whose `main` CI run succeeded. If this repository is private, configure a dedicated **read-only** GitHub deploy key on the server for fetching it; never put that key in the repository or Actions logs.

Create the server-only environment file with restrictive permissions, then edit it directly on the host:

```sh
DEPLOY_USER='ubuntu' # use the same account configured as the GitHub DEPLOY_USER secret
sudo install -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 600 /dev/null /opt/shopilot/.env
sudo -u "$DEPLOY_USER" vi /opt/shopilot/.env
```

Set the values required by `infra/docker-compose.prod.yml`: `PUBLIC_DOMAIN`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_URL`, `INTERNAL_TOKEN`, `OPENAI_API_KEY`, `OPENAI_MODEL_STRONG`, `OPENAI_MODEL_FAST`, and `OPENAI_MODEL_EMBEDDING`. Use newly generated secrets; `INTERNAL_TOKEN` must be at least 32 characters. `DATABASE_URL` must address host `postgres` on port 5432, use the same database/user/password as the `POSTGRES_*` settings, and URL-encode special characters in the password. Set model names according to ADR-0002. Do not copy the local-development values from `.env.example`.

The Compose file receives configuration through `--env-file /opt/shopilot/.env`; it does not contain production passwords. Validate without printing the rendered configuration:

```sh
cd /opt/shopilot
docker compose --env-file /opt/shopilot/.env -f infra/docker-compose.prod.yml config --quiet
```

## 4. Set `PUBLIC_DOMAIN` and check HTTPS feasibility

Prefer a domain/subdomain controlled by the team (or one issued for the contest). Point its DNS A record at the Elastic IP and allow time for DNS propagation. If the domain has CAA records, ensure they permit the certificate authority Caddy uses. Confirm from a machine outside AWS that the DNS record resolves to the Elastic IP and that ports 80/443 are reachable before relying on automatic Caddy certificates.

An EC2-provided public DNS name may resolve to the instance's public address/Elastic IP when the VPC DNS settings and association are correct ([AWS DNS behavior](https://docs.aws.amazon.com/vpc/latest/userguide/AmazonDNS-concepts.html)). Verify the actual result after associating the EIP; DNS resolution alone does not establish that the group controls the hostname or that a public CA will issue a certificate for it. AWS-owned `compute.amazonaws.com` names must **not** be assumed to work with Caddy's public certificate issuers. If Caddy cannot obtain a publicly trusted certificate, or the hostname is not accepted as the team's domain, use a contest-provided or team-owned domain/subdomain and point it to the EIP. Do not disable TLS verification or treat a self-signed certificate as satisfying the HTTPS criterion.

After configuration, verify externally:

1. `dig +short <PUBLIC_DOMAIN>` returns the Elastic IP.
2. `curl -i https://<PUBLIC_DOMAIN>/api/health` succeeds with a publicly trusted certificate and HTTP 200.
3. Check from outside that only 80/443 (and SSH from allowed team IPs) are reachable; ports 5432 and 8000 must not be.

Replace `<PUBLIC_DOMAIN>` with the chosen hostname locally; do not put credentials in these commands.

## 5. Configure daily EBS snapshots

In EC2, create a Data Lifecycle Manager EBS snapshot policy:

- Resource type: EBS volumes.
- Target tag: a dedicated tag applied to the `/data` volume.
- Schedule: once per day.
- Retention: retain the latest 7 snapshots.
- Select an execution window and verify the policy is enabled and the volume is in scope.

After the first scheduled run, confirm a completed snapshot exists and that the policy reports the `/data` volume as targeted. A configured policy is not proof that a snapshot completed.

## 6. Prepare GitHub Actions SSH access

Create a separate deployment SSH key pair for GitHub Actions, authorize only its public key for the deployment account on this EC2 host, and store the private key only as the repository Actions secret `DEPLOY_SSH_KEY`. Add `DEPLOY_HOST` (Elastic IP or stable hostname), `DEPLOY_USER`, and `DEPLOY_KNOWN_HOSTS` as Actions secrets. Obtain the host key independently and verify its fingerprint before storing the known-hosts entry; the workflow enforces strict host-key checking.

Do not add private keys, passwords, API keys, or `.env` contents to GitHub workflow files, commits, or logs. Then merge a change to `main` and confirm the existing `CI` workflow succeeds before the `Deploy` workflow starts.
