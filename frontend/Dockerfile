# syntax=docker/dockerfile:1.7
# Build context is the repository root (see infra/docker-compose.prod.yml).

FROM node:24-bookworm-slim AS base
ENV COREPACK_HOME=/opt/corepack \
    npm_config_store_dir=/pnpm/store
RUN corepack enable
WORKDIR /app

# Workspace manifests only: the dependency layer changes when dependencies change.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY packages/api-types/package.json packages/api-types/package.json
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "frontend..."

FROM deps AS build
ENV NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1
COPY tsconfig.base.json ./
COPY packages/api-types packages/api-types
COPY frontend frontend
RUN pnpm --filter frontend build


# `output: "standalone"` with the monorepo root as tracing root (frontend/next.config.ts)
# puts the server at frontend/server.js next to its traced node_modules.
FROM node:24-bookworm-slim AS runtime
WORKDIR /app

COPY --from=build --chown=node:node /app/frontend/.next/standalone ./
COPY --from=build --chown=node:node /app/frontend/.next/static ./frontend/.next/static
COPY --from=build --chown=node:node /app/frontend/public ./frontend/public

ENV HOSTNAME=0.0.0.0 \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    TZ=Asia/Ho_Chi_Minh

USER node
EXPOSE 3000
CMD ["node", "frontend/server.js"]
