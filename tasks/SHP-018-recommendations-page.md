# SHP-018: Recommendations page

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F10 (`specs/features.md`) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-024 (MSW until SHP-017) |
| Branch | feat/SHP-018-recommendations-page |

## Goal
The owner sees what to do next for today, this month and this year, with the evidence behind each recommendation and a shortcut to ask the chatbot about it.

## Scope
**In:** `dataEndsAt` on `RecommendationList` in `contracts/openapi.yaml`; `app/(app)/recommendations/page.tsx` with `features/recommendations/`: title "Đề xuất", caption "Dựa trên dữ liệu đến …" (`dataEndsAt`); tabs "Hôm nay" / "Tháng này" (default) / "Năm nay" (`GET /api/v1/recommendations?horizon=`); one `recommendation-card` per item (area chip, title, confidence badge, "Phát hiện", "Bằng chứng" stat pills with "Hỏi chatbot" → `/chat?q=<evidence question>`, "Nên làm", "Tác động ước tính" or "Tín hiệu sớm, chưa đủ để kết luận", expandable "Giả định"); year unavailable state "Cần ít nhất 12 tháng dữ liệu" + "Tải thêm dữ liệu"; empty state "Chưa phát hiện điểm cần chú ý" with `emptyReason` + "Xem đề xuất Tháng này"; loading and error states; MSW handler.
**Out:** the signals engine (SHP-017); "Hữu ích" / "Không phù hợp" feedback (F12, P1, SHP-023).

## References
- Specs: `specs/features.md` F10, `specs/domains.md` §9 · Contracts: `GET /api/v1/recommendations` (`RecommendationList`, `Recommendation`) · `DESIGN.md` → Components (Recommendation card), Screens 4 · `docs/design/recommendations*.html` · ADR-0003

## Acceptance criteria
- [x] Three tabs Hôm nay / Tháng này / Năm nay; the year tab's content is replaced by an explanation when `available = false` (< 12 months) (F10).
- [x] Each card shows every component of `domains.md` §9 (title, finding, evidence, action, impact, assumptions, confidence); evidence has "Hỏi chatbot" opening the chatbot with the related question prefilled (F10).
- [x] No recommendations: "Chưa phát hiện điểm cần chú ý" with the reason (F10).
- [x] Loading and error states; works against MSW; checked in Chrome at 1440px (no horizontal scroll).
- [ ] Works against the real API (after SHP-017).

## Test plan
- Unit: evidence labels per format, impact label, early-signal note, area labels, chat link (tables).
- Component: month cards with all components and data date, assumptions toggle, "Hỏi chatbot" link, empty day tab → month, year unavailable, error + retry.

## Log
- 2026-11-30 B: created from the template when work started; implemented against MSW (month cards from DESIGN.md → Screens 4, sharing `TOP_RECOMMENDATIONS` with the overview mock).
  - `RecommendationList` had no data date for "Dựa trên dữ liệu đến …"; added the required, nullable `dataEndsAt` to the contract (reviewed by A) and regenerated the TS and Pydantic types. SHP-017 must fill it.
  - The year tab stays visible and shows the explanation in its panel (as in `docs/design/recommendations--year-unavailable.html`), which is how "hidden with an explanation" was read.
  - "Hỏi chatbot" uses the first evidence item's `question` (the card has one link).
  - Feedback buttons are left out until F12 (P1).
  - Texts not in `specs/`/`DESIGN.md`: "Khách hàng" (area `customer`), "Xem đề xuất Tháng này", "Tải thêm dữ liệu", the year-unavailable description (taken from the design mockup).
- 2026-11-30 B: marked done. Still open, to verify later: works against the real API (after SHP-017).
