# Local development

## Requirements

- Node.js 24 LTS and pnpm 11
- Python 3.12 and uv
- Docker Compose

## Install

```powershell
pnpm install
cd ai-services
uv sync
cd ..
Copy-Item .env.example .env
```

## Start services

Start the local Postgres service and wait until it is healthy:

```powershell
docker compose -f infra/docker-compose.yml up -d postgres
$env:DATABASE_URL = "postgresql://shopilot:shopilot-local@localhost:5433/shopilot"
pnpm --filter backend db:migrate
```

In a terminal, start the Python API. Its settings read `INTERNAL_TOKEN` and other values from the root `.env` file:

```powershell
cd ai-services
uv run fastapi dev src/shopilot/main.py
```

In another terminal, start the frontend and backend. The backend loads the root `.env` file:

```powershell
pnpm dev
```

The frontend runs on `http://localhost:3000`, the backend on `http://localhost:3001`, and ai-services on `http://127.0.0.1:8000`.
`GET http://localhost:3001/api/health` returns `200` only when Postgres and ai-services are reachable.

## Checks and generated API types

```powershell
pnpm gen:api
pnpm lint
pnpm typecheck
docker compose -f infra/docker-compose.yml up -d postgres
$env:DATABASE_URL = "postgresql://shopilot:shopilot-local@localhost:5433/shopilot"
pnpm test
cd ai-services
uv run ruff check .
uv run ruff format --check .
uv run pyright
uv run pytest
```

`pnpm gen:api` generates TypeScript types and Pydantic schemas from `contracts/openapi.yaml`. Do not edit generated files by hand.
