# syntax=docker/dockerfile:1.7
# Build context is the repository root (see infra/docker-compose.prod.yml).

FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS build

ENV UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=0
WORKDIR /app

# Dependencies first: this layer only changes when pyproject.toml or uv.lock change.
COPY ai-services/pyproject.toml ai-services/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project

# The project stays an editable install: shopilot/llm/prompts.py resolves ../prompts from src/.
COPY ai-services/src ./src
COPY ai-services/prompts ./prompts
COPY ai-services/scripts ./scripts
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev


FROM python:3.12-slim-bookworm AS runtime

RUN groupadd --system --gid 10001 shopilot \
    && useradd --system --uid 10001 --gid shopilot --home-dir /app shopilot

WORKDIR /app
COPY --from=build --chown=shopilot:shopilot /app /app

ENV PATH=/app/.venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    TZ=Asia/Ho_Chi_Minh

USER shopilot
EXPOSE 8000
CMD ["uvicorn", "shopilot.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
