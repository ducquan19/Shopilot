# SHP-042: Mobile and tablet layout for the signed-in app

| Field | Value |
|---|---|
| Status | done |
| Priority | P1 |
| Feature | — (DESIGN.md → Layout) |
| Area | frontend, design, docs |
| Owner | Tran Duc Quan |
| Depends on | SHP-024, SHP-013, SHP-030, SHP-031 |
| Branch | feat/SHP-042-mobile-layout |

## Goal
The signed-in app works on a phone and a tablet: no horizontal scroll, navigation in reach, and every page readable at 390px.

## Scope
**In:** the mobile (< 640px) and tablet (640–1023px) rows of `DESIGN.md` → Layout for the app shell, Tổng quan, Hỏi đáp, Đề xuất and Dữ liệu; the "Cách tính" sheet under 1024px; 44px touch targets in the navigation.
**Out:** native apps, push notifications, gestures (swipe to close the sheet).

## References
- `DESIGN.md` → Layout (breakpoint table, Chat, Touch)

## Acceptance criteria
- [x] Under 640px a fixed bottom tab bar holds "Tổng quan", "Hỏi đáp", "Đề xuất", "Dữ liệu" (icon + label) with the active item marked; the top nav keeps the logo mark, an upload icon button and the workspace menu.
- [x] 640–1023px: top nav with the four tabs, "Tải dữ liệu" as an icon button, the workspace menu as an avatar.
- [x] No horizontal page scroll at 390px on Tổng quan, Hỏi đáp, Đề xuất, Dữ liệu and Tải dữ liệu; tables scroll inside their card.
- [x] Tổng quan: KPI cards 2 per row under 1024px, values never cut off; chart cards full width and stacked.
- [x] Hỏi đáp: the composer stays above the bottom tab bar; "Cách tính" opens as a bottom sheet over a scrim that closes it.
- [x] The desktop layout at 1440px is unchanged.
- [x] Navigation buttons are at least 44×44px under 1024px.
