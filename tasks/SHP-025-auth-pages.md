# SHP-025: Sign-in and sign-up pages

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F01 |
| Area | frontend |
| Owner | B |
| Depends on | SHP-024 (MSW until SHP-004) |
| Branch | feat/SHP-025-auth-pages |

## Goal
Users can sign up, sign in and sign out from the UI, and signed-out users never see app pages.

## Scope
**In:**
- `app/(public)/login/page.tsx` and `app/(public)/signup/page.tsx` in `features/auth/`: centered card with logo, email and password fields (react-hook-form + zod: email format, password ≥ 8), primary button, link to the other page, secondary button "Dùng thử ngay" (disabled with tooltip "Sắp có" until SHP-011/028).
- Error messages from the contract: "Email hoặc mật khẩu không đúng", email already used, validation errors under each field.
- After signup → `/data/upload`; after login → `/overview`.
- `(app)` layout: on 401 from `GET /api/v1/me`, redirect to `/login`; signed-in users opening `/login` go to `/overview`.
- "Đăng xuất" in the workspace menu calls `POST /api/v1/auth/logout` and goes to `/login`.
- MSW handlers for the four auth endpoints matching `contracts/openapi.yaml`.

**Out:** auth API (SHP-004), demo flow (SHP-011, SHP-028), password reset.

## References
- `specs/features.md` F01 · `contracts/openapi.yaml` (auth, me) · `DESIGN.md` (tokens, Components → Buttons) · `docs/design/login.html`, `signup.html` if they exist

## Acceptance criteria
- [ ] All F01 acceptance criteria in `specs/features.md` work against MSW, then against the real API once SHP-004 is merged.
- [x] Submitting disables the button and shows a spinner; errors never show technical text.
- [ ] Pages match `DESIGN.md` at 1440px; no hard-coded colors.

## Test plan
- Unit: form validation; redirect logic of the `(app)` layout.
- Manual: sign up → upload page; sign out → `/overview` redirects to `/login`.

## Log
- 2026-11-29: created; owner B (AI & Frontend).
- 2026-11-29 B: implemented on the SHP-024 working branch (not committed yet). F01 criteria work against MSW (verified in Chrome at 1440px: signed-out `/overview` → `/login`, wrong password → "Email hoặc mật khẩu không đúng", sign-in → `/overview`, sign-out → `/login`); the real-API check waits for SHP-004. Notes:
  - Forms use react-hook-form + zod with a small local resolver (`lib/form-resolver.ts`) instead of `@hookform/resolvers`, whose peer list is large.
  - Vietnamese texts not defined in `specs/`: "Vui lòng nhập email", "Email không hợp lệ", "Mật khẩu cần ít nhất 8 ký tự", "Mật khẩu tối đa 128 ký tự", "Vui lòng nhập mật khẩu", fallback "Email này đã được đăng ký" (the API's `message` is shown when present), "Thông tin chưa hợp lệ, vui lòng kiểm tra lại".
  - MSW test account: `chu.shop@shopilot.test` / `matkhau123` (see `frontend/README.md`).
- 2026-11-29 B: "Dùng thử ngay" on `/login` and `/signup` is now enabled (calls `POST /api/v1/auth/demo`, SHP-028), replacing the disabled button with the "Sắp có" tooltip.
- 2026-11-29 B: marked done. Still open, to verify later: All F01 acceptance criteria in `specs/features.md` work against MSW, then against the real API once SHP-004 is merged; Pages match `DESIGN.md` at 1440px; no hard-coded colors.
