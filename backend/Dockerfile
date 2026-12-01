# syntax=docker/dockerfile:1.7
# Build context is the repository root (see infra/docker-compose.prod.yml).

FROM node:24-bookworm-slim AS base
ENV COREPACK_HOME=/opt/corepack \
    npm_config_store_dir=/pnpm/store
RUN corepack enable
WORKDIR /app

# Workspace manifests only: the dependency layers below change when dependencies change.
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY packages/api-types/package.json packages/api-types/package.json

FROM manifests AS build-deps
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "backend..."

FROM build-deps AS build
COPY tsconfig.base.json ./
COPY packages/api-types packages/api-types
COPY backend backend
RUN pnpm --filter backend build

FROM manifests AS prod-deps
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter "backend..."


FROM node:24-bookworm-slim AS runtime
WORKDIR /app/backend

COPY --from=prod-deps /app/node_modules /app/node_modules
COPY --from=prod-deps /app/backend/node_modules ./node_modules
COPY --from=build /app/backend/dist ./dist
COPY backend/package.json ./package.json
COPY backend/drizzle ./drizzle

ENV HOST=0.0.0.0 \
    NODE_ENV=production \
    PORT=3001 \
    TZ=Asia/Ho_Chi_Minh

USER node
EXPOSE 3001
# Migrate, then replace the shell with the server so it receives stop signals.
CMD ["sh", "-c", "node dist/db/migrate.js && exec node dist/server.js"]
