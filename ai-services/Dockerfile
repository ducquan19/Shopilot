FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim

WORKDIR /app
COPY ai-services/ .
RUN uv sync --locked --no-dev

RUN groupadd --system --gid 10001 shopilot \
    && useradd --system --uid 10001 --gid shopilot --home-dir /app shopilot \
    && chown -R shopilot:shopilot /app

ENV PATH=/app/.venv/bin:$PATH
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV TZ=Asia/Ho_Chi_Minh

USER shopilot
EXPOSE 8000
CMD ["uvicorn", "shopilot.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
