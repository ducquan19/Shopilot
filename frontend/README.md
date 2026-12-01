# Shopilot frontend

Next.js (App Router) + React + TypeScript + Tailwind CSS v4 + shadcn/ui. See `AGENTS.md` at the repo root for commands and rules.

## Run without the backend (MSW)

```sh
NEXT_PUBLIC_API_MOCKING=enabled pnpm --filter frontend dev
```

API calls are answered by the handlers in `src/mocks/` (matching `contracts/openapi.yaml`). Mock state lives in the page and resets on reload, except the session (so reopening `/chat/<id>` after a reload shows "not found" in mock mode). "Dùng thử ngay" on the home page signs in as the demo user.

| What | Value |
|---|---|
| Test account (mock only) | `chu.shop@shopilot.test` / `matkhau123` |
| Upload (F03) | `/data/upload`: any `.xlsx/.xls/.csv/.sql` file goes on to `/data/imports/batch-demo`; a file named `backup*.sql` is refused by the mock server ("File SQL chỉ được chứa CREATE TABLE và INSERT") |
| Column confirmation and product merge | `/data/imports/batch-demo` |
| Recommendations (F10) | `/recommendations`: "Tháng này" has the 4 cards of DESIGN.md → Screens 4, "Hôm nay" is empty, "Năm nay" has one card (unavailable for an empty workspace) |
| Chatbot sample questions | the 4 suggestions, "Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?", "Thế còn quý trước?", "Doanh thu theo tháng năm nay?", "Doanh thu theo kênh tháng 10?"; anything else → not found; "lỗi hệ thống" → error |
| Component gallery (dev only) | `/dev/components` |

## Tests

```sh
pnpm --filter frontend test        # Vitest + Testing Library (MSW in Node)
pnpm --filter frontend lint        # ESLint incl. ADR-0003 import boundaries
pnpm --filter frontend typecheck
```
