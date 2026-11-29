FROM node:24-bookworm-slim

WORKDIR /app
ENV COREPACK_HOME=/opt/corepack

RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile \
    && pnpm --filter frontend build \
    && chown -R node:node /app/frontend/.next

ENV HOSTNAME=0.0.0.0
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV TZ=Asia/Ho_Chi_Minh

USER node
EXPOSE 3000
CMD ["pnpm", "--filter", "frontend", "start"]
