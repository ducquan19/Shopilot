FROM node:24-bookworm-slim

WORKDIR /app
ENV COREPACK_HOME=/opt/corepack

RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile \
    && pnpm --filter backend build \
    && chown -R node:node /app/backend/dist

ENV HOST=0.0.0.0
ENV NODE_ENV=production
ENV PORT=3001
ENV TZ=Asia/Ho_Chi_Minh

USER node
EXPOSE 3001
CMD ["sh", "-c", "pnpm --filter backend db:migrate && pnpm --filter backend start"]
