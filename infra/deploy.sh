#!/usr/bin/env bash
# Manual deploy on the EC2 host (see docs/runbook.md).
#
#   infra/deploy.sh <commit-sha> [--yes]
#
# Deploys one commit of origin/main: checks it out, builds the images one at a time (the host
# has 4 GB of RAM), restarts the stack and waits for HTTPS /api/health. Rolling back is the same
# command with the previous commit's SHA, which the script prints before it changes anything.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/shopilot}"
ENV_FILE="${ENV_FILE:-$APP_DIR/.env}"
HEALTH_ATTEMPTS="${HEALTH_ATTEMPTS:-60}" # 60 x 5 s = 5 minutes

usage() {
  echo "Usage: infra/deploy.sh <commit-sha> [--yes]" >&2
  exit 2
}

commit="${1:-}"
assume_yes="no"
[ -n "$commit" ] || usage
case "${2:-}" in
  "") ;;
  --yes) assume_yes="yes" ;;
  *) usage ;;
esac
if ! [[ "$commit" =~ ^[0-9a-f]{7,40}$ ]]; then
  echo "'$commit' is not a commit SHA." >&2
  exit 2
fi

cd "$APP_DIR"
if [ ! -f "$ENV_FILE" ]; then
  echo "Missing $ENV_FILE (server-only secrets, see infra/ec2-setup.md)." >&2
  exit 1
fi

compose() {
  docker compose --env-file "$ENV_FILE" -f infra/docker-compose.prod.yml "$@"
}

git fetch --no-tags origin main
if ! git merge-base --is-ancestor "$commit" FETCH_HEAD; then
  echo "$commit is not on origin/main; refusing to deploy it." >&2
  exit 1
fi

previous="$(git rev-parse HEAD)"
echo "Currently deployed: $(git log -1 --oneline "$previous")"
echo "To deploy:          $(git log -1 --oneline "$commit")"

if [ "$assume_yes" != "yes" ]; then
  read -r -p "Did CI pass for this commit on main? [y/N] " answer
  case "$answer" in
    y | Y | yes | YES) ;;
    *)
      echo "Aborted."
      exit 1
      ;;
  esac
fi

git checkout --detach "$commit"

# One image at a time: building the three in parallel can exhaust RAM on a t3.medium.
for service in frontend backend ai-services; do
  compose build "$service"
done
compose up -d --remove-orphans

public_domain="$(sed -n 's/^PUBLIC_DOMAIN=//p' "$ENV_FILE" | tail -n 1)"
case "$public_domain" in
  '' | *[!A-Za-z0-9.-]*)
    echo "PUBLIC_DOMAIN in $ENV_FILE is missing or has unsupported characters." >&2
    exit 1
    ;;
esac

for _ in $(seq 1 "$HEALTH_ATTEMPTS"); do
  if curl --silent --fail --output /dev/null \
    --resolve "${public_domain}:443:127.0.0.1" \
    "https://${public_domain}/api/health"; then
    echo "HTTPS health check passed for $(git rev-parse --short HEAD)."
    # Keep the root volume from filling up with old layers and build cache.
    docker image prune -f >/dev/null
    docker builder prune -f --keep-storage 2GB >/dev/null
    exit 0
  fi
  sleep 5
done

echo "HTTPS /api/health did not return 200 in time." >&2
echo "Roll back with: infra/deploy.sh $previous --yes" >&2
echo "Logs: docker compose --env-file $ENV_FILE -f infra/docker-compose.prod.yml logs --tail=100" >&2
exit 1
