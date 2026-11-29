# SHP-028: Landing page with "Dùng thử ngay"

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F02 (`specs/features.md`) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-024, SHP-011 (MSW until SHP-011) |
| Branch | feat/SHP-028-landing-page |

## Goal
A visitor understands Shopilot on the home page and gets into the sample shop with one click, without signing up.

## Scope
**In:** `app/(public)/page.tsx` (`features/auth/components/landing-page.tsx`): public top nav (logo, "Đăng nhập", "Đăng ký"); hero with headline, subheadline, "Dùng thử ngay" + "Không cần đăng ký · Có sẵn dữ liệu mẫu", product preview; three benefit cards; "Cách hoạt động"; footer. "Dùng thử ngay" calls `POST /api/v1/auth/demo` and opens Tổng quan; the same button is enabled on `/login` and `/signup` (it was disabled in SHP-025). MSW handler for the demo endpoint.
**Out:** the demo workspace backend (SHP-011).

## References
- Specs: `specs/features.md` F02, `specs/user-roles.md` · Contracts: `POST /api/v1/auth/demo` · `DESIGN.md` → Screens 1 · `docs/design/home.html`

## Acceptance criteria
- [x] "Dùng thử ngay" needs no sign-up and goes straight to Tổng quan with the sample data (against MSW); the button shows a spinner while working and "Có lỗi, vui lòng thử lại" on failure.
- [x] The banner "Bạn đang dùng dữ liệu mẫu" is visible for the demo user; the chatbot shows 4 suggested questions.
- [x] Page matches `DESIGN.md` → Screens 1 at 1440px (checked in Chrome).
- [ ] < 10 seconds to Tổng quan against the real API (after SHP-011).

## Test plan
- Component: hero, benefits and links; "Dùng thử ngay" starts a demo session and navigates (MSW).
- Manual: home → "Dùng thử ngay" → Tổng quan with the banner.

## Log
- 2026-11-29 B: created from the template; implemented against MSW. The preview card is static text from DESIGN.md (not live data).
- 2026-11-29 B: marked done. Still open, to verify later: < 10 seconds to Tổng quan against the real API (after SHP-011).
