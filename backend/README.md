# Backend

Fastify API for authentication, sessions, workspaces, conversation history, and proxying data requests to `ai-services`.

Apply Postgres migrations with `pnpm --filter backend db:migrate` after setting `DATABASE_URL`.
Run from the repository root with `pnpm dev`, or use `pnpm --filter backend dev`.
